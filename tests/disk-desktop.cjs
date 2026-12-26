if (!process.argv.includes("--confirm-volume-scan"))
  throw Error(
    "此检查会扫描所选卷并更新索引。确认使用隔离测试盘后，在参数末尾添加 --confirm-volume-scan。",
  );
const work = require("./setup.cjs");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const folder = fs.mkdtempSync(path.join(work, "ui-volume-"));
console.log(folder);
const r = spawnSync(
  require("electron"),
  [
    "main.cjs",
    "--verify-app",
    "--test-location=" + folder,
    "--user-data-dir=" + folder,
    "--volume-ui",
    ...(process.argv[3] === "discover"
      ? []
      : ["--open-folder=" + process.argv[2] + ":\\."]),
  ],
  {
    env: { ...process.env, TEST_LETTER: process.argv[2] },
    timeout: 120000,
    stdio: "inherit",
  },
);
if (fs.existsSync(path.join(folder, "portable.log")))
  console.log(fs.readFileSync(path.join(folder, "portable.log"), "utf8"));
process.exitCode = r.status ?? 1;
