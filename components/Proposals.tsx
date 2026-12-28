"use client";

import { useState } from "react";
import { PROPOSAL_STATUSES, daysUntil, isOpenProposal, type Proposal } from "@/lib/proposalTypes";
import { fmtDate, fmtInt } from "@/lib/formatters";
import { sendJson } from "@/lib/sendJson";
import { useApi } from "@/lib/useApi";
import ErrorState from "./ErrorState";
import LoadingState from "./LoadingState";

export default function Proposals() {
  const { state, retry } = useApi<{ items: Proposal[]; today: string }>("/api/proposals", "Proposals");
  return (
    <section aria-label="Proposals">
      {state.status === "loading" && <LoadingState label="Loading proposals…" cards={4} />}
      {state.status === "error" && <ErrorState message={`Unable to load proposals. ${state.error}`} onRetry={retry} />}
      {state.status === "ready" && <Body initial={state.data.items} today={state.data.today} onRefresh={retry} />}
    </section>
  );
}

/** The next date still ahead (questions or proposal), else the proposal date. */
const nextDate = (p: Proposal, today: string) => [p.questionsDue, p.due].filter((d) => d && d >= today).sort()[0] ?? p.due;

function Body({ initial, today, onRefresh }: { initial: Proposal[]; today: string; onRefresh: () => void }) {
  const [items, setItems] = useState(initial);
  const [showDone, setShowDone] = useState(false);
  const [adding, setAdding] = useState(false);
  const open = items.filter((p) => isOpenProposal(p.status));
  const upcoming = open.filter((p) => p.due && p.due >= today && p.status !== "Sent").sort((a, b) => a.due.localeCompare(b.due));
  const visible = items
    .filter((p) => showDone || isOpenProposal(p.status))
    .sort((a, b) => Number(!isOpenProposal(a.status)) - Number(!isOpenProposal(b.status)) || (nextDate(a, today) || "9999").localeCompare(nextDate(b, today) || "9999") || a.row - b.row);

  return (
    <>
      <div className="sec-h" style={{ marginTop: 0 }}>
        <h2 style={{ fontSize: 16 }}>Proposals</h2>
        <span className="hint">What each client asked for, their targets and the deadlines. Changes save to the Google Sheet.</span>
      </div>

      <div className="doc-cards" style={{ marginBottom: 12 }}>
        <div className="doc-card review"><div className="v">{fmtInt(open.length)}</div><div className="l">Open proposals</div></div>
        <div className="doc-card needs"><div className="v">{upcoming[0] ? daysUntil(upcoming[0].due, today) : "–"}</div><div className="l">{upcoming[0] ? `Days to ${upcoming[0].name}` : "No deadline ahead"}</div></div>
        <div className="doc-card notapproved"><div className="v">{fmtInt(open.filter((p) => p.status === "Waiting on Gail").length)}</div><div className="l">Waiting on Gail</div></div>
        <div className="doc-card none"><div className="v">{fmtInt(open.filter((p) => p.status === "Check status").length)}</div><div className="l">Status to confirm</div></div>
      </div>

      <div className="pf-controls" style={{ marginBottom: 10 }}>
        <label className="hint" style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show won, lost and closed</label>
        <span className="spacer" />
        <button className="mini-btn" style={{ marginTop: 0 }} onClick={onRefresh}>↻ Refresh</button>
        <button className="btn" onClick={() => setAdding(!adding)} aria-expanded={adding}>{adding ? "Close form" : "+ Add proposal"}</button>
      </div>

      {adding && <Form onDone={(p) => { setItems((xs) => [...xs, p]); setAdding(false); }} onCancel={() => setAdding(false)} />}

      {visible.length === 0 && <p className="empty">No proposals yet.</p>}
      {visible.map((p) => <Card key={p.row} p={p} today={today} onChange={(n) => setItems((xs) => xs.map((x) => (x.row === n.row ? n : x)))} />)}
    </>
  );
}

function Due({ label, date, today, live }: { label: string; date: string; today: string; live: boolean }) {
  const d = date ? daysUntil(date, today) : null;
  return (
    <div>
      <div className="card-lbl">{label}</div>
      <div className="pr-date">{date ? fmtDate(date) : "Not set"}</div>
      {d !== null && live && <span className={`badge ${d < 0 ? "cl-bad" : d <= 14 ? "cl-warn" : "pr-ok"}`}>{d < 0 ? "Date passed" : d === 0 ? "Today" : `${d} day${d === 1 ? "" : "s"} left`}</span>}
    </div>
  );
}

function Card({ p, today, onChange }: { p: Proposal; today: string; onChange: (p: Proposal) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <Form proposal={p} onDone={(n) => { onChange(n); setEditing(false); }} onCancel={() => setEditing(false)} />;
  const live = isOpenProposal(p.status) && p.status !== "Sent";
  return (
    <article className="panel pr-card">
      <div className="pr-head">
        <div>
          <h3>{p.name}</h3>
          <div className="card-sub">{p.client}</div>
        </div>
        <span className="chip">{p.status}</span>
        <button className="mini-btn" style={{ marginTop: 0 }} onClick={() => setEditing(true)}>✎ Edit</button>
      </div>
      <div className="pr-dates">
        <Due label="Questions due" date={p.questionsDue} today={today} live={live} />
        <Due label="Proposal due" date={p.due} today={today} live={live} />
        <div><div className="card-lbl">Budget / value</div><div className="pr-text">{p.value || "Not known"}</div></div>
      </div>
      <div className="pr-grid">
        <div><div className="card-lbl">Request</div><div className="pr-text">{p.request || "–"}</div></div>
        <div><div className="card-lbl">Targets</div><div className="pr-text">{p.targets || "–"}</div></div>
        <div><div className="card-lbl">Waiting on</div><div className="pr-text">{p.waiting || "–"}</div></div>
        <div><div className="card-lbl">Next step</div><div className="pr-text">{p.next || "–"}</div></div>
      </div>
      {(p.requirements || p.dates) && (
        <details className="pr-more">
          <summary>What the proposal must include and key dates</summary>
          <div className="pr-grid">
            <div><div className="card-lbl">Must include</div><div className="pr-text">{p.requirements || "–"}</div></div>
            <div><div className="card-lbl">Key dates</div><div className="pr-text">{p.dates || "–"}</div></div>
          </div>
        </details>
      )}
      {(p.contact || p.source) && <div className="card-sub">{p.contact ? `Contact: ${p.contact}` : ""}{p.contact && p.source ? " · " : ""}{p.source ? `Source: ${p.source}` : ""}</div>}
    </article>
  );
}

const LONG = [["request", "Request"], ["targets", "Targets"], ["waiting", "Waiting on"], ["next", "Next step"], ["requirements", "Proposal must include"], ["dates", "Key dates"]] as const;

function Form({ proposal, onDone, onCancel }: { proposal?: Proposal; onDone: (p: Proposal) => void; onCancel: () => void }) {
  const [f, setF] = useState(() => {
    const k = (key: keyof Proposal) => String(proposal?.[key] ?? "");
    return { name: k("name"), client: k("client"), status: k("status") || "Drafting", questionsDue: k("questionsDue"), due: k("due"), value: k("value"), request: k("request"), targets: k("targets"), waiting: k("waiting"), next: k("next"), requirements: k("requirements"), dates: k("dates"), contact: k("contact") };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });

  async function save() {
    setBusy(true);
    setError("");
    try {
      const { item } = proposal
        ? await sendJson<{ item: Proposal }>("/api/proposals", "PATCH", { row: proposal.row, id: proposal.id, fields: f })
        : await sendJson<{ item: Proposal }>("/api/proposals", "POST", f);
      onDone(item);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="panel pr-card">
      <div className="tt-add-grid">
        <label className="tt-f tt-wide">Proposal<input className="doc-input" maxLength={200} value={f.name} onChange={set("name")} /></label>
        <label className="tt-f">Client<input className="doc-input" maxLength={200} value={f.client} onChange={set("client")} /></label>
        <label className="tt-f">Status<select className="status-sel" style={{ width: "100%" }} value={f.status} onChange={set("status")}>{PROPOSAL_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="tt-f">Questions due<input className="doc-input" type="date" value={f.questionsDue} onChange={set("questionsDue")} /></label>
        <label className="tt-f">Proposal due<input className="doc-input" type="date" value={f.due} onChange={set("due")} /></label>
        <label className="tt-f">Budget / value<input className="doc-input" maxLength={300} value={f.value} onChange={set("value")} /></label>
        <label className="tt-f">Contact<input className="doc-input" maxLength={300} value={f.contact} onChange={set("contact")} /></label>
        {LONG.map(([key, label]) => <label key={key} className="tt-f tt-wide">{label}<textarea className="ga-notes" rows={2} maxLength={2000} value={f[key]} onChange={set(key)} /></label>)}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8 }}>
        <button className="btn" disabled={busy || !f.name.trim()} onClick={() => void save()}>{busy ? "Saving…" : proposal ? "Save changes" : "Add proposal"}</button>
        <button className="mini-btn" style={{ marginTop: 0 }} onClick={onCancel}>Cancel</button>
        {error && <span role="alert" className="save-msg err" style={{ margin: 0 }}>{error}</span>}
      </div>
    </div>
  );
}
