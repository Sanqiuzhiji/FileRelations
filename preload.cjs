const { contextBridge, ipcRenderer } = require("electron");
const api = {};
for (const name of [
  "choose",
  "refresh",
  "roots",
  "recent",
  "change",
  "show",
  "note",
  "external",
  "pendingFolder",
])
  api[name] = (...args) => ipcRenderer.invoke(name, ...args);
for (const event of ["dirty", "lost", "folderRequested"])
  api[event] = (fn) => {
    const handler = () => fn();
    ipcRenderer.on(event, handler);
    return () => ipcRenderer.removeListener(event, handler);
  };
contextBridge.exposeInMainWorld("files", api);
