// Export only the fictional REC-12E preview in this worktree. Restore the real app entry even on build failure.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const file = path.join(root, "package.json");
const original = fs.readFileSync(file, "utf8");
try {
  const pkg = JSON.parse(original); pkg.main = "tests/preview/rec12e.tsx";
  fs.writeFileSync(file, JSON.stringify(pkg, null, 2));
  const result = spawnSync(process.execPath, [path.join(root, "node_modules/expo/bin/cli"), "export", "--platform", "web", "--output-dir", ".qa/rec12e-web"], {
    cwd: root, stdio: "inherit", env: { ...process.env, CI: "1", EXPO_OFFLINE: "1", EXPO_PUBLIC_API_BASE_URL: "https://preview.invalid" }
  });
  process.exitCode = result.status ?? 1;
} finally { fs.writeFileSync(file, original); }
