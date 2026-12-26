import cytoscape from "cytoscape";
import { useEffect, useRef } from "react";
import { Plus, Minus, Maximize } from "lucide-react";
import type { Model } from "./app";

export function Graph({
  model,
  focus,
  global,
  kind,
  selected,
  pick,
  enter,
}: {
  model: Model;
  focus: number;
  global: boolean;
  kind: number;
  selected: number;
  pick: (id: number) => void;
  enter: (id: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const graph = useRef<cytoscape.Core | null>(null);
  const callbacks = useRef({ pick, enter });
  callbacks.current = { pick, enter };
  const anchor = global ? 0 : focus;
  const edges = model.edges.filter(
    (e) =>
      (!kind || e.kind === kind) &&
      (!anchor || e.src === anchor || e.dst === anchor),
  );
  const ids = [
    ...new Set([
      ...(anchor ? [anchor] : []),
      ...edges.flatMap((e) => [e.src, e.dst]),
    ]),
  ];
  const signature = JSON.stringify([
    anchor,
    ids.map((id) => [id, model.byId.get(id)?.name, model.byId.get(id)?.live]),
    edges,
  ]);
  useEffect(() => {
    const cy = cytoscape({
      container: host.current!,
      minZoom: 0.005,
      maxZoom: 3,
      wheelSensitivity: 0.25,
      elements: [
        ...ids.map((id, i) => {
          const n = model.byId.get(id)!;
          const angle = (2 * Math.PI * (i - 1)) / Math.max(1, ids.length - 1);
          const radius = Math.max(235, ids.length * 36);
          return {
            data: { id: String(id), label: (n.dir ? "▰  " : "") + n.name },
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
        global && ids.length
          ? {
              name: "cose",
              animate: false,
              randomize: true,
              componentSpacing: 140,
              idealEdgeLength: () => 180,
              nodeRepulsion: () => 180000,
              gravity: 0.15,
              numIter: 450,
              padding: 60,
            }
          : { name: "preset", padding: 60 },
      style: [
        {
          selector: "node",
          style: {
            shape: "round-rectangle",
            width: 164,
            height: 56,
            "background-color": "#ffffff",
            "border-color": "#afbfcb",
            "border-width": 1.5,
            label: "data(label)",
            "text-valign": "center",
            "font-family": "Microsoft YaHei",
            "font-size": 13,
            "text-max-width": "145px",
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
            "font-size": 12,
            color: "#126858",
            "font-family": "Microsoft YaHei",
          },
        },
      ],
    });
    graph.current = cy;
    cy.on("tap", "node", (e) => callbacks.current.pick(Number(e.target.id())));
    cy.on("dbltap", "node", (e) =>
      callbacks.current.enter(Number(e.target.id())),
    );
    const observer = new ResizeObserver(() => cy.resize());
    observer.observe(host.current!);
    if (ids.length) cy.fit(undefined, 65);
    if (cy.zoom() > 1.2) cy.zoom(1.2).center();
    return () => {
      observer.disconnect();
      cy.destroy();
    };
  }, [signature]);
  useEffect(() => {
    const cy = graph.current!;
    cy.nodes().unselect();
    cy.getElementById(String(selected)).select();
  }, [selected, signature]);
  function zoom(scale: number) {
    const cy = graph.current!;
    cy.zoom({
      level: cy.zoom() * scale,
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  }
  return (
    <div className="graph">
      <div id="network" ref={host} />
      {!edges.length && (
        <div className="graph-empty">
          {kind
            ? "没有符合筛选条件的关系"
            : global
              ? "这个目录还没有关系"
              : "此节点暂无直接关系"}
        </div>
      )}
      <div className="counts">
        {ids.length} 个节点 · {edges.length} 条关系
      </div>
      <div className="zoom">
        <button title="放大" onClick={() => zoom(1.2)}>
          <Plus />
        </button>
        <button title="缩小" onClick={() => zoom(0.8)}>
          <Minus />
        </button>
        <button
          title="适应窗口"
          disabled={!ids.length}
          onClick={() => graph.current?.fit(undefined, 65)}
        >
          <Maximize />
        </button>
      </div>
      <small>单击定位 · 双击查看局部关系 · 滚轮缩放</small>
    </div>
  );
}
