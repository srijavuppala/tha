import fs from "node:fs";
import { chromium } from "playwright";

const LOCAL_BROWSER_PATHS = [
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
];

export class PlaywrightSurface {
  constructor({ headless = true, slowMo = 0, logger, policy }) {
    this.headless = headless;
    this.slowMo = slowMo;
    this.logger = logger;
    this.policy = policy;
  }

  async open() {
    const executablePath = process.env.BROWSER_EXECUTABLE || LOCAL_BROWSER_PATHS.find((candidate) => fs.existsSync(candidate));
    this.browser = await chromium.launch({
      headless: this.headless,
      slowMo: this.slowMo,
      executablePath
    });
    this.context = await this.browser.newContext({
      viewport: { width: 1280, height: 900 },
      recordVideo: undefined
    });
    this.page = await this.context.newPage();
    return this;
  }

  async close() {
    await this.browser?.close();
  }

  async observe() {
    const controls = await this.page.evaluate(() => {
      const candidates = Array.from(document.querySelectorAll("a,button,input,textarea,select,[role]"));
      return candidates.slice(0, 80).map((el) => {
        const rect = el.getBoundingClientRect();
        const text = (el.innerText || el.value || el.getAttribute("aria-label") || el.name || el.id || "").trim();
        const role = el.getAttribute("role") || inferRole(el);
        return {
          tag: el.tagName.toLowerCase(),
          role,
          text,
          name: el.getAttribute("name") || "",
          ariaLabel: el.getAttribute("aria-label") || "",
          href: el.getAttribute("href") || "",
          visible: rect.width > 0 && rect.height > 0
        };
      });

      function inferRole(el) {
        const tag = el.tagName.toLowerCase();
        if (tag === "button") return "button";
        if (tag === "a") return "link";
        if (tag === "input" || tag === "textarea") return "textbox";
        if (tag === "select") return "combobox";
        return "";
      }
    });
    const text = await this.page.locator("body").innerText({ timeout: 1500 }).catch(() => "");
    const observation = {
      url: this.page.url(),
      title: await this.page.title(),
      text: text.slice(0, 5000),
      controls
    };
    this.logger?.event("observe", observation);
    return observation;
  }

  async act(action, params = {}) {
    this.policy?.assertActionAllowed(action);
    this.logger?.event("act.attempt", { action });
    if (action.type === "navigate") {
      this.policy?.assertTargetAllowed(action.url);
      await this.page.goto(action.url, { waitUntil: "domcontentloaded" });
      await this.page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
    } else if (action.type === "fill") {
      const locator = this.locator(action.target);
      await locator.fill(resolveValue(action, params), { timeout: 5000 });
    } else if (action.type === "click") {
      const locator = this.locator(action.target);
      await locator.click({ timeout: 5000 });
      await this.page.waitForLoadState("domcontentloaded", { timeout: 3000 }).catch(() => {});
    } else if (action.type === "press") {
      const locator = action.target ? this.locator(action.target) : this.page.locator("body");
      await locator.press(action.key || "Enter", { timeout: 5000 });
    } else if (action.type === "assert") {
      await this.assert(action.expect);
    } else if (action.type === "extract") {
      return await this.extract(action);
    }
    this.logger?.event("act.success", { action });
    return undefined;
  }

  locator(target) {
    if (!target) throw new Error("Missing locator target.");
    const primary = this.primaryLocator(target);
    return withFallback(primary, target.fallback?.map((fallback) => this.primaryLocator(fallback)) || []);
  }

  primaryLocator(target) {
    if (target.strategy === "role") return this.page.getByRole(target.role, { name: target.name || target.value });
    if (target.strategy === "label") return this.page.getByLabel(target.value);
    if (target.strategy === "text") return this.page.getByText(target.value);
    if (target.strategy === "css") return this.page.locator(target.value);
    if (target.strategy === "xpath") return this.page.locator(`xpath=${target.value}`);
    if (target.strategy === "tableCellNearText") {
      return this.page.locator(`tr:has-text("${cssEscape(target.nearText || target.value)}") td`).last();
    }
    throw new Error(`Unsupported locator strategy ${target.strategy}`);
  }

  async assert(expect) {
    if (!expect) return;
    if (expect.kind === "urlIncludes") {
      const url = this.page.url();
      if (!url.includes(expect.value)) throw new Error(`Expected URL to include ${expect.value}; observed ${url}`);
    }
    if (expect.kind === "textIncludes") {
      const text = await this.page.locator("body").innerText();
      if (!text.includes(expect.value)) throw new Error(`Expected page text to include ${expect.value}`);
    }
    if (expect.kind === "notTextIncludes") {
      const text = await this.page.locator("body").innerText();
      if (text.includes(expect.value)) throw new Error(`Expected page text not to include ${expect.value}`);
    }
  }

  async extract(action) {
    if (action.extract?.kind === "savingsBalanceFromTable") {
      const value = await this.page.evaluate(() => {
        const rows = Array.from(document.querySelectorAll("tr"));
        for (const row of rows) {
          const cells = Array.from(row.querySelectorAll("td,th")).map((cell) => cell.textContent.trim());
          if (cells[0] === "Savings") return cells.at(-1);
        }
        return null;
      });
      if (!value) throw new Error("Could not extract savings balance from Account Summary table.");
      return value;
    }
    const text = action.target ? await this.locator(action.target).innerText({ timeout: 5000 }) : await this.page.locator("body").innerText();
    if (action.extract?.kind === "regex") {
      const match = text.match(new RegExp(action.extract.pattern));
      if (!match) throw new Error(`Pattern did not match extraction target: ${action.extract.pattern}`);
      return match[1] || match[0];
    }
    return text;
  }

  async screenshot(file) {
    await this.page.screenshot({ path: file, fullPage: true });
    this.logger?.event("evidence.screenshot", { file });
  }
}

function resolveValue(action, params) {
  if (action.valueFromParam) return String(params[action.valueFromParam] ?? "");
  return String(action.value ?? "");
}

function withFallback(primary, fallbacks) {
  return new Proxy(primary, {
    get(target, prop) {
      if (!["click", "fill", "innerText", "press"].includes(String(prop))) return target[prop];
      return async (...args) => {
        const candidates = [target, ...fallbacks];
        let lastError;
        for (const candidate of candidates) {
          try {
            return await candidate[prop](...args);
          } catch (error) {
            lastError = error;
          }
        }
        throw lastError;
      };
    }
  });
}

function cssEscape(value) {
  return String(value).replaceAll('"', '\\"');
}
