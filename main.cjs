const {
  app,
  BrowserWindow,
  utilityProcess,
  ipcMain,
  dialog,
  shell,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs");
process.env.TEMP = process.env.TMP = path.join(__dirname, ".cache");
fs.mkdirSync(process.env.TEMP, { recursive: true });
const { paths, metadata, token, readLibrary } = require("./library.cjs");
const testing = process.argv.includes("--verify-app");
const candidate = process.argv
  .find((a) => a.startsWith("--test-location="))
  ?.slice(16);
const data =
  testing &&
  candidate &&
  path.dirname(candidate) === path.join(__dirname, "work") &&
  path.basename(candidate).startsWith("ui-")
    ? candidate
    : path.join(__dirname, testing ? "work/ui-test" : "data");
fs.mkdirSync(data, { recursive: true });
for (const key of ["userData", "sessionData", "crashDumps", "logs"])
  app.setPath(key, data);
app.setAppUserModelId("local.FileRelations");
app.commandLine.appendSwitch("disable-breakpad");
function requestedFolder(args) {
  const arg = args
    .find((a) => a.startsWith("--open-folder="))
    ?.slice("--open-folder=".length);
  // Explorer may quote the drive root separately from the trailing dot.
  const folder = arg?.replace(/^"([a-z]:\\+)"(?:\\\.)?$/i, "$1").replace(/^([a-z]:)"\\\.$/i,"$1\\");
  return folder && path.isAbsolute(folder) ? path.normalize(folder) : null;
}
let requested = requestedFolder(process.argv);
if (!app.requestSingleInstanceLock({ folder: requested })) app.quit();
else {
  let win,
    worker,
    watcher,
    timer,
    active,
    serial = 0;
  const pending = new Map();
  let quitting = false;
  let recovered = false;
  function revealWindow() {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    if (!win.isVisible()) win.show();
    win.focus();
  }
  function startupError(reason) {
    if (quitting || win?.isDestroyed()) return;
    console.error(reason);
    dialog.showErrorBox("枝联启动失败", "无法加载界面。请关闭后重新启动枝联。\n" + reason.message);
    app.quit();
  }
  function loadWindow() {
    win.loadFile("index.html").catch((err) => {
      if (err.code !== "ERR_ABORTED") startupError(err);
    });
  }
  function invoke(action, ...args) {
    return new Promise((resolve, reject) => {
      if (!worker) return reject(Error("索引服务已停止，请重新启动"));
      pending.set(++serial, { resolve, reject });
      worker.postMessage({ id: serial, action, args });
    });
  }
  function watch(folder) {
    watcher?.close();
    clearTimeout(timer);
    const notify = () => {
      clearTimeout(timer);
      timer = setTimeout(() => win?.webContents.send("dirty"), 450);
    };
    try {
      watcher = fs.watch(folder, { recursive: true }, (_, file) => {
        if (
          file &&
          [
            metadata.toLowerCase(),
            "system volume information",
            "$recycle.bin",
          ].includes(String(file).split(path.sep)[0].toLowerCase())
        )
          return;
        if (
          file &&
          !folder.toLowerCase().startsWith(__dirname.toLowerCase() + path.sep)
        ) {
          const resolved = path.resolve(folder, file).toLowerCase();
          if (
            resolved === __dirname.toLowerCase() ||
            resolved.startsWith(__dirname.toLowerCase() + path.sep)
          )
            return;
        }
        notify();
      });
      watcher.on("error", () => win?.webContents.send("lost"));
      return true;
    } catch {
      return false;
    }
  }
  async function open(folder, expected) {
    const dest = path.resolve(folder);
    const { root, home } = paths(dest);
    if (!testing && (fs.existsSync(home) || expected)) {
      if (
        dest.toLowerCase() === home.toLowerCase() ||
        dest.toLowerCase().startsWith(home.toLowerCase() + path.sep)
      )
        throw Error("请选择资料目录");
      folder = root;
    }
    if (
      (path
        .resolve(folder)
        .toLowerCase()
        .startsWith(__dirname.toLowerCase() + path.sep) &&
        !testing) ||
      path.resolve(folder).toLowerCase() === __dirname.toLowerCase()
    )
      throw Error("请选择工程目录以外的资料文件夹");
    if (
      fs.realpathSync
        .native(folder)
        .toLowerCase()
        .startsWith(__dirname.toLowerCase() + path.sep) &&
      !testing
    )
      throw Error("请选择工程目录以外的资料文件夹");
    const watching = watch(folder);
    try {
      const result = await invoke("scan", folder, expected);
      if (result.portable && dest !== result.folder) {
        const rel = path.relative(result.folder, dest).toLowerCase();
        result.location = result.nodes.find(
          (n) => n.live && n.dir && n.rel.toLowerCase() === rel,
        )?.id;
      }
      active = result;
      return { ...result, watching };
    } catch (e) {
      if (active) watch(active.folder);
      else watcher?.close();
      throw e;
    }
  }
  app.on("second-instance", (_, argv, cwd, payload) => {
    const dir = payload?.folder || requestedFolder(argv);

    if (dir && path.isAbsolute(dir)) {
      requested = dir;
      if (win && !win.isDestroyed() && !win.webContents.isLoadingMainFrame()) {
        win.webContents.send("folderRequested");
      }
    }
    revealWindow();
  });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => {
    quitting = true;
    watcher?.close();
    clearTimeout(timer);
    worker?.kill();
  });
  app.whenReady().then(() => {
    worker = utilityProcess.fork(path.join(__dirname, "worker.cjs"), [
      path.join(data, "catalog.sqlite"),
      testing && !process.argv.includes("--volume-ui") ? "isolated" : "normal",
    ]);
    worker.on("message", ({ id, result, error }) => {
      const p = pending.get(id);
      pending.delete(id);
      if (error) p?.reject(Error(error));
      else p?.resolve(result);
    });
    worker.on("exit", () => {
      worker = null;
      for (const p of pending.values()) p.reject(Error("后台服务已退出"));
      pending.clear();
    });
    ipcMain.handle("pendingFolder", () => Boolean(requested));
    ipcMain.handle("external", async () => {
      const folder = requested;
      requested = null;
      if (!folder) return null;
      const dest = path.resolve(folder);
      if (!fs.statSync(dest).isDirectory()) throw Error("请选择文件夹");
      const inside = (parent, child) => {
        const rel = path.relative(parent, child);
        return (
          !rel ||
          (rel !== ".." &&
            !rel.startsWith(".." + path.sep) &&
            !path.isAbsolute(rel))
        );
      };
      if (!testing && fs.existsSync(paths(dest).home)) return open(dest);
      const entries = await invoke("roots");
      const candidates = entries
        .filter((r) => inside(r.path, dest))
        .sort((a, b) => b.path.length - a.path.length);
      if (active && inside(active.folder, dest)) {
        const index = candidates.findIndex((r) => r.path === active.folder);
        if (index >= 0) candidates.splice(index, 1);
        candidates.unshift({ path: active.folder });
      }
      for (const r of candidates) {
        if (!fs.existsSync(r.path)) continue;
        const d = await open(r.path);
        const rel = path.relative(d.folder, dest).toLowerCase();
        const match = d.nodes.find(
          (n) => n.live && n.dir && n.rel.toLowerCase() === rel,
        );
        if (match) return { ...d, location: match.id };
      }
      return open(dest);
    });
    ipcMain.handle("note", async (_, root, ...args) => {
      if (root !== active?.root) throw Error("目录已切换");
      const patch = await invoke("note", root, ...args);
      active = { ...active, ...patch };
      return patch;
    });
    ipcMain.handle("roots", () => invoke("roots"));
    ipcMain.handle("choose", async () => {
      if (testing) return open(path.join(data, "示例"));
      const r = await dialog.showOpenDialog(win, {
        title: "导入文件夹",
        properties: ["openDirectory"],
      });
      return r.canceled ? null : open(r.filePaths[0]);
    });
    ipcMain.handle("recent", async (_, id) => {
      const r = (await invoke("roots")).find((r) => r.id === id);
      if (!r) throw Error("找不到该目录");
      return open(r.path, r.portable ? r.id : undefined);
    });
    ipcMain.handle("refresh", async () => {
      if (!active) return;
      const watching = watch(active.folder);
      const res = await invoke(
        "scan",
        active.folder,
        active.portable ? active.root : undefined,
      );
      active = res;
      return { ...res, watching };
    });
    ipcMain.handle("change", async (_, root, ...args) => {
      if (root !== active?.root) throw Error("目录已切换");
      const patch = await invoke("change", root, ...args);
      active = { ...active, ...patch };
      return patch;
    });
    ipcMain.handle("show", (_, id, reveal) => {
      const n = active.nodes.find((n) => n.id === id && n.live);
      if (!n) throw Error("节点不可用");
      if (
        active.portable &&
        token(readLibrary(active.folder)?.id) !== active.root
      )
        throw Error("请重新连接便携资料盘");
      const file = path.join(active.folder, n.rel);
      if (reveal || n.dir) shell.showItemInFolder(file);
      else return shell.openPath(file);
    });
    win = new BrowserWindow({
      width: 1370,
      height: 860,
      minWidth: 1080,
      minHeight: 680,
      show: true,
      backgroundColor: "#f8fafb",
      autoHideMenuBar: true,
      title: "枝联 · 文件关系",
      webPreferences: {
        backgroundThrottling: !testing,
        preload: path.join(__dirname, "preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.webContents.on("render-process-gone", (_, info) => {
      if (quitting || win.isDestroyed() || info.reason === "clean-exit") return;
      if (recovered) {
        startupError(new Error("界面进程再次退出：" + info.reason));
        return;
      }
      recovered = true;
      watcher?.close();
      clearTimeout(timer);
      setImmediate(() => {
        if (quitting || win.isDestroyed()) return;
        revealWindow();
        loadWindow();
      });
    });
    if (testing && process.argv.includes("--volume-ui"))
      require("./tests/volume-ui.cjs")(win, app, data);
    else if (testing) require("./tests/ui.cjs")(win, app, data);
    loadWindow();
  }).catch(startupError);
}
