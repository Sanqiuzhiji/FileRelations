const work = require("./setup.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Catalog } = require("../indexer.cjs");
test("NTFS rename, move, offline restart, replacement and recovery", (t) => {
  const tmp = fs.mkdtempSync(path.join(work, "case-"));
  let folder = path.join(tmp, "资料");
  const loc = (name) => path.join(folder, name);
  fs.mkdirSync(loc("原材料/子目录"), { recursive: true });
  fs.mkdirSync(loc("推论"));
  fs.writeFileSync(loc("原材料/子目录/A.pdf"), "A");
  fs.writeFileSync(loc("推论/B.pdf"), "B");
  const db = path.join(tmp, "test.sqlite");
  let c = new Catalog(db);
  t.after(() => {
    c.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  let data = c.scan(folder);
  const id = (rel) =>
    data.nodes.find((n) => n.live && n.rel === path.normalize(rel))?.id;
  const a = id("原材料/子目录/A.pdf"),
    b = id("推论/B.pdf"),
    raw = id("原材料"),
    result = id("推论");
  c.change(data.root, a, b, "引用");
  c.change(data.root, raw, result, "推导");
  c.note(data.root, a, 0, "第一条");
  c.note(data.root, a, 0, "第二条");
  c.note(data.root, b, 0, "仅属于原件");
  const orig = c.change(data.root, a, result, "补充").edges;
  function verify(file, dir) {
    data = c.scan(folder);
    assert.equal(id(file), a);
    assert.equal(id(dir), raw);
    assert.deepEqual(data.edges, orig);
    assert.deepEqual(
      data.notes.filter((t) => t.node === a).map((t) => t.body),
      ["第二条", "第一条"],
    );
    assert.equal(data.notes.find((t) => t.body === "仅属于原件").node, b);
  }
  fs.renameSync(loc("原材料/子目录/A.pdf"), loc("原材料/子目录/新版.pdf"));
  verify("原材料/子目录/新版.pdf", "原材料");
  fs.renameSync(loc("原材料/子目录/新版.pdf"), loc("推论/新版.pdf"));
  verify("推论/新版.pdf", "原材料");
  fs.renameSync(loc("原材料"), loc("数据"));
  verify("推论/新版.pdf", "数据");
  fs.renameSync(loc("数据"), loc("推论/数据"));
  verify("推论/新版.pdf", "推论/数据");
  c.close();
  fs.renameSync(loc("推论"), loc("最终结论"));
  fs.renameSync(loc("最终结论/新版.pdf"), loc("最终结论/数据/离线.pdf"));
  c = new Catalog(db);
  verify("最终结论/数据/离线.pdf", "最终结论/数据");
  assert.equal(id("最终结论"), result);
  assert.equal(id("最终结论/B.pdf"), b);
  fs.renameSync(loc("最终结论/B.pdf"), path.join(tmp, "outside.pdf"));
  fs.writeFileSync(loc("最终结论/B.pdf"), "replacement");
  data = c.scan(folder);
  assert.notEqual(id("最终结论/B.pdf"), b);
  assert.equal(data.nodes.find((n) => n.id === b).live, 0);
  assert.equal(
    data.notes.some((t) => t.node === id("最终结论/B.pdf")),
    false,
  );
  assert.deepEqual(data.edges, orig);
  fs.renameSync(path.join(tmp, "outside.pdf"), loc("旧B.pdf"));
  data = c.scan(folder);
  assert.equal(id("旧B.pdf"), b);
  const moved = path.join(tmp, "新位置");
  fs.renameSync(folder, moved);
  folder = moved;
  verify("最终结论/数据/离线.pdf", "最终结论/数据");
  assert.equal(c.roots().length, 1);
  assert.equal(c.roots()[0].path, moved);
  assert.equal(c.change(data.root, a, b, "引用", true).edges.length, 2);
});
