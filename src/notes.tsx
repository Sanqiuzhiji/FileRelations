import { useState } from "react";
import { Plus, Pencil, Trash2, X } from "lucide-react";
export type Note = { id: number; node: number; body: string; updated: number };
export function Notes({
  items,
  name,
  busy,
  save,
}: {
  items: Note[];
  name: string;
  busy: boolean;
  save: (id: number, text: string | null) => Promise<boolean | undefined>;
}) {
  const [draft, set] = useState<{
    id: number;
    text: string;
    remove: boolean;
  } | null>(null);
  const [error, warn] = useState("");
  function edit(n?: Note, remove = false) {
    warn("");
    set({ id: n?.id || 0, text: n?.body || "", remove });
  }
  return (
    <>
      <button
        className="primary"
        id="newNote"
        onClick={() => edit()}
        disabled={busy}
      >
        <Plus />
        添加备注
      </button>
      <div className="relations notes">
        {items.map((n) => (
          <div key={n.id} className="note">
            <div>
              <time>
                {new Date(n.updated).toLocaleString("zh-CN", { hour12: false })}
              </time>
              <button title="编辑备注" onClick={() => edit(n)}>
                <Pencil />
              </button>
              <button title="删除备注" onClick={() => edit(n, true)}>
                <Trash2 />
              </button>
            </div>
            <p>{n.body}</p>
          </div>
        ))}
        {!items.length && <p className="muted">暂无备注</p>}
      </div>
      {draft && (
        <div className="overlay">
          <form
            className="noteForm"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await save(draft.id, draft.remove ? null : draft.text))
                set(null);
              else warn("保存失败，请稍后重试");
            }}
          >
            <div className="title">
              <h2>
                {draft.remove
                  ? "删除这条备注？"
                  : draft.id
                    ? "编辑备注"
                    : "添加备注"}
              </h2>
              <button type="button" disabled={busy} onClick={() => set(null)}>
                <X />
              </button>
            </div>
            <p>{name}</p>
            {draft.remove ? (
              <p className="preview">{draft.text}</p>
            ) : (
              <textarea
                autoFocus
                id="noteBody"
                placeholder="输入备注，支持多行"
                maxLength={12000}
                value={draft.text}
                onChange={(e) => set({ ...draft, text: e.target.value })}
              />
            )}
            {error && <p className="red">{error}</p>}
            <div className="actions">
              <button type="button" disabled={busy} onClick={() => set(null)}>
                取消
              </button>
              <button
                className="primary"
                id="saveNote"
                disabled={busy || !draft.text.trim()}
              >
                {draft.remove ? "删除备注" : "保存备注"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
