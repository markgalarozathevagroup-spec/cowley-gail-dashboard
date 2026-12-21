"use client";

import { useEffect, useMemo, useState } from "react";
import { ACTIVITY_KINDS, CALL_DIRECTION, CALL_STATUS, EDITABLE_KINDS, KIND_LABEL, KIND_PLURAL, MEETING_OUTCOME, TASK_PRIORITY, TASK_STATUS, labelOf, type ActivityInput, type ActivityItem, type ActivityKind, type ActivityList } from "@/lib/activityTypes";
import type { ObjType } from "@/lib/hubspotFields";
import { sendJson } from "@/lib/sendJson";

const ICON: Record<ActivityKind, string> = { note: "📝", email: "✉️", call: "📞", task: "✅", meeting: "📅" };
const PAGE = 25;
type Tab = "all" | ActivityKind;

const fmt = (iso: string) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const monthOf = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "long", year: "numeric" }) : "No date");
const pad = (n: number) => String(n).padStart(2, "0");
/** ISO timestamp -> value for <input type="datetime-local"> in the browser's own time zone. */
const toLocalInput = (iso: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (s: string) => (s ? new Date(s).toISOString() : "");
const sortItems = (xs: ActivityItem[]) => [...xs].sort((a, b) => (b.when || "").localeCompare(a.when || ""));

export default function HubspotActivities({ type, id }: { type: ObjType; id: string }) {
  const [data, setData] = useState<ActivityList | null>(null);
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [tries, setTries] = useState(0);
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [composing, setComposing] = useState<ActivityKind | null>(null);
  // Items added or changed here. HubSpot's search lags a few seconds, so these stay on screen until it catches up.
  const [local, setLocal] = useState<Record<string, { item: ActivityItem; at: number }>>({});

  useEffect(() => {
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, 25000);
    fetch(`/api/hubspot/activities?type=${type}&id=${id}&limit=${limit}`, { signal: ctrl.signal, cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => null);
        if (!r.ok || !j?.success) throw new Error(j?.error || "Unable to load activities.");
        setData(j.data as ActivityList);
        setError("");
        setLocal((prev) => Object.fromEntries(Object.entries(prev).filter(([, v]) => Date.now() - v.at < 120_000)));
      })
      .catch((e: Error) => { if (ctrl.signal.aborted && !timedOut) return; setError(e.name === "AbortError" ? "Loading took too long." : e.message); })
      .finally(() => clearTimeout(timer));
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [type, id, limit, tries]);

  const items = useMemo(() => {
    if (!data) return [];
    const server = data.items.map((i) => local[i.id]?.item ?? i);
    const have = new Set(data.items.map((i) => i.id));
    return sortItems([...server, ...Object.values(local).map((l) => l.item).filter((i) => !have.has(i.id))]);
  }, [data, local]);

  const remember = (item: ActivityItem) => setLocal((p) => ({ ...p, [item.id]: { item, at: Date.now() } }));
  const needle = q.trim().toLowerCase();
  const shown = items
    .filter((i) => tab === "all" || i.kind === tab)
    .filter((i) => !needle || [i.title, i.body, ...Object.values(i.fields)].some((x) => x.toLowerCase().includes(needle)));

  if (error && !data) return <div className="hs-card"><div className="hs-card-body"><div role="alert" className="save-msg err">{error}</div><button className="hs-edit-btn" onClick={() => setTries((n) => n + 1)}>Try again</button></div></div>;
  if (!data) return <div className="hs-card"><div className="hs-card-body"><div className="hs-value empty">Loading activities from HubSpot…</div></div></div>;

  const count = (k: ActivityKind) => (data.blocked.includes(k) ? null : Math.max(data.totals[k] ?? 0, items.filter((i) => i.kind === k).length));
  const allCount = ACTIVITY_KINDS.reduce((s, k) => s + (count(k) ?? 0), 0);
  const more = ACTIVITY_KINDS.some((k) => (data.totals[k] ?? 0) > data.items.filter((i) => i.kind === k).length) && data.limit < 100;

  return (
    <div className="act">
      <div className="hs-card">
        <div className="hs-card-head">
          <h3>Activities</h3>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {EDITABLE_KINDS.map((k) => <button key={k} className="hs-edit-btn" onClick={() => setComposing(composing === k ? null : k)} aria-expanded={composing === k}>+ {KIND_LABEL[k]}</button>)}
            <button className="sel-btn" style={{ height: 30 }} onClick={() => { setData(null); setTries((n) => n + 1); }} title="Reload from HubSpot">↻</button>
          </div>
        </div>
        <div className="hs-card-body">
          <div className="act-tabs" role="tablist" aria-label="Activity type">
            {(["all", ...ACTIVITY_KINDS] as Tab[]).map((t) => {
              const n = t === "all" ? allCount : count(t);
              return <button key={t} role="tab" aria-selected={tab === t} className={`act-tab${tab === t ? " on" : ""}`} onClick={() => setTab(t)}>{t === "all" ? "All activities" : KIND_PLURAL[t]}{n === null ? " 🔒" : ` (${n})`}</button>;
            })}
          </div>
          <input className="hs-input" style={{ marginTop: 10 }} type="search" placeholder="Search activities…" aria-label="Search activities" value={q} onChange={(e) => setQ(e.target.value)} />
          {data.blocked.length > 0 && (
            <div className="act-note" role="note">
              {data.blocked.map((k) => KIND_PLURAL[k]).join(", ")} can&apos;t be shown yet because the HubSpot connection is missing a permission. In HubSpot, open the private app this dashboard uses and add the <b>sales-email-read</b> scope (“Read sales emails”); the emails will then appear here by themselves.
            </div>
          )}
          {data.failed.length > 0 && <div className="act-note warn" role="alert">{data.failed.map((k) => KIND_PLURAL[k]).join(", ")} could not be loaded just now. <button className="hs-edit-btn" onClick={() => setTries((n) => n + 1)}>Try again</button></div>}
          {error && <div className="act-note warn" role="alert">{error}</div>}
        </div>
      </div>

      {composing && <Editor key={composing} mode="create" kind={composing} onCancel={() => setComposing(null)} onSave={async (input) => {
        const { item } = await sendJson<{ item: ActivityItem }>("/api/hubspot/activities", "POST", { type, id, kind: composing, input });
        remember(item);
        setComposing(null);
      }} />}

      {shown.length === 0 && <div className="hs-card"><div className="hs-card-body"><div className="hs-value empty">{items.length === 0 ? "No activities on this record yet." : "No activities match."}</div></div></div>}
      {shown.map((i, idx) => {
        const m = monthOf(i.when);
        const head = idx === 0 || monthOf(shown[idx - 1].when) !== m;
        return (
          <div key={i.id}>
            {head && <div className="act-month">{m}</div>}
            <Card item={i} onSaved={remember} />
          </div>
        );
      })}

      {more && <button className="sel-btn" style={{ width: "100%", marginTop: 8 }} onClick={() => setLimit((l) => Math.min(100, l + PAGE))}>Load more</button>}
      {data.limit >= 100 && ACTIVITY_KINDS.some((k) => (data.totals[k] ?? 0) > 100) && <p className="hint" style={{ marginTop: 8 }}>Showing the latest 100 of each type. <a className="hs-back" href={data.url} target="_blank" rel="noopener noreferrer">See everything in HubSpot ↗</a></p>}
    </div>
  );
}

function Card({ item, onSaved }: { item: ActivityItem; onSaved: (i: ActivityItem) => void }) {
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const f = item.fields;
  const editable = EDITABLE_KINDS.includes(item.kind);
  const long = item.body.length > 280 || item.body.split("\n").length > 4;
  const done = item.kind === "task" && f.status === "COMPLETED";

  async function save(input: ActivityInput, t = "Saved to HubSpot.") {
    const { item: next } = await sendJson<{ item: ActivityItem }>("/api/hubspot/activities", "PATCH", { kind: item.kind, id: item.id, input });
    onSaved(next);
    setMsg({ ok: true, t });
  }
  async function toggleDone() {
    setBusy(true);
    setMsg(null);
    try { await save({ fields: { status: done ? "NOT_STARTED" : "COMPLETED" } }, done ? "Task reopened in HubSpot." : "Task marked complete in HubSpot."); }
    catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    finally { setBusy(false); }
  }

  const title = item.kind === "note" ? "Note" : `${KIND_LABEL[item.kind]}${item.title ? `: ${item.title}` : ""}`;
  const sub: string[] = [];
  if (item.kind === "task") sub.push(labelOf(TASK_STATUS, f.status), ...(f.priority ? [`${labelOf(TASK_PRIORITY, f.priority)} priority`] : []), ...(item.when ? [`Due ${fmt(item.when)}`] : []));
  if (item.kind === "call") sub.push(...[labelOf(CALL_DIRECTION, f.direction), labelOf(CALL_STATUS, f.status)].filter(Boolean));
  if (item.kind === "meeting") sub.push(...[f.end ? `Until ${fmt(f.end)}` : "", f.location, f.outcome ? labelOf(MEETING_OUTCOME, f.outcome) : ""].filter(Boolean));
  if (item.kind === "email") sub.push(...[f.from && `From ${f.from}`, f.to && `To ${f.to}`, f.status && f.status.charAt(0) + f.status.slice(1).toLowerCase()].filter(Boolean) as string[]);

  if (editing) {
    return <Editor mode="edit" kind={item.kind} item={item} onCancel={() => setEditing(false)} onSave={async (input) => { await save(input); setEditing(false); }} />;
  }
  return (
    <article className={`hs-card act-item${done ? " done" : ""}`} aria-label={title}>
      <div className="act-head">
        <span className="act-ico" aria-hidden>{ICON[item.kind]}</span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="act-title">{title}</div>
          {sub.length > 0 && <div className="act-sub">{sub.join(" · ")}</div>}
        </div>
        <div className="act-when">{item.kind === "task" ? "" : fmt(item.when)}</div>
      </div>
      {item.body && <div className={`act-body${open || !long ? "" : " clamp"}`}>{item.body}</div>}
      {long && <button className="act-more" onClick={() => setOpen(!open)}>{open ? "Show less" : "Show more"}</button>}
      <div className="act-actions">
        {item.kind === "task" && <button className="hs-edit-btn" disabled={busy} onClick={() => void toggleDone()}>{done ? "Reopen" : "✓ Mark complete"}</button>}
        {editable && <button className="hs-edit-btn" disabled={busy} onClick={() => { setMsg(null); setEditing(true); }} aria-label={`Edit ${title}`}>✎ Edit</button>}
        {!editable && <span className="hint">Emails are read-only here.</span>}
        {msg && <span role={msg.ok ? "status" : "alert"} className={`save-msg ${msg.ok ? "ok" : "err"}`} style={{ margin: 0 }}>{msg.t}</span>}
      </div>
    </article>
  );
}

interface Form { title: string; body: string; when: string; end: string; status: string; priority: string; direction: string; outcome: string; location: string }

function Editor({ mode, kind, item, onSave, onCancel }: { mode: "create" | "edit"; kind: ActivityKind; item?: ActivityItem; onSave: (i: ActivityInput) => Promise<void>; onCancel: () => void }) {
  const [f, setF] = useState<Form>(() => ({
    title: item?.title ?? "",
    body: item?.body ?? "",
    when: toLocalInput(item?.when || new Date(Date.now() + (kind === "task" ? 86_400_000 : kind === "meeting" ? 3_600_000 : 0)).toISOString()),
    end: toLocalInput(item?.fields.end || (kind === "meeting" ? new Date(Date.now() + 7_200_000).toISOString() : "")),
    status: item?.fields.status || (kind === "task" ? "NOT_STARTED" : "COMPLETED"),
    priority: item?.fields.priority ?? "",
    direction: item?.fields.direction || "OUTBOUND",
    outcome: item?.fields.outcome || "SCHEDULED",
    location: item?.fields.location ?? "",
  }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k: keyof Form, v: string) => setF((x) => ({ ...x, [k]: v }));

  async function submit() {
    setBusy(true);
    setErr("");
    const input: ActivityInput = { body: f.body, when: fromLocalInput(f.when) };
    if (kind !== "note") input.title = f.title;
    if (kind === "task") input.fields = { status: f.status, priority: f.priority };
    if (kind === "call") input.fields = { direction: f.direction, status: f.status };
    if (kind === "meeting") input.fields = { end: fromLocalInput(f.end), outcome: f.outcome, location: f.location };
    try { await onSave(input); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  const whenLabel = kind === "task" ? "Due date" : kind === "meeting" ? "Starts" : "Date and time";
  const verb = mode === "create" ? `Add ${KIND_LABEL[kind].toLowerCase()} to HubSpot` : "Save to HubSpot";
  return (
    <section className="hs-card editing act-edit" aria-label={`${mode === "create" ? "New" : "Edit"} ${KIND_LABEL[kind]}`}>
      <div className="hs-card-head"><h3>{mode === "create" ? `New ${KIND_LABEL[kind].toLowerCase()}` : `Edit ${KIND_LABEL[kind].toLowerCase()}`}</h3></div>
      <div className="hs-edit-banner">This is saved straight to HubSpot, so everyone sees it there too.</div>
      <div className="hs-card-body">
        <div className="act-form">
          {kind !== "note" && <label className="act-f wide"><span className="hs-label">{kind === "task" ? "Task title" : kind === "call" ? "Call title" : "Meeting title"}</span><input className="hs-input" maxLength={200} value={f.title} onChange={(e) => set("title", e.target.value)} autoFocus /></label>}
          <label className="act-f wide"><span className="hs-label">{kind === "note" ? "Note" : "Details"}</span><textarea className="hs-input" rows={kind === "note" ? 5 : 3} maxLength={10000} value={f.body} onChange={(e) => set("body", e.target.value)} autoFocus={kind === "note"} /></label>
          <label className="act-f"><span className="hs-label">{whenLabel}</span><input className="hs-input" type="datetime-local" value={f.when} onChange={(e) => set("when", e.target.value)} /></label>
          {kind === "meeting" && <label className="act-f"><span className="hs-label">Ends</span><input className="hs-input" type="datetime-local" value={f.end} onChange={(e) => set("end", e.target.value)} /></label>}
          {kind === "meeting" && <label className="act-f"><span className="hs-label">Location</span><input className="hs-input" maxLength={200} value={f.location} onChange={(e) => set("location", e.target.value)} /></label>}
          {kind === "meeting" && mode === "edit" && <label className="act-f"><span className="hs-label">Outcome</span><select className="hs-input" value={f.outcome} onChange={(e) => set("outcome", e.target.value)}>{MEETING_OUTCOME.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
          {kind === "task" && <label className="act-f"><span className="hs-label">Priority</span><select className="hs-input" value={f.priority} onChange={(e) => set("priority", e.target.value)}>{TASK_PRIORITY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
          {kind === "task" && mode === "edit" && <label className="act-f"><span className="hs-label">Status</span><select className="hs-input" value={f.status} onChange={(e) => set("status", e.target.value)}>{TASK_STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
          {kind === "call" && <label className="act-f"><span className="hs-label">Direction</span><select className="hs-input" value={f.direction} onChange={(e) => set("direction", e.target.value)}>{CALL_DIRECTION.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
          {kind === "call" && <label className="act-f"><span className="hs-label">Outcome</span><select className="hs-input" value={f.status} onChange={(e) => set("status", e.target.value)}>{CALL_STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
        </div>
        {kind === "note" && mode === "edit" && <p className="hint" style={{ margin: "8px 0 0" }}>Saving turns the note into plain text, so any bold, links or images in the original are dropped. Use “Open in HubSpot” to keep rich formatting.</p>}
        {err && <div role="alert" className="save-msg err" style={{ marginTop: 8 }}>{err}</div>}
        <div className="hs-actions">
          <button className="hs-save" disabled={busy} onClick={() => void submit()}>{busy ? "Saving…" : verb}</button>
          <button className="sel-btn" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </section>
  );
}
