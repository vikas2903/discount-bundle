import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const environment = {
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: process.env.DATABASE_URL || "file:./dev.sqlite",
};

const commands = [
  [process.execPath, ["--test", ...readdirSync("tests").filter((file) => file.endsWith(".test.mjs")).map((file) => `tests/${file}`)]],
  process.platform === "win32"
    ? [process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "npm --workspace bundle-pack-3-for-999 test"]]
    : ["npm", ["--workspace", "bundle-pack-3-for-999", "test"]],
];

for (const [command, args] of commands) {
  const result = spawnSync(command, args, { cwd: process.cwd(), env: environment, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
