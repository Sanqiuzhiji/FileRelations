import React, { useState as state, useEffect, useMemo, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Network,
  Folder,
  FolderOpen,
  FolderPlus,
  FileText,
  ChevronRight,
  Search,
  ArrowRight,
  ArrowLeft,
  ArrowUp,
  RefreshCw,
  Plus,
  X,
  Trash2,
  LocateFixed,
  History,
  FolderTree,
  Boxes,
  FileImage,
  FileSpreadsheet,
  FileCode2,
  File,
  Check,
  ArrowRightLeft,
  ExternalLink,
  PanelLeft,
} from "lucide-react";
import { Notes, type Note } from "./notes";
import { Graph } from "./graph";
import "./style.css";
import "./extra.css";

type Row = { id: number; rel: string; dir: number; live: number };
type Item = Row & { name: string; parent: string };
type Edge = { src: number; dst: number; kind: number };
type RootKey = number | string;
type Data = {
  portable?: boolean;
  folder: string;
  root: RootKey;
  nodes: Row[];
  edges: Edge[];
  notes: Note[];
  location?: number;
  types: { id: number; name: string }[];
  skipped?: number;
  watching?: boolean;
};
type Recent = { id: RootKey; path: string; portable?: boolean };
declare global {
  interface Window {
    files: {
      note(
        root: RootKey,
        node: number,
        id: number,
        text: string | null,
      ): Promise<Data>;
      pendingFolder(): Promise<boolean>;
      folderRequested(fn: () => void): () => void;
      external(): Promise<Data | null>;
      roots(): Promise<Recent[]>;
      choose(): Promise<Data | null>;
      recent(id: RootKey): Promise<Data>;
      refresh(): Promise<Data>;
      show(id: number, reveal: boolean): Promise<string>;
      change(
        id: RootKey,
        src: number,
        dst: number,
        name: string,
        remove: boolean,
      ): Promise<Data>;
      dirty(fn: () => void): () => void;
      lost(fn: () => void): () => void;
    };
  }
}
const api = window.files;
const base = (s: string) => s.split("\\").filter(Boolean).pop() || s;
const parent = (s: string) => s.slice(0, Math.max(0, s.lastIndexOf("\\")));
const sort = new Intl.Collator("zh-CN", { numeric: true });
function indexOf(data: Data) {
  const items = data.nodes.map((n) => ({
    ...n,
    name: base(n.rel || data.folder),
    parent: parent(n.rel),
  }));
  const byId = new Map(items.map((n) => [n.id, n]));
  const live = items.filter((n) => n.live);
  const paths = new Map(live.map((n) => [n.rel, n]));
  const children = new Map<string, Item[]>();
  for (const n of live)
    if (n.rel) {
      if (!children.has(n.parent)) children.set(n.parent, []);
      children.get(n.parent)!.push(n);
    }
  for (const list of children.values())
    if (list.length > 1)
      list.sort((a, b) => b.dir - a.dir || sort.compare(a.name, b.name));
  return { byId, live, paths, children };
}
function modelOf(data: Data, index: ReturnType<typeof indexOf>) {
  const links = new Map<number, Edge[]>();
  for (const e of data.edges)
    for (const id of [e.src, e.dst]) {
      if (!links.has(id)) links.set(id, []);
      links.get(id)!.push(e);
    }
  return {
    ...data,
    ...index,
    links,
    noted: new Set(data.notes.map((n) => n.node)),
    type: new Map(data.types.map((t) => [t.id, t.name])),
  };
}
export type Model = ReturnType<typeof modelOf>;
function Icon({ n }: { n: Item }) {
  const ext = n.name.split(".").pop()!.toLowerCase();
  if (n.dir) return <Folder className="folder" />;
  if (["jpg", "png", "jpeg", "gif", "webp", "svg"].includes(ext))
    return <FileImage color="#9467cd" />;
  if (["xlsx", "xls", "csv"].includes(ext))
    return <FileSpreadsheet color="#158967" />;
  if (["js", "c", "cpp", "py", "ts", "json"].includes(ext))
    return <FileCode2 color="#66728e" />;
  return <FileText color={ext === "pdf" ? "#d15d51" : "#5386bd"} />;
}
function TargetPicker({
  model,
  source,
  start,
  target,
  choose,
}: {
  model: Model;
  source: number;
  start: number;
  target: number;
  choose: (id: number) => void;
}) {
  const [directory, browse] = state(start);
  const [filter, find] = state("");
  const [limit, more] = state(150);
  const list = useRef<HTMLDivElement>(null);
  const trail = useRef<HTMLDivElement>(null);
  const root = model.paths.get("")!;
  const candidate = model.byId.get(directory);
  const here = candidate?.live && candidate.dir ? candidate : root;
  const selected = model.byId.get(target);
  const query = filter.trim().toLowerCase().replaceAll("/", "\\");
  const items = useMemo(
    () =>
      query
        ? model.live.filter(
            (n) =>
              n.id !== source &&
              (n.rel || n.name).toLowerCase().includes(query),
          )
        : model.children.get(here.rel) || [],
    [model, here.rel, source, query],
  );
  const crumbs = [here];
  while (crumbs[0].rel) {
    const p = model.paths.get(crumbs[0].parent);
    if (!p) break;
    crumbs.unshift(p);
  }
  useEffect(() => {
    more(150);
    if (list.current) list.current.scrollTop = 0;
    if (trail.current) trail.current.scrollLeft = trail.current.scrollWidth;
  }, [here.id, here.rel, query]);
  function enter(id: number) {
    find("");
    browse(id);
    choose(0);
  }
  return (
    <div className="picker">
      <div className="picker-top">
        <label htmlFor="filter">关联项目</label>
        <div className="quick-search">
          <Search />
          <input
            id="filter"
            value={filter}
            placeholder="搜索整个目录"
            onChange={(e) => {
              find(e.target.value);
              choose(0);
            }}
          />
          {filter && (
            <button type="button" title="清空搜索" onClick={() => find("")}>
              <X />
            </button>
          )}
        </div>
      </div>
      <div className="browser">
        <div className="trail">
          {query ? (
            <>
              <button type="button" onClick={() => find("")}>
                <ArrowLeft />
                返回目录
              </button>
              <small>搜索结果 · {items.length}</small>
            </>
          ) : (
            <>
              <button
                type="button"
                title="上一级"
                disabled={!here.rel}
                onClick={() => enter(crumbs[crumbs.length - 2].id)}
              >
                <ArrowUp />
              </button>
              <div className="trail-path" ref={trail}>
                {crumbs.map((n, i) => (
                  <React.Fragment key={n.id}>
                    {i > 0 && <ChevronRight />}
                    <button
                      type="button"
                      title={n.rel || n.name}
                      onClick={() => enter(n.id)}
                    >
                      {n.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>
              <button
                type="button"
                id="pickCurrent"
                disabled={here.id === source}
                onClick={() => choose(here.id)}
              >
                选此文件夹
              </button>
            </>
          )}
        </div>
        <div className="options" ref={list}>
          {items.slice(0, limit).map((n) => (
            <div
              key={n.id}
              className={"choice " + (target === n.id ? "active" : "")}
            >
              <button
                type="button"
                className="pick"
                title={n.rel || root.name}
                disabled={n.id === source}
                aria-pressed={target === n.id}
                onClick={() => choose(n.id)}
                onDoubleClick={() => n.dir && enter(n.id)}
              >
                <Icon n={n} />
                <span>{query ? n.rel || root.name : n.name}</span>
                {n.id === source ? (
                  <small>当前项目</small>
                ) : target === n.id ? (
                  <Check />
                ) : null}
              </button>
              {!!n.dir && (
                <button
                  className="drill"
                  title={"进入 " + n.name}
                  type="button"
                  onClick={() => enter(n.id)}
                >
                  进入
                  <ChevronRight />
                </button>
              )}
            </div>
          ))}
          {!items.length && (
            <p className="muted">{query ? "没有匹配项" : "文件夹为空"}</p>
          )}
          {items.length > limit && (
            <button
              className="load"
              type="button"
              onClick={() => more(limit + 150)}
            >
              加载更多（剩余 {items.length - limit} 项）
            </button>
          )}
        </div>
      </div>
      <div className="picked">
        {selected?.live ? (
          <>
            <Check />
            已选中{" "}
            <b title={selected.rel || root.name}>{selected.rel || root.name}</b>
          </>
        ) : target ? (
          "所选项目已失效，请重新选择"
        ) : (
          "单击名称选中，点「进入」浏览子目录"
        )}
      </div>
    </div>
  );
}
function App() {
  const [data, set] = state<Data | null>(null),
    [recent, roots] = state<Recent[]>([]);
  const [sel, select] = state(0),
    [dir, nav] = state(0),
    [focus, center] = state(0);
  const [scope, setScope] = state(0);
  const [global, overview] = state(false),
    [kind, restrict] = state(0),
    [notes, showNotes] = state(false);
  const [graph, view] = state(false),
    [query, search] = state(""),
    [error, warn] = state(""),
    [busy, working] = state(false);
  const [expanded, expand] = state(new Set<number>()),
    [history, hist] = state(false);
  const [dialog, edit] = state(false),
    [target, targetId] = state(0),
    [label, type] = state(""),
    [reverse, flip] = state(false);
  const [del, confirm] = state<Edge | null>(null),
    [offline, setOffline] = state(false);
  const positions = useRef(new Map<number, number>());
  const selections = useRef(new Map<number, number>());
  const pendingFolder = useRef(false);
  const lock = useRef(false),
    again = useRef(false);
  const index = useMemo(
    () => (data ? indexOf(data) : null),
    [data?.nodes, data?.folder],
  );
  const model = useMemo(
    () => (data && index ? modelOf(data, index) : null),
    [data, index],
  );
  const root = model?.paths.get("")!,
    current = model?.byId.get(sel) || root;
  const folder = model?.byId.get(dir)?.live ? model.byId.get(dir)! : root;
  useEffect(() => {
    const status = error
      ? "打开遇到问题"
      : busy
        ? model
          ? "正在更新…"
          : "正在读取文件夹…"
        : model
          ? `${model.live.length - 1} 个项目 · ${model.edges.length} 条关系`
          : "文件关系";
    document.title = "枝联 · " + status;
  }, [busy, error, model]);

  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    working(true);
    warn("");
    try {
      await fn();
      return true;
    } catch (e) {
      const message = String(e).split("Error: ").pop()!;
      warn(
        message.includes("ENOENT")
          ? "找不到目录。若根文件夹已改名或移动，请重新导入它以匹配原关系。"
          : message,
      );
    } finally {
      working(false);
      lock.current = false;
      if (pendingFolder.current) {
        pendingFolder.current = false;
        open(-1);
      } else if (again.current) {
        again.current = false;
        void refresh();
      }
    }
  }
  function refresh() {
    if (lock.current) {
      again.current = true;
      return;
    }
    return run(async () => {
      const res = await api.refresh();
      if (res) {
        set((old) => ({ ...old!, ...res }));
        setOffline(false);
      }
    });
  }
  function open(id?: RootKey) {
    if (id === -1 && lock.current) {
      pendingFolder.current = true;
      return;
    }
    hist(false);
    run(async () => {
      const d =
        id === -1
          ? await api.external()
          : id
            ? await api.recent(id)
            : await api.choose();
      if (!d) return;
      const r = d.nodes.find((n) => !n.rel && n.live)!.id;
      set(d);
      setScope(r);
      positions.current.clear();
      selections.current.clear();
      const start = d.location || r;
      select(start);
      nav(start);
      center(start);
      const dirs = d.nodes.filter((n) => n.dir && n.live);
      const rel = dirs.find((n) => n.id === start)!.rel;
      expand(
        new Set(
          dirs
            .filter(
              (n) => !n.rel || n.rel === rel || rel.startsWith(n.rel + "\\"),
            )
            .map((n) => n.id),
        ),
      );
      overview(false);
      restrict(0);
      showNotes(false);
      edit(false);
      confirm(null);
      view(false);
      search("");
      setOffline(false);
      roots(await api.roots());
    });
  }
  useEffect(() => {
    api
      .roots()
      .then(async (r) => {
        roots(r);
        if (await api.pendingFolder()) open(-1);
        else if (r.length && !lock.current) open(r[0].id);
      })
      .catch((e) => warn(String(e)));
    const c = api.folderRequested(() => open(-1)),
      a = api.dirty(refresh),
      b = api.lost(() => setOffline(true));
    return () => {
      a();
      b();
      c();
    };
  }, []);
  function locate(id: number, into = false, recenter = true) {
    const n = model!.byId.get(id)!;
    if (!n.live) {
      select(id);
      return;
    }
    const dest = into && n.dir ? n : model!.paths.get(n.parent)!;
    if (dest.id !== folder.id) {
      selections.current.set(folder.id, sel);
      // 离开目录时，最后一次滚动事件可能还没送达。
      const scroller = document.querySelector(".level-scroll");
      if (scroller) positions.current.set(folder.id, scroller.scrollTop);
    }
    const restored =
      into && dest.id !== folder.id
        ? selections.current.get(dest.id)
        : undefined;
    const chosen = restored && model!.byId.get(restored)?.live ? restored : id;
    select(chosen);
    if (recenter) center(chosen);
    search("");
    nav(dest.id);
    const chain = new Set(expanded);
    for (
      let p = dest;
      p;
      p = p.rel ? model!.paths.get(p.parent)! : undefined!
    ) {
      chain.add(p.id);
    }
    expand(chain);
  }
  useEffect(() => {
    document
      .querySelector(".tree .active")
      ?.scrollIntoView({ block: "nearest" });
    document.querySelector(".row.active")?.scrollIntoView({ block: "nearest" });
  }, [sel, graph, dir, model]);
  function show(n: Item, reveal = false) {
    api
      .show(n.id, reveal)
      .then((msg) => {
        if (msg) warn(msg);
      })
      .catch((e) => warn(String(e)));
  }
  function change(src: number, dst: number, name: string, remove = false) {
    run(async () => {
      const result = await api.change(model!.root, src, dst, name, remove);
      set((old) => ({ ...old!, ...result }));
      center(src === sel ? src : dst);
      restrict(0);
      showNotes(false);
      edit(false);
      confirm(null);
    });
  }
  function tree(n: Item, depth = 0): React.ReactNode {
    const open = expanded.has(n.id),
      sub = model!.children.get(n.rel)?.filter((c) => c.dir) || [];
    return (
      <React.Fragment key={n.id}>
        <button
          className={"branch " + (folder.id === n.id ? "active" : "")}
          style={{ paddingLeft: 10 + depth * 15 }}
          title={n.rel || n.name}
          onClick={() => locate(n.id, true)}
        >
          <span
            className="caret"
            onClick={(e) => {
              e.stopPropagation();
              const copy = new Set(expanded);
              if (open) copy.delete(n.id);
              else copy.add(n.id);
              expand(copy);
            }}
          >
            {sub.length > 0 && (
              <ChevronRight
                style={{ transform: open ? "rotate(90deg)" : "" }}
              />
            )}
          </span>
          {open ? <FolderOpen /> : <Folder />}
          <span>{n.name}</span>
        </button>
        {open && sub.map((c) => tree(c, depth + 1))}
      </React.Fragment>
    );
  }
  const [limit, more] = state(300);
  useEffect(() => {
    const list = model?.children.get(folder?.rel) || [];
    if (!query) more(Math.max(300, list.findIndex((n) => n.id === sel) + 1));
  }, [dir, query, sel, model]);
  const matches = (text: string) =>
    model!.live.filter((n) =>
      (n.rel || n.name).toLowerCase().includes(text.trim().toLowerCase()),
    );
  const rows = model
    ? query.trim()
      ? matches(query)
      : model.children.get(folder.rel) || []
    : [];
  const links = model?.links.get(current?.id) || [];
  const kinds = new Set(model?.edges.map((e) => e.kind));
  const selectedKind = kinds.has(kind) ? kind : 0;
  const visibleLinks =
    graph && selectedKind
      ? links.filter((e) => e.kind === selectedKind)
      : links;
  const notesHere = model?.notes.filter((t) => t.node === current?.id) || [];
  function saveNote(id: number, text: string | null) {
    return run(async () => {
      const result = await api.note(model!.root, current.id, id, text);
      set((old) => ({ ...old!, ...result }));
    });
  }
  const dest = model?.byId.get(target)?.live
    ? model.byId.get(target)
    : undefined;
  const chain = folder?.rel ? folder.rel.split("\\") : [];
  const failed =
    model?.edges.filter(
      (e) => !model.byId.get(e.src)?.live || !model.byId.get(e.dst)?.live,
    ) || [];
  return (
    <div className="shell" onClick={() => history && hist(false)}>
      <header>
        <div className="brand">
          <i>
            <Network />
          </i>
          枝联
        </div>
        <button
          className="primary"
          id="import"
          disabled={busy}
          onClick={() => open()}
        >
          <FolderPlus />
          导入文件夹
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            hist(!history);
            if (!history)
              api
                .roots()
                .then(roots)
                .catch((e) => warn(String(e)));
          }}
        >
          <History />
          最近打开
        </button>
        {history && (
          <div className="popup">
            {recent.length ? (
              recent.map((r) => (
                <button key={r.id} onClick={() => open(r.id)} title={r.path}>
                  {r.portable ? "便携资料库 · " : ""}
                  {r.path}
                </button>
              ))
            ) : (
              <p>暂无记录</p>
            )}
          </div>
        )}
        {model && (
          <>
            <div className="tabs">
              <button
                id="listTab"
                className={!graph ? "on" : ""}
                onClick={() => {
                  view(false);
                  locate(current.id);
                }}
              >
                <PanelLeft />
                文件夹
              </button>
              <button
                id="graphTab"
                className={graph ? "on" : ""}
                onClick={() => {
                  center(current.id);
                  view(true);
                }}
              >
                <Network />
                关系图
              </button>
            </div>
            <label className="search">
              <Search />
              <input
                placeholder="搜索整个目录"
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  view(false);
                }}
              />
              {query && <X onClick={() => search("")} />}
            </label>
            <button title="重新扫描" id="refresh" onClick={refresh}>
              <RefreshCw className={busy ? "spin" : ""} />
            </button>
          </>
        )}
      </header>
      {error && (
        <div className="alert">
          {error}
          <button onClick={() => warn("")}>
            <X />
          </button>
        </div>
      )}
      {!model ? (
        <main className="empty">
          <i>
            <FolderTree />
          </i>
          <h1>{busy ? "正在读取文件夹…" : "从一个文件夹开始"}</h1>
          <p>连接便携盘后点「最近打开」，或选择本地文件夹。</p>
          <button disabled={busy} className="primary" onClick={() => open()}>
            <FolderPlus />
            选择文件夹
          </button>
          {recent.slice(0, 4).map((r) => (
            <button key={r.id} onClick={() => open(r.id)}>
              {r.portable ? "便携资料库 · " : ""}
              {r.path}
            </button>
          ))}
        </main>
      ) : (
        <>
          <main className="workspace">
            <aside>
              <div className="heading">
                <FolderTree />
                目录树
              </div>
              <div className="tree">{tree(root)}</div>
              <div className="summary">
                <b>{model.live.length - 1} 个项目</b>
                <span>{model.edges.length} 条关系</span>
              </div>
            </aside>
            <section>
              <div className="crumb">
                <button
                  title="上一级"
                  disabled={!folder.rel}
                  onClick={() =>
                    locate(model.paths.get(folder.parent)!.id, true)
                  }
                >
                  <ArrowUp />
                </button>
                <button onClick={() => locate(root.id, true)}>
                  {root.name}
                </button>
                {chain.map((part, i) => (
                  <React.Fragment key={i}>
                    <ChevronRight />
                    <button
                      onClick={() =>
                        locate(
                          model.paths.get(chain.slice(0, i + 1).join("\\"))!.id,
                          true,
                        )
                      }
                    >
                      {part}
                    </button>
                  </React.Fragment>
                ))}
              </div>
              {graph ? (
                <>
                  <div className="graphhead">
                    <div className="switch">
                      <button
                        id="local"
                        className={!global ? "on" : ""}
                        onClick={() => {
                          overview(false);
                          center(current.id);
                        }}
                      >
                        当前层
                      </button>
                      <button
                        id="global"
                        className={global ? "on" : ""}
                        onClick={() => overview(true)}
                      >
                        全局
                      </button>
                    </div>
                    <strong
                      title={
                        global
                          ? model.byId.get(scope)?.rel || model.folder
                          : folder.rel || model.folder
                      }
                    >
                      {global
                        ? "范围：" + (model.byId.get(scope)?.name || root.name)
                        : folder.name}
                    </strong>
                    {global && (
                      <button
                        id="setScope"
                        title="先在左侧目录树选择文件夹，再点击这里"
                        onClick={() => setScope(folder.id)}
                      >
                        以当前文件夹为范围
                      </button>
                    )}
                    <select
                      aria-label="筛选关系类型"
                      id="relationType"
                      value={selectedKind}
                      onChange={(e) => restrict(Number(e.target.value))}
                    >
                      <option value={0}>全部类型</option>
                      {model.types
                        .filter((t) => kinds.has(t.id))
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <Graph
                    model={model}
                    positions={positions}
                    folder={folder.id}
                    scope={scope || root.id}
                    global={global}
                    kind={selectedKind}
                    selected={current.id}
                    pick={(id) => {
                      select(id);
                      center(id);
                    }}
                    enter={(id) => {
                      const n = model.byId.get(id);
                      if (!n?.live) return;
                      if (n.dir) {
                        overview(false);
                        locate(id, true);
                      } else show(n);
                    }}
                  />
                </>
              ) : (
                <>
                  <div className="headline">
                    <h2>{query ? "搜索结果" : folder.name}</h2>
                    <small>{rows.length} 个项目</small>
                  </div>
                  <div className="row labels">
                    <span>名称</span>
                    <span>{query ? "所在目录" : "类型"}</span>
                    <span>关系</span>
                  </div>
                  <div className="list">
                    {rows.slice(0, limit).map((n) => (
                      <button
                        key={n.id}
                        className={
                          "row " + (current.id === n.id ? "active" : "")
                        }
                        title={n.rel}
                        onClick={() => {
                          select(n.id);
                          center(n.id);
                        }}
                        onDoubleClick={() =>
                          n.dir ? locate(n.id, true) : show(n)
                        }
                      >
                        <span>
                          <Icon n={n} />
                          <b>{n.name}</b>
                          {model.noted.has(n.id) && (
                            <small title="含备注" className="noteMark">
                              备注
                            </small>
                          )}
                        </span>
                        <span>
                          {query
                            ? n.parent || root.name
                            : n.dir
                              ? "文件夹"
                              : n.name.includes(".")
                                ? n.name.split(".").pop()?.toUpperCase() +
                                  " 文件"
                                : "文件"}
                        </span>
                        <span>
                          {model.links.has(n.id) ? (
                            <em>
                              <Network />
                              {model.links.get(n.id)!.length}
                            </em>
                          ) : (
                            "—"
                          )}
                        </span>
                      </button>
                    ))}
                    {rows.length > limit && (
                      <button onClick={() => more(limit + 300)}>
                        加载更多
                      </button>
                    )}
                    {!rows.length && (
                      <p className="muted">
                        {query ? "没有匹配项" : "文件夹为空"}
                      </p>
                    )}
                  </div>
                </>
              )}
            </section>
            <article>
              <div className="heading">
                <button
                  id="relationsTab"
                  className={!notes ? "selected" : ""}
                  onClick={() => showNotes(false)}
                >
                  <Network />
                  关系 · {visibleLinks.length}
                </button>
                <button
                  id="notesTab"
                  className={notes ? "selected" : ""}
                  onClick={() => showNotes(true)}
                >
                  备注 · {notesHere.length}
                </button>
              </div>
              <div className="info">
                <Icon n={current} />
                <h3>{current.name}</h3>
                <p>{current.rel || model.folder}</p>
                {current.live ? (
                  <button
                    className="locate"
                    onClick={() => {
                      view(false);
                      locate(current.id);
                    }}
                  >
                    <LocateFixed />
                    在文件夹中显示
                  </button>
                ) : (
                  <p className="red">找不到原项目</p>
                )}
              </div>
              {notes ? (
                <Notes
                  key={current.id}
                  items={notesHere}
                  name={current.name}
                  busy={busy}
                  save={saveNote}
                />
              ) : (
                <>
                  <button
                    className="primary"
                    id="add"
                    disabled={!current.live || busy}
                    onClick={() => {
                      edit(true);
                      targetId(0);
                      flip(false);
                      type("");
                    }}
                  >
                    <Plus />
                    添加关系
                  </button>
                  <div className="relations">
                    {[true, false].map((out) => {
                      const group = visibleLinks.filter(
                        (e) => (e.src === current.id) === out,
                      );
                      return (
                        <div key={String(out)}>
                          <h4>
                            {out ? <ArrowRight /> : <ArrowLeft />}
                            {out ? "发出" : "收到"} · {group.length}
                          </h4>
                          {group.map((e) => {
                            const other = model.byId.get(out ? e.dst : e.src)!;
                            return (
                              <div key={JSON.stringify(e)} className="relation">
                                <button
                                  title={other.rel || other.name}
                                  onClick={() => locate(other.id)}
                                >
                                  <small>{model.type.get(e.kind)}</small>
                                  <span>
                                    <Icon n={other} />
                                    {!other.live ? "[失效] " : ""}
                                    {other.name}
                                  </span>
                                </button>
                                <button
                                  title="删除关系"
                                  onClick={() => confirm(e)}
                                >
                                  <Trash2 />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                    {!visibleLinks.length && (
                      <p className="muted">
                        {graph && selectedKind
                          ? "该类型下暂无关联"
                          : "还没有关联的项目"}
                      </p>
                    )}
                  </div>
                </>
              )}
              {failed.length > 0 && (
                <button
                  className="red"
                  onClick={() => {
                    view(true);
                    overview(false);
                    restrict(0);
                    locate(
                      [failed[0].src, failed[0].dst].find(
                        (i) => !model.byId.get(i)?.live,
                      )!,
                    );
                  }}
                >
                  {failed.length} 条关系待核对
                </button>
              )}
              <button
                className="show"
                onClick={() => show(current, true)}
                disabled={!current.live}
              >
                <ExternalLink />
                在资源管理器中定位
              </button>
            </article>
          </main>
          <footer>
            <span className={offline || model.watching === false ? "red" : ""}>
              {busy
                ? "正在更新…"
                : offline || model.watching === false
                  ? "监听中断，请手动刷新"
                  : model.portable
                    ? "●  便携盘自动保存"
                    : "●  本地自动保存"}
            </span>
            <span>
              {model.portable ? "便携资料库 · " : ""}
              {model.folder}
            </span>
            {!!model.skipped && <span>已跳过 {model.skipped} 项</span>}
          </footer>
        </>
      )}
      {model && dialog && (
        <div className="overlay">
          <form
            className="relationForm"
            onSubmit={(e) => {
              e.preventDefault();
              if (
                dest?.live &&
                current.live &&
                current.id === sel &&
                target !== sel &&
                label.trim() &&
                !busy
              )
                change(reverse ? target : sel, reverse ? sel : target, label);
            }}
          >
            <div className="title">
              <h2>添加有向关系</h2>
              <button type="button" onClick={() => edit(false)}>
                <X />
              </button>
            </div>
            <div className="direction">
              <span>{reverse ? dest?.name || "选择目标" : current.name}</span>
              <button
                type="button"
                title="交换方向"
                onClick={() => flip(!reverse)}
              >
                <ArrowRightLeft />
              </button>
              <span>{reverse ? current.name : dest?.name || "选择目标"}</span>
            </div>
            <label>
              关系类型
              <input
                autoFocus
                id="kind"
                placeholder="输入自定义名称，如 推导"
                maxLength={48}
                value={label}
                onChange={(e) => type(e.target.value)}
              />
            </label>
            <div className="chips">
              {[
                ...new Set([
                  ...model.types.map((t) => t.name),
                  "引用",
                  "推导",
                  "依赖",
                  "补充",
                ]),
              ].map((x) => (
                <button key={x} type="button" onClick={() => type(x)}>
                  {x}
                </button>
              ))}
            </div>
            <TargetPicker
              model={model}
              source={sel}
              start={folder.id}
              target={target}
              choose={targetId}
            />
            <div className="actions">
              <button type="button" onClick={() => edit(false)}>
                取消
              </button>
              <button
                className="primary"
                id="save"
                disabled={
                  !dest?.live ||
                  !current.live ||
                  current.id !== sel ||
                  target === sel ||
                  !label.trim() ||
                  busy
                }
              >
                保存关系
              </button>
            </div>
          </form>
        </div>
      )}
      {model && del && (
        <div className="overlay">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              change(del.src, del.dst, model.type.get(del.kind)!, true);
            }}
          >
            <h2>删除这条关系？</h2>
            <p>
              {model.byId.get(del.src)?.name} → {model.type.get(del.kind)} →{" "}
              {model.byId.get(del.dst)?.name}
            </p>
            <div className="actions">
              <button type="button" onClick={() => confirm(null)}>
                取消
              </button>
              <button className="primary">删除关系</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
