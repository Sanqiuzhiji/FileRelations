const { Storage } = require("./storage.cjs");
const db = new Storage(process.argv[2], process.argv[3] === "isolated");
process.parentPort.on("message", ({ data: { id, action, args } }) => {
  try {
    const result = db[action](...args);
    process.parentPort.postMessage({ id, result });
  } catch (e) {
    process.parentPort.postMessage({ id, error: e.message });
  }
});
