const work = require("./setup.cjs");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { Catalog } = require("../indexer.cjs");
const { Storage } = require("../storage.cjs");
const { createLibrary, readLibrary } = require("../library.cjs");
const assert = require("node:assert/strict");
const base = fs.mkdtempSync(path.join(work, "sample-"));
const drive = path.join(base, "测试盘");
fs.mkdirSync(path.join(drive, "资料", "来源"), { recursive: true });
fs.mkdirSync(path.join(drive, "资料", "结论"));
fs.writeFileSync(path.join(drive, "资料", "来源", "A.txt"), "A");
fs.writeFileSync(path.join(drive, "资料", "结论", "B.txt"), "B");
function mount(letter, func) {
  const root = letter + ":\\";
  const subst = path.join(process.env.SystemRoot, "System32", "subst.exe");
  execFileSync(subst, [letter + ":", drive]);
  try {
    assert.equal(
      fs.realpathSync.native(root).toLowerCase(),
      drive.toLowerCase(),
    );
    return func(root);
  } finally {
    execFileSync(subst, [letter + ":", "/D"]);
  }
}
async function test() {
  const backup = path.join(base, "source.sqlite");
  const old = new Catalog(backup);
  mount("T", (src) => {
    const source = old.scan(path.join(src, "资料"));
    const a = source.nodes.find((n) => n.rel.endsWith("A.txt")).id;
    const b = source.nodes.find((n) => n.rel.endsWith("B.txt")).id;
    old.change(source.root, a, b, "引用");
    old.note(source.root, a, 0, "第一条");
    const nested = old.scan(path.join(src, "资料", "来源"));
    old.note(
      nested.root,
      nested.nodes.find((n) => n.rel === "A.txt").id,
      0,
      "第二条",
    );
    old.close();
  });
  const root = "T:\\";
  const subst = path.join(process.env.SystemRoot, "System32", "subst.exe");
  execFileSync(subst, ["T:", drive]);
  let first;
  try {
    assert.equal(
      fs.realpathSync.native(root).toLowerCase(),
      drive.toLowerCase(),
    );
    await createLibrary(root, backup);
    first = readLibrary(root);
  } finally {
    execFileSync(subst, ["T:", "/D"]);
  }
  let key, id;
  mount("U", (dir) => {
    const machine = new Storage(path.join(base, "notebook.sqlite"));
    const d = machine.scan(dir);
    key = d.root;
    assert.equal(readLibrary(dir).id, first.id);
    assert.equal(d.edges.length, 1);
    id = d.edges[0].src;
    assert.deepEqual(
      d.notes.map((n) => n.node),
      [id, id],
    );
    machine.note(key, id, 0, "笔记本追加");
    machine.change(key, d.edges[0].dst, id, "补充");
    machine.close();
    fs.renameSync(
      path.join(dir, "资料", "来源", "A.txt"),
      path.join(dir, "资料", "改名.txt"),
    );
  });
  mount("T", (dir) => {
    const machine = new Storage(path.join(base, "desktop.sqlite"));
    const d = machine.scan(dir, key);
    assert.equal(d.nodes.find((n) => n.rel.endsWith("改名.txt")).id, id);
    assert.equal(d.notes.length, 3);
    assert(d.notes.every((n) => n.node === id));
    assert.equal(d.edges.length, 2);
    assert.throws(() => machine.scan(dir, "library:wrong"));
    machine.close();
  });
  console.log(
    "PASS T → U → T, nested notes merged, new relation and note persisted, rename retained identity; mismatched library refused",
  );
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
