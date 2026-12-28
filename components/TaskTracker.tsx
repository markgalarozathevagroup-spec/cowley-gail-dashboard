"use client";

import { useMemo, useState } from "react";
import { TASK_PRIORITIES, TASK_STATUSES, isOpenStatus, type Task, type TaskFields, type TaskPriority, type TaskStatus } from "@/lib/taskTypes";
import { fmtDate, fmtInt } from "@/lib/formatters";
import { sendJson } from "@/lib/sendJson";
import { useApi } from "@/lib/useApi";
import ErrorState from "./ErrorState";
import LoadingState from "./LoadingState";

type Filter = "Open" | TaskStatus | "All";
const FILTERS: Filter[] = ["Open", "To Do", "In Progress", "Completed", "Closed", "All"];
const PRIORITY_RANK: Record<TaskPriority, number> = { High: 0, Normal: 1, Low: 2 };
const DEFAULT_OWNERS = ["Denver"];

type Sort = "priority" | "added-desc" | "added-asc" | "due-asc" | "due-desc";
const SORTS: { value: Sort; label: string }[] = [
  { value: "priority", label: "Sort: Priority, then due date" },
  { value: "added-desc", label: "Date added: newest first" },
  { value: "added-asc", label: "Date added: oldest first" },
  { value: "due-asc", label: "Due date: earliest first" },
  { value: "due-desc", label: "Due date: latest first" },
];

export default function TaskTracker() {
  const { state, retry } = useApi<{ items: Task[]; today: string }>("/api/tasks", "Tasks");
  return (
    <section aria-label="Denver's Tasks">
      {state.status === "loading" && <LoadingState label="Loading tasks…" cards={4} />}
      {state.status === "error" && <ErrorState message={`Unable to load tasks. ${state.error}`} onRetry={retry} />}
      {state.status === "ready" && <Body initial={state.data.items} today={state.data.today} onRefresh={retry} />}
    </section>
  );
}

function sortTasks(a: Task, b: Task) {
  const ao = isOpenStatus(a.status), bo = isOpenStatus(b.status);
  if (ao !== bo) return ao ? -1 : 1;
  if (!ao) return (b.completedOn || "").localeCompare(a.completedOn || "") || b.row - a.row;
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || (a.due || "9999").localeCompare(b.due || "9999") || a.row - b.row;
}

/** Sort by one date in either direction. Tasks without that date always go last. */
function sortByDate(sort: Sort) {
  if (sort === "priority") return sortTasks;
  const [key, dir] = sort.split("-") as ["added" | "due", "asc" | "desc"];
  const sign = dir === "asc" ? 1 : -1;
  return (a: Task, b: Task) => {
    if (!a[key] || !b[key]) return a[key] ? -1 : b[key] ? 1 : a.row - b.row;
    return sign * (a[key].localeCompare(b[key]) || a.row - b.row);
  };
}

function Body({ initial, today, onRefresh }: { initial: Task[]; today: string; onRefresh: () => void }) {
  const [items, setItems] = useState(initial);
  const [filter, setFilter] = useState<Filter>("Open");
  const [owner, setOwner] = useState("All");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("priority");
  const [adding, setAdding] = useState(initial.length === 0);

  const owners = useMemo(() => [...new Set([...DEFAULT_OWNERS, ...items.map((i) => i.owner).filter(Boolean)])].sort(), [items]);
  const open = items.filter((i) => isOpenStatus(i.status));
  const overdue = open.filter((i) => i.due && i.due < today);
  const dueSoon = open.filter((i) => i.due && i.due >= today && i.due <= addDays(today, 3));
  const count = (f: Filter) => (f === "All" ? items.length : f === "Open" ? open.length : items.filter((i) => i.status === f).length);
  const needle = q.trim().toLowerCase();
  const visible = items
    .filter((i) => (filter === "All" ? true : filter === "Open" ? isOpenStatus(i.status) : i.status === filter))
    .filter((i) => owner === "All" || (owner === "Unassigned" ? !i.owner : i.owner === owner))
    .filter((i) => !needle || [i.task, i.details, i.owner, i.notes, i.id].some((x) => x.toLowerCase().includes(needle)))
    .sort(sortByDate(sort));
  const replace = (t: Task) => setItems((xs) => xs.map((x) => (x.row === t.row ? t : x)));

  return (
    <>
      <div className="sec-h" style={{ marginTop: 0 }}>
        <h2 style={{ fontSize: 16 }}>Denver&apos;s Tasks</h2>
        <span className="hint">Changes save to the Google Sheet as you go.</span>
      </div>

      <div className="doc-cards" style={{ marginBottom: 12 }}>
        <div className="doc-card needs"><div className="v">{fmtInt(open.length)}</div><div className="l">Open tasks</div></div>
        <div className="doc-card review"><div className="v">{fmtInt(items.filter((i) => i.status === "In Progress").length)}</div><div className="l">In progress</div></div>
        <div className={`doc-card ${overdue.length ? "notapproved" : "none"}`}><div className="v">{fmtInt(overdue.length)}</div><div className="l">Overdue{dueSoon.length ? ` · ${dueSoon.length} due in 3 days` : ""}</div></div>
        <div className="doc-card done"><div className="v">{fmtInt(items.filter((i) => i.status === "Completed").length)}</div><div className="l">Completed</div></div>
      </div>

      <div className="pf-controls" style={{ marginBottom: 10 }}>
        <div className="seg" role="group" aria-label="Show tasks">
          {FILTERS.map((f) => <button key={f} className={`seg-b${filter === f ? " on" : ""}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f} ({count(f)})</button>)}
        </div>
        <select className="pill-sel" style={{ marginLeft: 0 }} aria-label="Owner" value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="All">All owners</option>
          {owners.map((o) => <option key={o}>{o}</option>)}
          <option value="Unassigned">Unassigned</option>
        </select>
        <input className="search" type="search" placeholder="Search tasks…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tasks" />
        <select className="pill-sel" style={{ marginLeft: 0 }} aria-label="Sort tasks" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          {SORTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <span className="spacer" />
        <button className="mini-btn" style={{ marginTop: 0 }} onClick={onRefresh} title="Reload the latest tasks from the sheet">↻ Refresh</button>
        <button className="btn" onClick={() => setAdding(!adding)} aria-expanded={adding}>{adding ? "Close form" : "+ Add task"}</button>
      </div>

      {adding && <AddForm onAdded={(t) => { setItems((xs) => [...xs, t]); if (filter !== "Open" && filter !== "To Do" && filter !== "All") setFilter("Open"); }} />}

      <datalist id="tt-owners">{owners.map((o) => <option key={o} value={o} />)}</datalist>
      <div className="panel" style={{ overflow: "auto" }}>
        <table className="stable tt-table" style={{ tableLayout: "fixed", minWidth: 1160 }}>
          <thead>
            <tr><th style={{ width: 44 }} aria-label="Done" /><th>Task</th><SortTh label="Date added" column="added" width={104} first="desc" sort={sort} onSort={setSort} /><th style={{ width: 112 }}>Owner</th><th style={{ width: 92 }}>Priority</th><SortTh label="Due" column="due" width={142} first="asc" sort={sort} onSort={setSort} /><th style={{ width: 124 }}>Status</th><th style={{ width: "18%" }}>Notes</th></tr>
          </thead>
          <tbody>
            {visible.length === 0 && <tr><td colSpan={8} className="empty">{items.length === 0 ? "No tasks yet. Click “+ Add task” to create the first one." : "No tasks match this view."}</td></tr>}
            {visible.map((t) => <Row key={t.row} task={t} today={today} onChange={replace} />)}
          </tbody>
        </table>
      </div>
      <p className="hint" style={{ margin: "8px 2px 0" }}>Tasks are never deleted. Mark a task <b>Completed</b> when the work is done, or <b>Closed</b> when it is no longer needed. Anyone with the dashboard password can edit tasks, and the sheet keeps a record of when each task was last updated.</p>
    </>
  );
}

/** Column header that sorts by its date; click again to reverse. */
function SortTh({ label, column, width, first, sort, onSort }: { label: string; column: "added" | "due"; width: number; first: "asc" | "desc"; sort: Sort; onSort: (s: Sort) => void }) {
  const dir = sort.startsWith(`${column}-`) ? sort.slice(column.length + 1) : "";
  const next = dir ? (dir === "asc" ? "desc" : "asc") : first;
  return (
    <th style={{ width }} aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none"}>
      <button type="button" className={`tt-sort${dir ? " on" : ""}`} title={`Sort by ${label.toLowerCase()}`} onClick={() => onSort(`${column}-${next}`)}>
        {label} <span aria-hidden="true">{dir === "asc" ? "▲" : dir === "desc" ? "▼" : "↕"}</span>
      </button>
    </th>
  );
}

function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function AddForm({ onAdded }: { onAdded: (t: Task) => void }) {
  const [f, setF] = useState({ task: "", details: "", owner: "", priority: "Normal" as TaskPriority, due: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  async function add() {
    if (!f.task.trim()) return setMsg({ ok: false, t: "Give the task a name first." });
    setBusy(true);
    setMsg(null);
    try {
      const { item } = await sendJson<{ item: Task }>("/api/tasks", "POST", f);
      onAdded(item);
      setF({ task: "", details: "", owner: f.owner, priority: "Normal", due: "" });
      setMsg({ ok: true, t: `Added ${item.id}.` });
    } catch (e) {
      setMsg({ ok: false, t: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="panel tt-add" style={{ marginBottom: 12 }}>
      <div className="tt-add-grid">
        <label className="tt-f tt-wide">Task<input className="doc-input" maxLength={200} placeholder="What needs to get done?" value={f.task} onChange={(e) => setF({ ...f, task: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} /></label>
        <label className="tt-f">Owner<input className="doc-input" list="tt-owners" maxLength={60} placeholder="Who is doing it?" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} /></label>
        <label className="tt-f">Priority<select className="status-sel" style={{ width: "100%" }} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as TaskPriority })}>{TASK_PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="tt-f">Due date<input className="doc-input" type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></label>
        <label className="tt-f tt-wide">Details (optional)<textarea className="ga-notes" rows={2} maxLength={2000} placeholder="Extra context, links, steps…" value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} /></label>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8 }}>
        <button className="btn" disabled={busy} onClick={() => void add()}>{busy ? "Adding…" : "Add task"}</button>
        {msg && <span role={msg.ok ? "status" : "alert"} className={`save-msg ${msg.ok ? "ok" : "err"}`} style={{ margin: 0 }}>{msg.t}</span>}
      </div>
    </div>
  );
}

function Row({ task, today, onChange }: { task: Task; today: string; onChange: (t: Task) => void }) {
  const [d, setD] = useState({ task: task.task, details: task.details, owner: task.owner, notes: task.notes });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const isOpen = isOpenStatus(task.status);
  const late = isOpen && !!task.due && task.due < today;

  async function save(fields: TaskFields, t = "Saved.") {
    setBusy(true);
    setMsg(null);
    try {
      const { item } = await sendJson<{ item: Task }>("/api/tasks", "PATCH", { row: task.row, id: task.id, fields });
      onChange(item);
      setD({ task: item.task, details: item.details, owner: item.owner, notes: item.notes });
      setMsg({ ok: true, t });
    } catch (e) {
      setMsg({ ok: false, t: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  /** Save a text field when it loses focus and has changed. */
  const blur = (k: "task" | "details" | "owner" | "notes") => {
    if (d[k] === task[k]) return;
    if (k === "task" && !d.task.trim()) { setD({ ...d, task: task.task }); return; }
    void save({ [k]: d[k] });
  };
  const quick = task.status === "Completed" ? "To Do" : "Completed";

  return (
    <tr className={`tt-row${isOpen ? "" : " tt-done"}`} style={{ verticalAlign: "top" }}>
      <td style={{ textAlign: "center" }}>
        {task.status === "Closed"
          ? <span title="Closed" aria-label="Closed" style={{ color: "var(--subtext)" }}>⊘</span>
          : <button type="button" className={`tt-check${task.status === "Completed" ? " on" : ""}`} disabled={busy} aria-label={task.status === "Completed" ? `Reopen ${task.task}` : `Mark ${task.task} completed`} title={task.status === "Completed" ? "Reopen" : "Mark completed"} onClick={() => void save({ status: quick }, quick === "Completed" ? "Marked completed." : "Reopened.")}>✓</button>}
      </td>
      <td>
        <textarea className="tt-in tt-title" aria-label={`Task ${task.id}`} rows={Math.max(1, Math.ceil(d.task.length / 46))} maxLength={200} value={d.task} disabled={busy} onChange={(e) => setD({ ...d, task: e.target.value.replace(/\n/g, " ") })} onBlur={() => blur("task")} />
        <textarea className="tt-in tt-details" aria-label={`Details for ${task.task}`} rows={d.details ? Math.min(12, Math.ceil(d.details.length / 52) + 1) : 1} maxLength={2000} placeholder="Add details…" value={d.details} disabled={busy} onChange={(e) => setD({ ...d, details: e.target.value })} onBlur={() => blur("details")} />
        <div className="hint" style={{ fontSize: 10.5 }}>{task.id}{task.completedOn ? ` · ${task.status === "Closed" ? "closed" : "completed"} ${fmtDate(task.completedOn)}` : ""}</div>
      </td>
      <td style={{ whiteSpace: "nowrap", fontSize: 12.5 }}>{task.added ? fmtDate(task.added) : "–"}</td>
      <td><input className="tt-in" list="tt-owners" aria-label={`Owner of ${task.task}`} maxLength={60} placeholder="Unassigned" value={d.owner} disabled={busy} onChange={(e) => setD({ ...d, owner: e.target.value })} onBlur={() => blur("owner")} /></td>
      <td>
        <select className={`status-sel tt-pri tt-pri-${task.priority.toLowerCase()}`} aria-label={`Priority of ${task.task}`} disabled={busy} value={task.priority} onChange={(e) => void save({ priority: e.target.value as TaskPriority })}>
          {TASK_PRIORITIES.map((p) => <option key={p}>{p}</option>)}
        </select>
      </td>
      <td>
        <input className={`tt-in${late ? " tt-late" : ""}`} type="date" aria-label={`Due date of ${task.task}`} value={task.due} disabled={busy} onChange={(e) => void save({ due: e.target.value })} />
        {late && <div className="tt-late-l">Overdue</div>}
      </td>
      <td>
        <select className={`status-sel tt-st tt-st-${task.status.toLowerCase().replace(" ", "")}`} aria-label={`Status of ${task.task}`} disabled={busy} value={task.status} onChange={(e) => void save({ status: e.target.value as TaskStatus }, "Status saved.")}>
          {TASK_STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </td>
      <td>
        <textarea className="tt-in tt-notes" aria-label={`Notes for ${task.task}`} rows={2} maxLength={5000} placeholder="Add notes…" value={d.notes} disabled={busy} onChange={(e) => setD({ ...d, notes: e.target.value })} onBlur={() => blur("notes")} />
        <div role={msg?.ok === false ? "alert" : "status"} className={`save-msg ${msg?.ok ? "ok" : "err"}`}>{msg?.t ?? ""}</div>
      </td>
    </tr>
  );
}
