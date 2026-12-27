const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
module.exports = async (win, app, data) => {
  const page = win.webContents;
  const exec = (code) => page.executeJavaScript(code, true);
  const log = (msg) =>
    fs.appendFileSync(path.join(data, "checks.log"), msg + "\n");
  page.on("console-message", (event) => {
    if (event.level === "error") log(event.message);
  });
  const wait = async (code) => {
    for (let i = 0; i < 120; i++) {
      if (await exec("Boolean(" + code + ")")) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw Error(
      "timeout " +
        code +
        " " +
        (await exec("document.body.innerText.slice(0,500)")),
    );
  };
  const click = async (selector) => {
    const expr = "document.querySelector(" + JSON.stringify(selector) + ")";
    await wait(expr + " && !" + expr + ".disabled");
    await exec(expr + ".click()");
  };
  const input = async (selector, text) => {
    await exec(
      "(()=>{const el=document.querySelector(" +
        JSON.stringify(selector) +
        ');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,' +
        JSON.stringify(text) +
        ');el.dispatchEvent(new Event("input",{bubbles:true}))})()',
    );
  };
  const root = path.join(data, "示例");
  const f = (s) => path.join(root, s);
  const restart = fs.existsSync(path.join(data, "reopen.flag"));
  try {
    if (!restart) {
      fs.mkdirSync(f("资料"), { recursive: true });
      fs.mkdirSync(f("报告"), { recursive: true });
      fs.writeFileSync(f("A.txt"), "a");
      fs.writeFileSync(f("资料/B.txt"), "b");
    }
    await new Promise((resolve) => page.once("did-finish-load", resolve));
    if (process.argv.some((a) => a.startsWith("--open-folder="))) {
      await wait(
        'document.querySelector(".headline h2")?.innerText==="报告" && document.querySelector(".summary").innerText.includes("2 条关系")',
      );
      log("PASS cold launch opened subfolder in existing root");
    } else if (!restart) {
      await click("#import");
      await wait('document.querySelectorAll(".list .row").length===3');
      await click(".list .row:last-child");
      await click("#add");
      await input("#kind", "实测引用");
      await wait(
        'document.querySelector(".choice .pick:disabled")?.innerText.includes("A.txt")',
      );
      await click('.drill[title="进入 资料"]');
      await wait('document.querySelector(".pick")?.innerText==="B.txt"');
      await click("#pickCurrent");
      await wait('document.querySelector(".picked b")?.innerText==="资料"');
      await click('.trail button[title="上一级"]');
      await wait('document.querySelector("#save").disabled');
      await click('.drill[title="进入 资料"]');
      await wait('document.querySelector(".choice").innerText==="B.txt"')
      await click(".choice .pick");
      await wait(
        'document.querySelector(".picked b")?.innerText.endsWith("B.txt")',
      );
      await click(".direction button");
      await wait(
        'document.querySelector(".direction span").innerText==="B.txt"',
      );
      await click(".direction button");
      await wait(
        'document.querySelector(".direction span").innerText==="A.txt"',
      );
      await new Promise((r) => setTimeout(r, 350));
      fs.writeFileSync(
        path.join(data, "picker.png"),
        (await page.capturePage()).toPNG(),
      );
      log("PASS folder navigation, current folder, file click, direction");
      await click("#save");
      await wait('document.querySelector(".relation")');
      log("PASS import and directed relation");
      await click("#notesTab");
      async function addNote(text) {
        await click("#newNote");
        await input("#noteBody", text);
        await click("#saveNote");
        await wait('!document.querySelector(".noteForm")');
      }
      await addNote("第一条\\n多行");
      await addNote("第二条");
      await wait('document.querySelectorAll(".note").length===2');
      await click('.note button[title="编辑备注"]');
      await input("#noteBody", "第二条已编辑");
      await click("#saveNote");
      await wait(
        'document.querySelector(".note p").innerText==="第二条已编辑"',
      );
      await addNote("待删除");
      await click('.note button[title="删除备注"]');
      await click("#saveNote");
      await wait('document.querySelectorAll(".note").length===2');
      log("PASS add edit delete multiple notes");
      await click("#relationsTab");
      await click(".list .row:first-child");
      await click("#add");
      await input("#kind", "跨组依赖");
      await click('.drill[title="进入 资料"]');
      await click(".trail-path button:first-child");
      await wait('document.querySelector(".drill")');
      await click('.choice:has(.drill[title="进入 资料"]) .pick');
      await wait('document.querySelector(".picked b")?.innerText==="资料"');
      await input("#filter", "资料");
      await wait(
        'document.querySelector(".options button")?.innerText==="资料"',
      );
      await click(".options button");
      await wait('document.querySelector(".picked b")?.innerText==="资料"');
      await click(".quick-search button");
      await click('.choice:has(.drill[title="进入 资料"]) .pick');
      await wait(
        'document.querySelector(".pick[aria-pressed=true]")?.innerText==="资料"',
      );
      log("PASS breadcrumb, search, and folder click");
      await click("#save");
      await wait("!document.querySelector('.overlay')");
      await click(".list .row:last-child");
      await click("#graphTab");
      await wait('document.querySelector("#network canvas")');
      await new Promise((r) => setTimeout(r, 1150));
      await page
        .capturePage()
        .then((img) =>
          fs.writeFileSync(path.join(data, "graph.png"), img.toPNG()),
        );
      const counts = (s) =>
        wait(
          'document.querySelector(".counts")?.innerText===' + JSON.stringify(s),
        );
      await counts("2 个节点 · 1 条关系");
      await click("#global");
      await counts("4 个节点 · 2 条关系");
      await exec(
        '(()=>{const el=document.querySelector("#relationType");el.selectedIndex=2;el.dispatchEvent(new Event("change",{bubbles:true}))})()',
      );
      await counts("2 个节点 · 1 条关系");
      await wait('document.querySelectorAll(".relation").length===0');
      await exec(
        '(()=>{const el=document.querySelector("#relationType");el.selectedIndex=0;el.dispatchEvent(new Event("change",{bubbles:true}))})()',
      );
      await counts("4 个节点 · 2 条关系");
      await new Promise((r) => setTimeout(r, 600));
      fs.writeFileSync(
        path.join(data, "all.png"),
        (await page.capturePage()).toPNG(),
      );
      await click("#local");
      await counts("2 个节点 · 1 条关系");
      await new Promise((r) => setTimeout(r, 450));
      log("PASS disconnected global graph, type filter, local graph");
      const bounds = await exec(
        '(()=>{const b=document.querySelector("#network").getBoundingClientRect();return [b.left,b.top,b.width,b.height]})()',
      );
      const [left, top, width, height] = bounds;
      const pos = {
        x: Math.round(left + width / 2 + 141),
        y: Math.round(top + height / 2),
      };
      page.sendInputEvent({ type: "mouseMove", ...pos });
      page.sendInputEvent({
        type: "mouseDown",
        button: "left",
        clickCount: 1,
        ...pos,
      });
      page.sendInputEvent({
        type: "mouseUp",
        button: "left",
        clickCount: 1,
        ...pos,
      });
      await wait('document.querySelector(".info h3").innerText==="B.txt"');
      await click("#listTab");
      await wait(
        'document.querySelector(".list .active")?.innerText.includes("B.txt")',
      );
      log("PASS graph, reverse navigation and list");
      fs.renameSync(f("资料"), f("报告/新资料"));
      await wait(
        'document.querySelector(".info p").innerText.includes("新资料")',
      );
      fs.renameSync(f("报告/新资料/B.txt"), f("报告/改名.txt"));
      await wait(
        'document.querySelector(".info h3").innerText==="改名.txt" && document.querySelector(".relation")',
      );
      log("PASS live folder and file move and rename");
      await page
        .capturePage()
        .then((img) =>
          fs.writeFileSync(path.join(data, "list.png"), img.toPNG()),
        );
      fs.writeFileSync(path.join(data, "reopen.flag"), "1");
    } else {
      await wait('document.querySelector(".list .row")');
      await click(".list .row:last-child");
      await wait(
        'document.querySelector(".relation")?.innerText.includes("改名.txt")',
      );
      await click("#notesTab");
      await wait(
        'document.querySelectorAll(".note").length===2 && document.querySelector(".notes").innerText.includes("第二条已编辑")',
      );
      log("PASS persisted after Electron restart");
      const loaded = new Promise((resolve) => page.once("did-finish-load", resolve));
      page.forcefullyCrashRenderer();
      await loaded;
      await wait('document.querySelector(".summary")?.innerText.includes("2 条关系")');
      assert(win.isVisible());
      log("PASS automatic recovery after renderer exit");
      win.hide();
      assert(!win.isVisible());
      const { spawn } = require("node:child_process");
      const child = spawn(
        process.execPath,
        [
          path.resolve("main.cjs"),
          "--user-data-dir=" + data,
          "--verify-app",
          "--test-location=" + data,
          "--open-folder=" + f("报告/新资料") + path.sep + ".",
        ],
        { stdio: "ignore" },
      );
      await wait(
        'document.querySelector(".headline h2")?.innerText==="新资料"',
      );
      await wait(
        'document.querySelector(".summary").innerText.includes("2 条关系")',
      );
      assert(win.isVisible());
      log("PASS second launch revealed hidden window");
      log("PASS running instance opened subfolder in existing root");
    }
    app.exit(0);
  } catch (e) {
    log(e.stack);
    app.exit(1);
  }
};
