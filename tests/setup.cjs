const fs = require("node:fs");
const path = require("node:path");
const work = path.resolve(__dirname, "..", "work");
fs.mkdirSync(work, { recursive: true });
module.exports = work;
