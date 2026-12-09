// Compatibility launcher: local and Vercel use the same Next.js APIs and Neon DB.
// Run `npm run build` first; no static-export or in-memory booking fallback.
const { spawn } = require("node:child_process");
const child = spawn(process.execPath, [
  require.resolve("next/dist/bin/next"), "start", "-p", process.env.PORT || "4387", "-H", "127.0.0.1",
], { cwd: __dirname, env: process.env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 1));
