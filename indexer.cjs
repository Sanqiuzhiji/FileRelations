const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

function diskPath(file) {
  return file.length > 245 ? path.toNamespacedPath(file) : file;
}
function identify(file) {
  const s = fs.statSync(diskPath(file), { bigint: true });
  return {
    vol: String(s.dev),
    fid: String(s.ino),
    born: String(s.birthtimeNs),
    dir: Number(s.isDirectory()),
  };
}

class Catalog {
  constructor(location, portable = false) {
    this.portable = portable;
    this.db = new DatabaseSync(location, {
      allowExtension: false,
      enableDoubleQuotedStringLiterals: false,
    });
    if (portable)
      this.db.exec(
        "PRAGMA trusted_schema=OFF; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;",
      );

    this.db.exec(
      "PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;" +
        (portable ? "" : "PRAGMA journal_mode=WAL;"),
    );
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS roots(id INTEGER PRIMARY KEY,path TEXT UNIQUE,vol TEXT,fid TEXT,born TEXT);" +
        "CREATE TABLE IF NOT EXISTS nodes(id INTEGER PRIMARY KEY,root INTEGER REFERENCES roots,rel TEXT,vol TEXT,fid TEXT,born TEXT,dir INTEGER,live INTEGER);" +
        "CREATE INDEX IF NOT EXISTS idx_root ON nodes(root);" +
        "CREATE TABLE IF NOT EXISTS types(id INTEGER PRIMARY KEY,name TEXT UNIQUE);" +
        "CREATE TABLE IF NOT EXISTS edges(src INTEGER REFERENCES nodes,dst INTEGER REFERENCES nodes,kind INTEGER REFERENCES types,PRIMARY KEY(src,dst,kind));" +
        "CREATE INDEX IF NOT EXISTS idx_dst ON edges(dst);" +
        "CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY AUTOINCREMENT, node INTEGER NOT NULL REFERENCES nodes(id), body TEXT NOT NULL, updated INTEGER NOT NULL);" +
        "CREATE INDEX IF NOT EXISTS idx_notes_node ON notes(node);",
    );
  }
  transaction(fn) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  roots() {
    return this.db.prepare("SELECT id,path FROM roots ORDER BY id DESC").all();
  }
  scan(folder) {
    const rootPath = path.resolve(folder);
    const storedPath = this.portable ? "." : rootPath;
    if (this.portable) this.folder = rootPath;
    const top = identify(rootPath);
    if (!top.dir) throw Error("请选择文件夹");
    const same = (a, b) =>
      a.vol === b.vol && a.fid === b.fid && a.born === b.born;
    let root = this.db
      .prepare("SELECT * FROM roots WHERE path=?")
      .get(storedPath);
    if (!this.portable && !root && top.fid !== "0") {
      const candidates = this.db
        .prepare("SELECT * FROM roots WHERE vol=? AND fid=? AND born=?")
        .all(top.vol, top.fid, top.born);
      if (candidates.length === 1) {
        const match = candidates[0];
        try {
          if (
            fs.realpathSync.native(match.path).toLowerCase() ===
            fs.realpathSync.native(rootPath).toLowerCase()
          )
            root = match;
        } catch (e) {
          if (e.code === "ENOENT") root = match;
        }
      }
    }
    if (root && !same(root, top))
      throw Error("根目录的磁盘标识已改变，请核对原目录。原关系已保留。");
    const rows = [{ ...top, rel: "" }];
    let skipped = 0;
    for (const item of rows) {
      if (!item.dir) continue;
      const base = path.join(rootPath, item.rel);
      let entries;
      try {
        entries = fs.readdirSync(diskPath(base), { withFileTypes: true });
      } catch (e) {
        if (!item.rel) throw e;
        skipped++;
        continue;
      }
      for (const entry of entries) {
        const rel = path.join(item.rel, entry.name);
        if (
          this.portable &&
          !item.rel &&
          [
            ".filerelations",
            "system volume information",
            "$recycle.bin",
          ].includes(entry.name.toLowerCase())
        )
          continue;
        if (
          entry.isSymbolicLink() ||
          path.resolve(rootPath, rel).toLowerCase() === __dirname.toLowerCase()
        ) {
          skipped++;
          continue;
        }
        try {
          rows.push({ ...identify(path.join(rootPath, rel)), rel });
        } catch {
          skipped++;
        }
      }
    }
    if (!same(top, identify(rootPath)))
      throw Error("扫描过程中根目录变化，请刷新");
    return this.transaction(() => {
      if (root && root.path !== storedPath)
        this.db
          .prepare("UPDATE roots SET path=? WHERE id=?")
          .run(storedPath, root.id);
      const rid =
        root?.id ??
        this.db
          .prepare("INSERT INTO roots(path,vol,fid,born) VALUES(?,?,?,?)")
          .run(storedPath, top.vol, top.fid, top.born).lastInsertRowid;
      const old = this.db.prepare("SELECT * FROM nodes WHERE root=?").all(rid);
      const key = (n) => [n.vol, n.fid, n.born, n.dir].join("/");
      const known = new Map(),
        counts = new Map();
      for (const n of old) {
        const k = key(n);
        if (!known.has(k)) known.set(k, []);
        known.get(k).push(n);
      }
      for (const n of rows) counts.set(key(n), (counts.get(key(n)) || 0) + 1);
      const insert = this.db.prepare(
        "INSERT INTO nodes(root,rel,vol,fid,born,dir,live) VALUES(?,?,?,?,?,?,1)",
      );
      const update = this.db.prepare(
        "UPDATE nodes SET rel=?,live=1 WHERE id=?",
      );
      const seen = new Set();
      for (const n of rows) {
        const k = key(n),
          matches = known.get(k) || [];
        const prev =
          matches.length === 1 && counts.get(k) === 1 && n.fid !== "0"
            ? matches[0]
            : matches.find((x) => x.rel === n.rel);
        if (prev) {
          seen.add(prev.id);
          if (prev.rel !== n.rel || !prev.live) update.run(n.rel, prev.id);
        } else insert.run(rid, n.rel, n.vol, n.fid, n.born, n.dir);
      }
      const mark = this.db.prepare("UPDATE nodes SET live=0 WHERE id=?");
      for (const n of old) if (n.live && !seen.has(n.id)) mark.run(n.id);
      return { ...this.snapshot(rid), skipped };
    });
  }
  snapshot(root, metadataOnly = false) {
    return {
      ...(!metadataOnly
        ? {
            root,
            folder:
              this.folder ??
              this.db.prepare("SELECT path FROM roots WHERE id=?").get(root)
                .path,
            nodes: this.db
              .prepare(
                "SELECT id,rel,dir,live FROM nodes WHERE root=? AND (live=1 OR id IN (SELECT src FROM edges UNION SELECT dst FROM edges UNION SELECT node FROM notes))",
              )
              .all(root),
          }
        : {}),
      notes: this.db
        .prepare(
          "SELECT t.* FROM notes t JOIN nodes n ON n.id=t.node WHERE n.root=? ORDER BY t.updated DESC,t.id DESC",
        )
        .all(root),
      types: this.db.prepare("SELECT * FROM types ORDER BY id").all(),
      edges: this.db
        .prepare(
          "SELECT e.* FROM edges e JOIN nodes n ON e.src=n.id WHERE n.root=?",
        )
        .all(root),
    };
  }
  change(root, src, dst, name, remove = false) {
    name = name.trim();
    if (!name || name.length > 48 || src === dst)
      throw Error("请填写关系名称并选择另一个节点");
    return this.transaction(() => {
      const nodes = this.db
        .prepare("SELECT live FROM nodes WHERE root=? AND id IN (?,?)")
        .all(root, src, dst);
      if (nodes.length !== 2 || (!remove && nodes.some((n) => !n.live)))
        throw Error("节点不可用，请重新选择");
      this.db.prepare("INSERT OR IGNORE INTO types(name) VALUES(?)").run(name);
      const kind = this.db
        .prepare("SELECT id FROM types WHERE name=?")
        .get(name).id;
      if (remove)
        this.db
          .prepare("DELETE FROM edges WHERE src=? AND dst=? AND kind=?")
          .run(src, dst, kind);
      else if (
        !this.db
          .prepare("INSERT OR IGNORE INTO edges VALUES(?,?,?)")
          .run(src, dst, kind).changes
      )
        throw Error("这条关系已存在");
      return this.snapshot(root, this.portable);
    });
  }
  note(root, node, id, text) {
    return this.transaction(() => {
      if (
        !this.db
          .prepare("SELECT 1 FROM nodes WHERE root=? AND id=?")
          .get(root, node)
      )
        throw Error("找不到备注所属项目");
      if (text === null) {
        if (
          !id ||
          !this.db
            .prepare("DELETE FROM notes WHERE id=? AND node=?")
            .run(id, node).changes
        )
          throw Error("备注已删除");
      } else {
        if (typeof text !== "string" || !text.trim() || text.length > 12000)
          throw Error("请输入 1 到 12000 字的备注");
        if (id) {
          if (
            !this.db
              .prepare(
                "UPDATE notes SET body=?,updated=? WHERE node=? AND id=?",
              )
              .run(text.trim(), Date.now(), node, id).changes
          )
            throw Error("备注已删除");
        } else
          this.db
            .prepare("INSERT INTO notes(node,body,updated) VALUES(?,?,?)")
            .run(node, text.trim(), Date.now());
      }
      return this.snapshot(root, this.portable);
    });
  }
  close() {
    this.db.close();
  }
}
module.exports = { Catalog, identify };
