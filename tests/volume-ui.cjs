const fs = require("node:fs");
const path = require("node:path");
module.exports = async (win, app, data) => {
  const wc = win.webContents;
  const log = (s) =>
    fs.appendFileSync(path.join(data, "portable.log"), s + "\n");
  try {
    await new Promise((r) => wc.once("did-finish-load", r));
    for (let i = 0; i < 500; i++) {
      const result = await wc.executeJavaScript(
        '({folder:document.querySelector("footer span:nth-child(2)")?.innerText,summary:document.querySelector(".summary")?.innerText,error:document.querySelector(".alert")?.innerText})',
      );
      if (result.error) throw Error(result.error);
      if (result.folder) {
        log(JSON.stringify(result));
        if (
          !result.folder.includes("便携资料库") ||
          !result.folder.includes(process.env.TEST_LETTER + ":") ||
          !/\d+ 条关系/.test(result.summary)
        )
          throw Error("资料库不匹配");
        await wc.executeJavaScript(
          'document.querySelector("#graphTab").click()',
        );
        await new Promise((r) => setTimeout(r, 400));
        await wc.executeJavaScript('document.querySelector("#global").click()');
        await new Promise((r) => setTimeout(r, 900));
        const counts = await wc.executeJavaScript(
          'document.querySelector(".counts")?.innerText',
        );
        if (
          !counts ||
          !counts.endsWith("· " + result.summary.match(/\d+ 条关系/)[0])
        )
          throw Error("关系图结果 " + counts);
        log("PASS " + counts);
        app.exit(0);
        return;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    throw Error("便携启动超时");
  } catch (e) {
    log(e.stack);
    app.exit(1);
  }
};
