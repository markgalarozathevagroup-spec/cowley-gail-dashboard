"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import type { Sop, SopComment } from "@/lib/sopTypes";
import { LEAD_STATUSES } from "@/lib/leadTypes";
import { fmtDate } from "@/lib/formatters";
import { sendJson } from "@/lib/sendJson";
import { useApi } from "@/lib/useApi";
import ErrorState from "./ErrorState";
import LoadingState from "./LoadingState";
import { SopBlocks, splitSections } from "./SopText";

// The open SOP is kept in the address (#SOP-01), so Back works and the link can be shared.
const subscribe = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const readHash = () => window.location.hash.slice(1);

export default function Sops() {
  const { state, retry } = useApi<{ items: Sop[] }>("/api/sops", "SOPs");
  if (state.status === "loading") return <LoadingState label="Loading SOPs…" />;
  if (state.status === "error") return <ErrorState message={`Unable to load SOPs. ${state.error}`} onRetry={retry} />;
  return <Body initial={state.data.items} />;
}

const meta = (s: Sop) => {
  const n = splitSections(s.content).sections.length;
  return [n ? `${n} section${n === 1 ? "" : "s"}` : "No text yet", s.dated && `SOP dated ${fmtDate(s.dated)}`].filter(Boolean).join(" · ");
};

function Body({ initial }: { initial: Sop[] }) {
  const [items, setItems] = useState(initial);
  const [adding, setAdding] = useState(false);
  const hash = useSyncExternalStore(subscribe, readHash, () => "");
  const open = items.find((s) => s.id === hash);
  if (open) return <Reader key={open.id} sop={open} onChange={(n) => setItems((xs) => xs.map((x) => (x.row === n.row ? n : x)))} />;

  return (
    <>
      <div className="sec-h" style={{ marginTop: 0 }}>
        <span className="hint">{items.length} SOP{items.length === 1 ? "" : "s"}. Click one to read it.</span>
        <span className="spacer" />
        <button className="add-btn" onClick={() => setAdding(!adding)}>{adding ? "Close" : "＋ Add SOP"}</button>
      </div>
      {adding && <AddForm onAdded={(s) => { setItems((xs) => [...xs, s]); setAdding(false); window.location.hash = s.id; }} />}
      <div className="sop-list">
        {items.length === 0 && <div className="panel empty">No SOPs yet.</div>}
        {items.map((s) => (
          <a key={s.id || s.row} className="panel sop-card" href={`#${s.id}`}>
            {s.category && <span className="sop-kicker">{s.category}</span>}
            <span className="sop-name">{s.title}</span>
            {s.purpose && <span className="sop-purpose">{s.purpose}</span>}
            <span className="hint">{meta(s)} · {s.status}</span>
          </a>
        ))}
      </div>
    </>
  );
}

function AddForm({ onAdded }: { onAdded: (s: Sop) => void }) {
  const [f, setF] = useState({ title: "", category: "", purpose: "", link: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      onAdded((await sendJson<{ item: Sop }>("/api/sops", "POST", f)).item);
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="form-box" style={{ margin: "0 0 12px" }}>
      <label>Title<input required className="doc-input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <label>Category<input className="doc-input" placeholder="Website · Care & Protection" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /></label>
      <label>Purpose<textarea rows={2} className="doc-input" value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} /></label>
      <label>Source document link<input type="url" placeholder="https://" className="doc-input" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} /></label>
      {err && <p role="alert" style={{ color: "var(--bad)", fontWeight: 700, margin: 0 }}>{err}</p>}
      <div><button className="btn" disabled={busy}>{busy ? "Adding…" : "Add SOP"}</button></div>
    </form>
  );
}

function Reader({ sop, onChange }: { sop: Sop; onChange: (s: Sop) => void }) {
  const [editing, setEditing] = useState(!sop.content);
  const [err, setErr] = useState("");
  const [target, setTarget] = useState<{ section: string; quote: string } | null>(null);
  const article = useRef<HTMLElement>(null);
  const { intro, sections } = splitSections(sop.content);

  async function save(fields: Partial<Sop>) {
    setErr("");
    try {
      onChange((await sendJson<{ item: Sop }>("/api/sops", "PATCH", { row: sop.row, id: sop.id, fields })).item);
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    }
  }

  /** Selecting text in the SOP starts a comment about it. */
  function pickSelection() {
    const sel = window.getSelection();
    const quote = sel?.toString().trim().slice(0, 500);
    const node = sel?.anchorNode?.parentElement;
    if (!quote || !node || !article.current?.contains(node)) return;
    setTarget({ section: node.closest<HTMLElement>("[data-section]")?.dataset.section ?? "", quote });
  }

  return (
    <>
      <button className="mini-btn" style={{ marginTop: 0, marginBottom: 12 }} onClick={() => { window.location.hash = ""; }}>← All SOPs</button>
      <div className="sop-layout">
        <article className="panel sop-doc" ref={article} onMouseUp={pickSelection}>
          <h2>{sop.title}</h2>
          <div className="sop-meta">
            <span className="hint">{[sop.category, sop.dated && `SOP dated ${fmtDate(sop.dated)}`].filter(Boolean).join(" · ")}</span>
            <select className="status-sel" aria-label="Status" value={sop.status} onChange={(e) => void save({ status: e.target.value })}>{LEAD_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
            {sop.link && /^https?:\/\//i.test(sop.link) && <a className="hint" href={sop.link} target="_blank" rel="noopener noreferrer">Source document ↗</a>}
            <button className="mini-btn" style={{ marginTop: 0 }} onClick={() => setEditing(!editing)}>{editing ? "Cancel" : "Edit"}</button>
          </div>
          {err && <p role="alert" style={{ color: "var(--bad)", fontWeight: 700 }}>{err}</p>}
          {editing ? (
            <Editor sop={sop} onSave={async (f) => { if (await save(f)) setEditing(false); }} />
          ) : (
            <>
              {sections.length > 1 && (
                <nav className="sop-chips" aria-label="Sections">
                  {sections.map((s, i) => <button key={i} type="button" onClick={() => document.getElementById(`sop-s${i}`)?.scrollIntoView({ behavior: "smooth" })}>{s.title}</button>)}
                </nav>
              )}
              <SopBlocks lines={intro} />
              {sections.map((s, i) => (
                <section key={i} id={`sop-s${i}`} data-section={s.title}>
                  <h3>{s.title} <button type="button" className="sop-say" aria-label={`Comment on ${s.title}`} title="Comment on this section" onClick={() => setTarget({ section: s.title, quote: "" })}>💬</button></h3>
                  <SopBlocks lines={s.body} />
                </section>
              ))}
            </>
          )}
        </article>
        <Comments sopId={sop.id} target={target} onDone={() => setTarget(null)} />
      </div>
    </>
  );
}

function Editor({ sop, onSave }: { sop: Sop; onSave: (f: Partial<Sop>) => void }) {
  const [f, setF] = useState({ title: sop.title, category: sop.category, purpose: sop.purpose, dated: sop.dated, link: sop.link, content: sop.content });
  const field = (k: keyof typeof f) => ({ className: "doc-input", value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value }) });
  return (
    <form className="sop-edit" onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
      <label>Title<input required {...field("title")} /></label>
      <label>Category<input {...field("category")} /></label>
      <label>Purpose<textarea rows={2} {...field("purpose")} /></label>
      <label>Dated<input type="date" {...field("dated")} /></label>
      <label>Source document link<input type="url" {...field("link")} /></label>
      <label>SOP text<textarea rows={18} maxLength={45000} {...field("content")} /></label>
      <span className="hint"># starts a section, ## a smaller heading, - a bullet, 1. a numbered step, | a | table |, **bold**.</span>
      <div><button className="btn">Save</button></div>
    </form>
  );
}

const readName = () => { try { return localStorage.getItem("gd-name") ?? ""; } catch { return ""; } };

function Comments({ sopId, target, onDone }: { sopId: string; target: { section: string; quote: string } | null; onDone: () => void }) {
  const { state, retry } = useApi<{ items: SopComment[] }>("/api/sops/comments", "comments");
  return (
    <aside className="panel sop-comments" aria-label="Comments">
      {state.status === "loading" && <span className="hint">Loading comments…</span>}
      {state.status === "error" && <ErrorState message={state.error} onRetry={retry} />}
      {state.status === "ready" && <CommentList initial={state.data.items.filter((c) => c.sopId === sopId)} sopId={sopId} target={target} onDone={onDone} />}
    </aside>
  );
}

function CommentList({ initial, sopId, target, onDone }: { initial: SopComment[]; sopId: string; target: { section: string; quote: string } | null; onDone: () => void }) {
  const [items, setItems] = useState(initial);
  const [resolved, setResolved] = useState(false);
  const [text, setText] = useState("");
  const [author, setAuthor] = useState(readName);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const visible = items.filter((c) => (c.status === "Resolved") === resolved);

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setErr("");
    try { await job(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  const add = () => run(async () => {
    const { item } = await sendJson<{ item: SopComment }>("/api/sops/comments", "POST", { sopId, text, author, ...target });
    try { localStorage.setItem("gd-name", author.trim()); } catch {}
    setItems((xs) => [...xs, item]);
    setText("");
    setResolved(false);
    onDone();
  });
  const mark = (c: SopComment, status: string) => run(async () => {
    await sendJson("/api/sops/comments", "PATCH", { row: c.row, id: c.id, status });
    setItems((xs) => xs.map((x) => (x.row === c.row ? { ...x, status } : x)));
  });

  return (
    <>
      <div className="sop-comments-head">
        <b>Comments</b>
        <span className="hint">{items.filter((c) => c.status !== "Resolved").length} open</span>
        <label className="hint"><input type="checkbox" checked={resolved} onChange={(e) => setResolved(e.target.checked)} /> Resolved</label>
      </div>
      <p className="hint">Select any text in the SOP, or use 💬 next to a section title, to leave feedback.</p>
      {target && (
        <form className="sop-edit" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          {target.section && <b style={{ fontSize: 12 }}>{target.section}</b>}
          {target.quote && <blockquote>{target.quote}</blockquote>}
          <textarea autoFocus required rows={3} maxLength={2000} className="doc-input" aria-label="Comment" placeholder="Your feedback…" value={text} onChange={(e) => setText(e.target.value)} />
          <input required maxLength={60} className="doc-input" aria-label="Your name" placeholder="Your name" value={author} onChange={(e) => setAuthor(e.target.value)} />
          <div style={{ display: "flex", gap: 8 }}><button className="btn" disabled={busy}>Comment</button><button type="button" className="mini-btn" style={{ marginTop: 0 }} onClick={onDone}>Cancel</button></div>
        </form>
      )}
      {err && <p role="alert" style={{ color: "var(--bad)", fontWeight: 700, fontSize: 12 }}>{err}</p>}
      {visible.length === 0 && <p className="empty">{resolved ? "No resolved comments." : "No comments yet."}</p>}
      {visible.map((c) => (
        <div key={c.id} className="sop-comment">
          <div><b>{c.author}</b> <span className="hint">{fmtDate(c.created.slice(0, 10))}</span></div>
          {c.section && <div className="hint">{c.section}</div>}
          {c.quote && <blockquote>{c.quote}</blockquote>}
          <div>{c.text}</div>
          <button className="mini-btn" disabled={busy} onClick={() => void mark(c, c.status === "Resolved" ? "Open" : "Resolved")}>{c.status === "Resolved" ? "Reopen" : "Resolve"}</button>
        </div>
      ))}
    </>
  );
}
