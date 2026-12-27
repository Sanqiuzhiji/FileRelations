import cytoscape from "cytoscape";
import { useEffect, useRef, useLayoutEffect, useState } from "react";
import { Plus, Minus, Maximize } from "lucide-react";
import type { Model } from "./app";

export function Graph({
  model,
  folder,
  scope,
  global,
  kind,
  selected,
  pick,
  enter,
  positions,
}: {
  model: Model;
  folder: number;
  scope: number;
  global: boolean;
  kind: number;
  selected: number;
  pick: (id: number) => void;
  enter: (id: number) => void;
  positions: React.MutableRefObject<Map<number, number>>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const graph = useRef<cytoscape.Core | null>(null);
  const heights = useRef(new Map<string, number>());
  const collapsed = useRef(new Set<string>());
  const key = String(model.root) + ":" + folder;
  const [wheelSpeed, setWheelSpeed] = useState(() => {
    const saved = Number(localStorage.getItem("graph-wheel-speed"));
    return saved >= 0.1 && saved <= 1.2 ? saved : 0.65;
  });
  const speedRef = useRef(wheelSpeed);
  speedRef.current = wheelSpeed;
  const [height, setHeight] = useState(400);
  const [hidden, setHidden] = useState(false);
  useLayoutEffect(() => {
    setHeight(
      heights.current.get(key) ??
        Math.max(320, (scroller.current?.clientHeight || 560) - 180),
    );
    setHidden(collapsed.current.has(key));
  }, [key]);
  const callbacks = useRef({ pick, enter });
  callbacks.current = { pick, enter };
  const scopeNode = model.byId.get(scope) || model.paths.get("")!;
  const inside = (id: number) => {
    const n = model.byId.get(id);
    return (
      !!n &&
      (!scopeNode.rel ||
        n.rel === scopeNode.rel ||
        n.rel.startsWith(scopeNode.rel + "\\"))
    );
  };
  const localIds = new Set(
    (model.children.get(model.byId.get(folder)?.rel || "") || []).map(
      (n) => n.id,
    ),
  );
  const edges = model.edges.filter(
    (e) =>
      (!kind || e.kind === kind) &&
      (global
        ? inside(e.src) && inside(e.dst)
        : localIds.has(e.src) && localIds.has(e.dst)),
  );
  const ids = global
    ? [...new Set(edges.flatMap((e) => [e.src, e.dst]))]
    : [...localIds];
  const linked = new Set(edges.flatMap((e) => [e.src, e.dst]));
  const graphIds = global ? ids : ids.filter((id) => linked.has(id));
  const unlinked = global ? [] : ids.filter((id) => !linked.has(id));
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!global && scroller.current)
      scroller.current.scrollTop = positions.current.get(folder) || 0;
  }, [folder, global]);
  const signature = JSON.stringify([
    folder,
    scope,
    global,
    graphIds.map((id) => [
      id,
      model.byId.get(id)?.name,
      model.byId.get(id)?.live,
    ]),
    edges,
  ]);
  useEffect(() => {
    if (!host.current) return;
    const cy = cytoscape({
      container: host.current!,
      minZoom: 0.005,
      maxZoom: 3,
      wheelSensitivity: 0.65,
      elements: [
        ...graphIds.map((id, i) => {
          const n = model.byId.get(id)!;
          const angle = (2 * Math.PI * (i - 1)) / Math.max(1, ids.length - 1);
          const radius = Math.max(235, ids.length * 36);
          return {
            data: {
              id: String(id),
              label:
                (n.dir ? "▰  " : "") +
                n.name +
                (!global &&
                (model.links.get(id) || []).some(
                  (e) => !localIds.has(e.src) || !localIds.has(e.dst),
                )
                  ? "  · 跨层 " +
                    (model.links.get(id) || []).filter(
                      (e) => !localIds.has(e.src) || !localIds.has(e.dst),
                    ).length
                  : ""),
            },
            classes: n.live ? (n.dir ? "dir" : "file") : "missing",
            position: {
              x: i ? Math.cos(angle) * radius : 0,
              y: i ? Math.sin(angle) * radius * 0.72 : 0,
            },
          };
        }),
        ...edges.map((e, i) => ({
          data: {
            id: "l" + i,
            source: String(e.src),
            target: String(e.dst),
            label: model.type.get(e.kind)!,
          },
        })),
      ],
      layout:
        graphIds.length > 1
          ? {
              name: "breadthfirst",
              directed: true,
              circle: false,
              spacingFactor: 1.5,
              fit: false,
              padding: 30,
              transform: (_node, pos) => ({ x: pos.y, y: pos.x }),
            }
          : { name: "preset", fit: false },
      style: [
        { selector: ".dimmed", style: { opacity: 0.18 } },
        {
          selector: "node",
          style: {
            shape: "round-rectangle",
            width: 210,
            height: 70,
            "background-color": "#ffffff",
            "border-color": "#afbfcb",
            "border-width": 1.5,
            label: "data(label)",
            "text-valign": "center",
            "font-family": "Microsoft YaHei",
            "font-size": 15,
            "text-max-width": "185px",
            "text-wrap": "ellipsis",
            color: "#263e4c",
          },
        },
        {
          selector: ".dir",
          style: {
            "background-color": "#e4f6ef",
            "border-color": "#69b69f",
            color: "#086650",
          },
        },
        {
          selector: ".missing",
          style: { "background-color": "#ffefea", "border-color": "#d89384" },
        },
        {
          selector: "node:selected",
          style: {
            "background-color": "#116b5b",
            color: "white",
            "border-color": "#095948",
            "border-width": 2,
          },
        },
        {
          selector: "edge",
          style: {
            width: 2,
            "curve-style": "bezier",
            "control-point-step-size": 70,
            "target-arrow-shape": "triangle",
            "target-arrow-color": "#449881",
            "line-color": "#66a894",
            label: "data(label)",
            "text-background-color": "#f8faf9",
            "text-background-opacity": 1,
            "text-background-padding": "5px",
            "font-size": 14,
            color: "#126858",
            "font-family": "Microsoft YaHei",
          },
        },
      ],
    });
    graph.current = cy;
    cy.on("mouseover", "node", (e) => {
      if (host.current)
        host.current.title = model.byId.get(Number(e.target.id()))?.name || "";
    });
    cy.on("mouseout", "node", () => {
      if (host.current) host.current.title = "";
    });
    const container = host.current;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const delta =
        event.deltaY *
        (event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? container.clientHeight
            : 1);
      const rect = container.getBoundingClientRect();
      cy.zoom({
        level: Math.max(
          cy.minZoom(),
          Math.min(
            cy.maxZoom(),
            cy.zoom() * Math.exp(-delta * 0.002 * speedRef.current),
          ),
        ),
        renderedPosition: {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        },
      });
    };
    container.addEventListener("wheel", wheel, {
      capture: true,
      passive: false,
    });
    cy.on("tap", "node", (e) => callbacks.current.pick(Number(e.target.id())));
    cy.on("tap", (e) => {
      if (e.target === cy) {
        cy.elements().removeClass("dimmed");
        cy.nodes().unselect();
      }
    });
    cy.on("dbltap", "node", (e) =>
      callbacks.current.enter(Number(e.target.id())),
    );
    const observer = new ResizeObserver(() => cy.resize());
    observer.observe(host.current!);
    cy.zoom(1);
    if (graphIds.length) cy.center();
    return () => {
      observer.disconnect();
      container.removeEventListener("wheel", wheel, true);
      graph.current = null;
      cy.destroy();
    };
  }, [signature]);
  useEffect(() => {
    const cy = graph.current;
    if (!cy) return;
    cy.nodes().unselect();
    const selectedNode = cy.getElementById(String(selected));
    cy.elements().removeClass("dimmed");
    selectedNode.select();
    if (selectedNode.length)
      cy.elements()
        .difference(selectedNode.closedNeighborhood())
        .addClass("dimmed");
  }, [selected, signature]);
  function zoom(scale: number) {
    const cy = graph.current!;
    cy.zoom({
      level: cy.zoom() * scale,
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  }
  return (
    <div
      className={global ? "graph" : "level-scroll"}
      ref={global ? undefined : scroller}
      onScroll={(e) => {
        if (!global) positions.current.set(folder, e.currentTarget.scrollTop);
      }}
    >
      {!global && (
        <div className="level-counts counts">
          {ids.length} 个节点 · {edges.length} 条关系
        </div>
      )}
      {!global && edges.length > 0 && (
        <h4 className="level-heading">同层关系 · {edges.length} 条</h4>
      )}
      {(global || graphIds.length > 0) && (
        <div
          className={
            global
              ? "graph-surface global-surface"
              : "graph-surface level-surface"
          }
          style={global ? undefined : { height }}
        >
          <div id="network" ref={host} />
          {global && !edges.length && (
            <div className="graph-empty">
              {kind
                ? "没有符合筛选条件的关系"
                : global
                  ? "这个目录还没有关系"
                  : "此层没有关系，仍可双击文件夹进入"}
            </div>
          )}
          {global && (
            <div className="counts">
              {ids.length} 个节点 · {edges.length} 条关系
            </div>
          )}
          <div className="zoom">
            <label
              className="wheel-setting"
              title="设置鼠标滚轮和触控板缩放速度"
            >
              滚轮{" "}
              <select
                aria-label="滚轮缩放速度"
                value={wheelSpeed}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  setWheelSpeed(value);
                  localStorage.setItem("graph-wheel-speed", String(value));
                }}
              >
                <option value={0.2}>慢</option>
                <option value={0.4}>较慢</option>
                <option value={0.65}>适中</option>
                <option value={0.9}>较快</option>
                <option value={1.2}>快</option>
              </select>
            </label>
            <button title="放大" onClick={() => zoom(1.2)}>
              <Plus />
            </button>
            <button title="缩小" onClick={() => zoom(0.8)}>
              <Minus />
            </button>
            <button
              title="100%"
              onClick={() => {
                graph.current?.zoom(1);
                graph.current?.center();
              }}
            >
              100%
            </button>
            <button
              title="适应窗口"
              disabled={!ids.length}
              onClick={() => graph.current?.fit(undefined, 65)}
            >
              <Maximize />
            </button>
          </div>
          <small>单击选中 · 双击文件夹进入 · 滚轮缩放</small>
        </div>
      )}
      {!global && (
        <>
          {edges.length > 0 && (
            <div
              className="level-divider"
              role="separator"
              aria-label="拖动调整关系图高度"
              aria-orientation="horizontal"
              tabIndex={0}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                e.currentTarget.dataset.startY = String(e.clientY);
                e.currentTarget.dataset.startHeight = String(height);
              }}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const next = Math.max(
                  200,
                  Math.min(
                    1200,
                    Number(e.currentTarget.dataset.startHeight) +
                      e.clientY -
                      Number(e.currentTarget.dataset.startY),
                  ),
                );
                heights.current.set(key, next);
                setHeight(next);
              }}
              onDoubleClick={() => {
                const next = !hidden;
                setHidden(next);
                if (next) collapsed.current.add(key);
                else collapsed.current.delete(key);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const next = Math.max(
                    200,
                    Math.min(1200, height + (e.key === "ArrowDown" ? 30 : -30)),
                  );
                  heights.current.set(key, next);
                  setHeight(next);
                }
              }}
            >
              <span />
            </div>
          )}
          {!hidden && (
            <>
              <h4 className="level-heading">
                {edges.length ? "其他项目" : "当前文件夹"} · {unlinked.length}{" "}
                项
              </h4>
              <div className="level-grid">
                {unlinked.map((id) => {
                  const n = model.byId.get(id)!;
                  const cross = (model.links.get(id) || []).filter(
                    (e) => !localIds.has(e.src) || !localIds.has(e.dst),
                  ).length;
                  return (
                    <button
                      type="button"
                      key={id}
                      className={
                        "level-card " + (selected === id ? "selected" : "")
                      }
                      title={n.rel}
                      onClick={() => pick(id)}
                      onDoubleClick={() => enter(id)}
                    >
                      <span className="level-icon">{n.dir ? "📁" : "📄"}</span>
                      <span className="level-name">{n.name}</span>
                      {cross > 0 && (
                        <span className="cross-count">跨层 {cross}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
