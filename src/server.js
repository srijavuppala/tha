import express from "express";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const members = {
  "12345": {
    name: "Jordan Member",
    memberId: "12345",
    tier: "Gold",
    savingsBalance: "$2,451.22",
    checkingBalance: "$781.10",
    account: "SV-100045-8821"
  },
  "24680": {
    name: "Alex Member",
    memberId: "24680",
    tier: "Standard",
    savingsBalance: "$104.03",
    checkingBalance: "$81.02",
    account: "SV-100088-4432"
  }
};

export async function startTargetApp({ port = 4100 } = {}) {
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  app.get("/", (_req, res) => res.redirect("/members/search"));

  app.get("/members/search", (req, res) => {
    const notice = req.query.notice ? `<div class="notice">${escapeHtml(String(req.query.notice))}</div>` : "";
    res.send(layout("Legacy Member Servicing", `
      ${notice}
      <table border="1" width="100%" cellspacing="0" cellpadding="4">
        <tr><td class="nav">CoreServ 8.4 &gt; Member Inquiry</td></tr>
        <tr>
          <td>
            <form method="POST" action="/members/search">
              <table class="legacy-form">
                <tr><td align="right">Member Number</td><td><input name="memberId" aria-label="Member Number" /></td></tr>
                <tr><td></td><td><button>Find Member</button></td></tr>
              </table>
            </form>
          </td>
        </tr>
      </table>
    `));
  });

  app.post("/members/search", async (req, res) => {
    const memberId = String(req.body.memberId || "").trim();
    if (memberId === "55555") {
      await delay(1100);
      return res.redirect("/members/search?notice=Temporary host delay cleared. Please retry.");
    }
    if (memberId === "99999") {
      return res.status(403).send(layout("Permission Denied", `
        <div role="alert" class="error">Permission denied for member record ${escapeHtml(memberId)}.</div>
        <a href="/members/search">Return to Search</a>
      `));
    }
    if (!members[memberId]) {
      return res.status(404).send(layout("No Member Found", `
        <div role="status" class="business-outcome">No member found for member number ${escapeHtml(memberId)}.</div>
        <a href="/members/search">Return to Search</a>
      `));
    }
    res.redirect(`/members/${encodeURIComponent(memberId)}`);
  });

  app.get("/members/:memberId", (req, res) => {
    const member = members[req.params.memberId];
    if (!member) return res.redirect("/members/search?notice=Member disappeared during lookup.");
    const expired = req.query.expired === "1";
    res.send(layout(`Member ${member.memberId}`, `
      ${expired ? `<div role="dialog" class="modal"><p>Session timeout warning</p><a href="/members/${member.memberId}">Continue session</a></div>` : ""}
      <table border="1" width="100%" cellspacing="0" cellpadding="5">
        <tr><td colspan="2" class="nav">CoreServ 8.4 &gt; Member Detail</td></tr>
        <tr><th align="left">Member Name</th><td>${escapeHtml(member.name)}</td></tr>
        <tr><th align="left">Member Number</th><td>${escapeHtml(member.memberId)}</td></tr>
        <tr><th align="left">Tier</th><td>${escapeHtml(member.tier)}</td></tr>
      </table>
      <br />
      <h2>Account Summary</h2>
      <table border="1" width="100%" cellspacing="0" cellpadding="5" aria-label="Account Summary">
        <tr><th>Account Type</th><th>Account Number</th><th>Current Balance</th></tr>
        <tr><td>Savings</td><td>${escapeHtml(member.account)}</td><td class="balance">${escapeHtml(member.savingsBalance)}</td></tr>
        <tr><td>Checking</td><td>CK-${escapeHtml(member.memberId)}-0091</td><td>${escapeHtml(member.checkingBalance)}</td></tr>
      </table>
      <form method="POST" action="/members/${member.memberId}/subaccounts/prepare">
        <button name="intent" value="openSubAccount">Open New Sub-Account</button>
      </form>
    `));
  });

  app.post("/members/:memberId/subaccounts/prepare", (req, res) => {
    res.send(layout("Risky Confirmation", `
      <div role="alert" class="warning">Opening a sub-account is a risky, irreversible servicing action in this demo policy.</div>
      <button>Confirm Open Sub-Account</button>
    `));
  });

  app.get("/operator", (_req, res) => {
    const sessionPath = path.join(root, "operator", "session.json");
    const session = fs.existsSync(sessionPath) ? JSON.parse(fs.readFileSync(sessionPath, "utf8")) : null;
    res.send(layout("Operator Handoff", `
      <h2>Operator handoff console</h2>
      <p>This minimal console represents the control seam. The browser session stays open while automation pauses.</p>
      <pre>${escapeHtml(JSON.stringify(session, null, 2))}</pre>
      <form method="POST" action="/operator/resume">
        <label>Operator notes <textarea name="notes" rows="4" cols="80">Reviewed live session and approved resume.</textarea></label>
        <button>Return control to automation</button>
      </form>
    `));
  });

  app.post("/operator/resume", (req, res) => {
    const resume = {
      resumedAt: new Date().toISOString(),
      operatorId: "demo-operator",
      notes: String(req.body.notes || "")
    };
    fs.mkdirSync(path.join(root, "operator"), { recursive: true });
    fs.writeFileSync(path.join(root, "operator", "resume.json"), JSON.stringify(resume, null, 2));
    res.send(layout("Control Returned", `<p>Control returned to automation. You can close this tab.</p><pre>${escapeHtml(JSON.stringify(resume, null, 2))}</pre>`));
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(port, "127.0.0.1", () => resolve(s));
  });
  return {
    port,
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

function layout(title, body) {
  return `<!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(title)}</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 24px; background: #f5f3ea; color: #1f2933; }
          table { background: white; }
          th { background: #e1e7ef; }
          .nav { background: #23395d; color: white; font-weight: bold; }
          .legacy-form td { padding: 8px; }
          input, button, textarea { font-size: 16px; padding: 6px; }
          .error { background: #fee2e2; border: 1px solid #ef4444; padding: 12px; }
          .warning { background: #fef3c7; border: 1px solid #f59e0b; padding: 12px; }
          .business-outcome { background: #e0f2fe; border: 1px solid #0284c7; padding: 12px; }
          .notice { background: #ecfccb; border: 1px solid #65a30d; padding: 12px; margin-bottom: 12px; }
          .modal { position: fixed; top: 20%; left: 30%; width: 40%; background: white; border: 3px solid #111827; padding: 20px; box-shadow: 0 10px 20px #555; }
        </style>
      </head>
      <body>${body}<hr /><small>Demo app instance ${randomUUID().slice(0, 8)}</small></body>
    </html>`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await startTargetApp({ port: Number(process.env.PORT || 4100) });
  console.log(`Target app listening at ${server.origin}`);
}
