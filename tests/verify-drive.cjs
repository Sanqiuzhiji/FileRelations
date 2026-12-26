if (!process.argv.includes("--confirm-volume-scan"))
  throw Error(
    "此检查会扫描所选卷并更新索引。确认使用隔离测试盘后，在参数末尾添加 --confirm-volume-scan。",
  );
const work = require("./setup.cjs");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const assert = require("node:assert/strict");
const { Storage } = require("../storage.cjs");
const { identify } = require("../indexer.cjs");
const { readLibrary, withLibrary } = require("../library.cjs");
const [dir, copy] = process.argv.slice(2);
const db = new DatabaseSync(copy, { readOnly: true });
const lib = readLibrary(dir);
assert(lib);
const local = fs.mkdtempSync(path.join(work, "machine-"));
const store = new Storage(path.join(local, "empty.sqlite"));
const live = store.scan(dir);
const items = new Map(live.nodes.map((n) => [n.id, n]));
const kinds = new Map(live.types.map((t) => [t.id, t.name]));
const signature = (n) => [n.vol, n.fid, n.born, n.dir].join("-");
const old = new Map(
  db
    .prepare("SELECT * FROM nodes WHERE vol=?")
    .all(lib.vol)
    .map((n) => [n.id, signature(n)]),
);
const edgeKeys = db
  .prepare("SELECT e.*,t.name FROM edges e JOIN types t ON t.id=e.kind")
  .all()
  .filter((e) => old.has(e.src))
  .map((e) => [old.get(e.src), old.get(e.dst), e.name]);
function identity(id) {
  const n = items.get(id);
  assert(n.live && !path.isAbsolute(n.rel));
  return signature(identify(path.join(live.folder, n.rel)));
}
assert.deepEqual(
  live.edges
    .map((e) => [identity(e.src), identity(e.dst), kinds.get(e.kind)])
    .sort(),
  edgeKeys.sort(),
);
assert.deepEqual(
  live.notes.map((n) => [identity(n.node), n.body, n.updated]).sort(),
  db
    .prepare("SELECT * FROM notes")
    .all()
    .filter((n) => old.has(n.node))
    .map((n) => [old.get(n.node), n.body, n.updated])
    .sort(),
);
assert.equal(live.folder, path.resolve(dir));
assert(
  !live.nodes.some(
    (n) =>
      path.isAbsolute(n.rel) ||
      n.rel.toLowerCase().startsWith(".filerelations"),
  ),
);
assert.equal(store.local.roots().length, 0);
const keys = live.edges.map((e) => [e.src, e.dst, e.kind]).sort();
const keyfile = path.join(work, "letter-baseline.json");
const summary = JSON.stringify([live.root, keys]);
if (!fs.existsSync(keyfile)) fs.writeFileSync(keyfile, summary);
else assert.equal(fs.readFileSync(keyfile, "utf8"), summary);
withLibrary(lib, (c) => {
  assert.equal(c.roots()[0].path, ".");
  assert.equal(
    c.db.prepare("PRAGMA integrity_check").get().integrity_check,
    "ok",
  );
  assert.equal(c.db.prepare("PRAGMA foreign_key_check").get(), undefined);
});
console.log(
  "PASS",
  live.folder,
  live.root,
  live.nodes.length,
  live.skipped,
  "skipped",
  keys,
  live.notes.length,
  "notes; endpoints, direction, types, IDs, integrity verified",
);
db.close();
store.close();
