const fs = require("node:fs");
const path = require("node:path");
const { Catalog, identify } = require("./indexer.cjs");
const { readLibrary, withLibrary, token, paths } = require("./library.cjs");

function discover() {
  const disks = new Map();
  for (const letter of "CDEFGHIJKLMNOPQRSTUVWXYZAB") {
    const dir = letter + ":\\";
    if (!fs.existsSync(paths(dir).marker)) continue;
    try {
      const lib = readLibrary(dir);
      if (lib && !disks.has(lib.id)) disks.set(lib.id, lib);
    } catch {
      /* Explicit open reports mismatches without indexing them locally. */
    }
  }
  return [...disks.values()];
}
class Storage {
  constructor(file, testing = false) {
    this.local = new Catalog(file);
    this.testing = testing;
    this.local.db.exec(
      "CREATE TABLE IF NOT EXISTS portable_volumes(vol TEXT PRIMARY KEY,uuid TEXT NOT NULL)",
    );
  }
  roots() {
    const libraries = this.testing ? [] : discover();
    const remember = this.local.db.prepare(
      "INSERT OR IGNORE INTO portable_volumes VALUES(?,?)",
    );
    for (const l of libraries) remember.run(l.vol, l.id);
    const portable = libraries.map((l) => ({
      id: token(l.id),
      path: l.root,
      portable: true,
    }));
    const local = this.local.db
      .prepare(
        "SELECT id,path FROM roots WHERE vol NOT IN (SELECT vol FROM portable_volumes) ORDER BY id DESC",
      )
      .all();
    return [...portable, ...local];
  }
  scan(folder, expected) {
    const lib = this.testing ? null : readLibrary(folder);
    if (expected && token(lib?.id) !== expected)
      throw Error("便携盘已更换，请在最近打开中重新选择");
    if (!lib) {
      if (
        !this.testing &&
        this.local.db
          .prepare("SELECT 1 FROM portable_volumes WHERE vol=?")
          .get(identify(folder).vol)
      )
        throw Error("便携卷缺少资料库，请检查 .FileRelations 目录");
      const snapshot = this.local.scan(folder);
      this.active = { id: snapshot.root };
      return snapshot;
    }
    const id = token(lib.id);
    const d = withLibrary(lib, (c) => c.scan(lib.root));
    this.local.db
      .prepare("INSERT OR IGNORE INTO portable_volumes VALUES(?,?)")
      .run(lib.vol, lib.id);
    this.active = { id, lib, rid: d.root };
    return { ...d, root: id, portable: true };
  }
  mutate(method, id, ...args) {
    if (this.active?.id !== id) throw Error("资料库已切换，请重新打开");
    const { lib, rid } = this.active;
    if (!lib) return this.local[method](id, ...args);
    return withLibrary(lib, (c) => c[method](rid, ...args));
  }
  change(...args) {
    return this.mutate("change", ...args);
  }
  note(...args) {
    return this.mutate("note", ...args);
  }
  close() {
    this.local.close();
  }
}
module.exports = { Storage, discover };
