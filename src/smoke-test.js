import path from "node:path";
import { spawn } from "node:child_process";
import { ROOT } from "./util.js";

const commands = [
  ["node", ["src/cli.js", "demo"]],
  ["node", ["src/cli.js", "demo-error"]],
  ["node", ["src/cli.js", "demo-handoff"]]
];

for (const [cmd, args] of commands) {
  await run(cmd, args);
}

console.log("smoke tests passed");

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: ROOT, stdio: "inherit" });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(" ")} exited ${code}`));
    });
  });
}
