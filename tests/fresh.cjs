const work = require("./setup.cjs");
const fs = require("node:fs");
const path = require("node:path");
const location = fs.mkdtempSync(path.join(work, "ui-"));
console.log(location);
fs.writeFileSync(path.join(work, "latest.txt"), location);
const { spawnSync } = require("node:child_process");
for (let i = 0; i < 3; i++) {
  const res = spawnSync(
    require("electron"),
    [
      "main.cjs",
      "--user-data-dir=" + location,
      "--verify-app",
      "--test-location=" + location,
      ...(i === 2
        ? [
            "--open-folder=" +
              path.join(location, "示例", "报告") +
              path.sep +
              ".",
          ]
        : []),
    ],
    { stdio: "inherit", timeout: 30000 },
  );
  if (fs.existsSync(path.join(location, "checks.log")))
    console.log(fs.readFileSync(path.join(location, "checks.log"), "utf8"));
  if (res.status !== 0) process.exit(1);
}
