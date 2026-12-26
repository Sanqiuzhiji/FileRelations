const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { DatabaseSync, backup } = require("node:sqlite");
const { Catalog, identify } = require("./indexer.cjs");
const metadata = ".FileRelations";
const volumeRoot = (dir) => path.parse(path.resolve(dir)).root;
const token = (id) => "library:" + id;
function paths(dir) {
  const root = volumeRoot(dir);
  const home = path.join(root, metadata);
  return {
    root,
    home,
    marker: path.join(home, "library.json"),
    file: path.join(home, "catalog.sqlite"),
  };
}
function readLibrary(dir) {
  const p = paths(dir);
  if (!fs.existsSync(p.marker)) {
    if (fs.existsSync(p.home)) throw Error("便携库标记缺失，请核对资料盘");
    return null;
  }
  for (const name of [p.home, p.marker, p.file]) {
    const stat = fs.lstatSync(name);
    if (
      stat.isSymbolicLink() ||
      (name === p.home ? !stat.isDirectory() : !stat.isFile())
    )
      throw Error("便携库文件异常");
  }
  const info = JSON.parse(fs.readFileSync(p.marker, "utf8"));
  const disk = identify(p.root);
  if (
    info.format !== 1 ||
    !/^[a-f0-9-]{36}$/.test(info.id) ||
    info.vol !== disk.vol ||
    info.fid !== disk.fid ||
    info.born !== disk.born
  )
    throw Error("便携库与当前磁盘不匹配，请核对硬盘");
  return { ...p, ...{ id: info.id, vol: info.vol } };
}
function withLibrary(lib, fn) {
  const current = readLibrary(lib.root);
  if (!current || current.id !== lib.id)
    throw Error("资料盘已断开或更换，请重新打开");
  const db = new Catalog(current.file, true);
  try {
    const id = db.db
      .prepare("SELECT uuid FROM library WHERE version=1")
      .get()?.uuid;
    if (id !== lib.id) throw Error("便携库编号与数据库不匹配");
    return fn(db);
  } finally {
    db.close();
  }
}
function transfer(source, db, folder, rid) {
  const top = identify(folder);
  const roots = source
    .prepare("SELECT * FROM roots WHERE vol=?")
    .all(top.vol)
    .filter((r) => volumeRoot(r.path).toLowerCase() === folder.toLowerCase());
  const lookup = new Map();
  for (const n of db.prepare("SELECT * FROM nodes").iterate()) {
    lookup.set([n.vol, n.fid, n.born, n.dir, n.rel].join("/"), n.id);
  }
  const map = new Map();
  const find = db.prepare(
    "SELECT id FROM nodes WHERE root=? AND vol=? AND fid=? AND born=? AND dir=?",
  );
  const add = db.prepare(
    "INSERT INTO nodes(root,rel,vol,fid,born,dir,live) VALUES(?,?,?,?,?,?,0)",
  );
  for (const r of roots) {
    for (const n of source
      .prepare("SELECT * FROM nodes WHERE root=?")
      .iterate(r.id)) {
      const rel = path.relative(folder, path.join(r.path, n.rel));
      if (
        rel.startsWith(".." + path.sep) ||
        path.isAbsolute(rel) ||
        rel === ".."
      )
        throw Error("原索引路径超出卷范围");
      const key = [n.vol, n.fid, n.born, n.dir, rel].join("/");
      let id = lookup.get(key);
      if (!id && n.fid !== "0") {
        const matches = find.all(rid, n.vol, n.fid, n.born, n.dir);
        if (matches.length === 1) id = matches[0].id;
      }
      if (!id)
        id = add.run(rid, rel, n.vol, n.fid, n.born, n.dir).lastInsertRowid;
      lookup.set(key, id);
      map.set(n.id, id);
    }
  }
  const kind = db.prepare("INSERT OR IGNORE INTO types VALUES(?,?)");
  for (const t of source.prepare("SELECT * FROM types").all())
    kind.run(t.id, t.name);
  const edge = db.prepare("INSERT OR IGNORE INTO edges VALUES(?,?,?)");
  let total = 0;
  for (const e of source.prepare("SELECT * FROM edges").all()) {
    if (!map.has(e.src) && !map.has(e.dst)) continue;
    if (!map.has(e.src) || !map.has(e.dst) || map.get(e.src) === map.get(e.dst))
      throw Error("关系端点无法安全合并");
    edge.run(map.get(e.src), map.get(e.dst), e.kind);
    total++;
  }
  let notes = 0;
  const addNote = db.prepare(
    "INSERT INTO notes(node,body,updated) VALUES(?,?,?)",
  );
  for (const n of source.prepare("SELECT * FROM notes").all())
    if (map.has(n.node)) {
      addNote.run(map.get(n.node), n.body, n.updated);
      notes++;
    }
  return {
    roots: roots.length,
    imported: map.size,
    distinct: new Set(map.values()).size,
    total,
    notes,
  };
}
async function createLibrary(folder, sourceFile) {
  const p = paths(folder);
  if (path.resolve(folder) !== p.root) throw Error("必须指定整卷根目录");
  const disk = identify(p.root);
  const info = {
    format: 1,
    id: randomUUID(),
    vol: disk.vol,
    fid: disk.fid,
    born: disk.born,
  };
  const source = new DatabaseSync(sourceFile, { readOnly: true });
  if (source.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
    throw Error("备份检查失败");
  fs.mkdirSync(p.home);
  const db = new Catalog(p.file, true);
  try {
    console.time("scan");
    const result = db.scan(p.root);
    console.timeEnd("scan");
    const stats = db.transaction(() => {
      db.db.exec(
        "CREATE TABLE library(uuid TEXT PRIMARY KEY,version INTEGER NOT NULL)",
      );
      db.db.prepare("INSERT INTO library VALUES(?,1)").run(info.id);
      return transfer(source, db.db, p.root, result.root);
    });
    const snapshot = db.snapshot(result.root);
    const dead = snapshot.nodes.filter((n) => !n.live).length;
    const check = db.db.prepare("PRAGMA integrity_check").get().integrity_check;
    if (check !== "ok" || db.db.prepare("PRAGMA foreign_key_check").get())
      throw Error("便携库完整性检查失败");
    const backups = path.join(p.home, "backups");
    fs.mkdirSync(backups);
    await backup(db.db, path.join(backups, "initial.sqlite"));
    console.log({
      ...stats,
      library: info.id,
      live: snapshot.nodes.length - dead,
      dead,
      skipped: result.skipped,
      edges: snapshot.edges.length,
      notes: snapshot.notes.length,
      check,
    });
  } finally {
    db.close();
    source.close();
  }
  fs.writeFileSync(p.marker, JSON.stringify(info, null, 2), { flag: "wx" });
}
module.exports = {
  metadata,
  paths,
  readLibrary,
  withLibrary,
  createLibrary,
  token,
  volumeRoot,
};
