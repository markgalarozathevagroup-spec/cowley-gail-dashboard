"use client";

import { Fragment, useEffect, useState } from "react";
import { GRANS, type ClientRow, type Gran, type LogPage, type Metrics, type NoteItem, type PerformanceData, type RevenueGroup, type TrendPoint } from "@/lib/perfTypes";
import { fmtDate, fmtInt } from "@/lib/formatters";
import { useApi } from "@/lib/useApi";
import ErrorState from "./ErrorState";
import LoadingState from "./LoadingState";

const usd = (n: number) => `${n < 0 ? "-" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
const h1 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pc = (n: number) => `${n.toFixed(1)}%`;
const GRAN_LABEL: Record<Gran, string> = { week: "Weekly", month: "Monthly", quarter: "Quarterly", year: "Yearly" };
const COST_KEY = "gd-cost-per-hour";

const TABS = ["Clients", "Team", "Work Performed", "Activity Log"] as const;
type Metric = "fees" | "hours" | "utilization";

export default function Performance() {
  const [gran, setGran] = useState<Gran>("month");
  const [period, setPeriod] = useState<string | null>(null);
  const url = `/api/performance?gran=${gran}${period ? `&period=${encodeURIComponent(period)}` : ""}`;
  const { state, retry } = useApi<PerformanceData>(url, "Performance");
  if (state.status === "loading") return <LoadingState label="Loading performance from Function Fox…" cards={8} />;
  if (state.status === "error") return <ErrorState message={`Unable to load performance. ${state.error}`} onRetry={retry} />;
  const d = state.data;
  const stale = d.meta.gran !== gran || (period !== null && d.meta.period.key !== period);
  return (
    <Body
      data={d}
      stale={stale}
      onGran={(g) => { setGran(g); setPeriod(null); }}
      onPeriod={(p) => setPeriod(p)}
    />
  );
}

function Delta({ now, before, pts }: { now: number; before: number | null; pts?: boolean }) {
  if (before === null) return null;
  if (pts) {
    const d = now - before;
    return <span className={`pf-delta ${d >= 0 ? "up" : "down"}`}>{d >= 0 ? "▲" : "▼"} {Math.abs(d).toFixed(1)} pts</span>;
  }
  if (!before) return null;
  const d = ((now - before) / before) * 100;
  return <span className={`pf-delta ${d >= 0 ? "up" : "down"}`}>{d >= 0 ? "▲" : "▼"} {Math.abs(d).toFixed(1)}%</span>;
}

function readCost(): string {
  try { return window.localStorage.getItem(COST_KEY) ?? ""; } catch { return ""; }
}

function Body({ data, stale, onGran, onPeriod }: { data: PerformanceData; stale: boolean; onGran: (g: Gran) => void; onPeriod: (p: string) => void }) {
  const { meta, summary: S, prev, ytd, trend } = data;
  const compare = meta.period.inProgress ? null : prev;
  const [tab, setTab] = useState<(typeof TABS)[number]>("Clients");
  const [metric, setMetric] = useState<Metric>("fees");
  const [logClient, setLogClient] = useState("");
  const [cost, setCost] = useState(readCost);
  const costN = parseFloat(cost);
  const hasCost = Number.isFinite(costN) && costN > 0;
  const profit = hasCost ? S.fees - S.workedHours * costN : 0;
  const breakEven = S.earnedPerWorkedHour;

  function changeCost(v: string) {
    setCost(v);
    try { window.localStorage.setItem(COST_KEY, v); } catch { /* storage unavailable: value just isn't remembered */ }
  }

  const cards: { cls: string; label: string; val: string; sub: React.ReactNode }[] = [
    { cls: "", label: "Fees Earned", val: usd(S.fees), sub: compare ? <>vs {meta.prevLabel}: <Delta now={S.fees} before={compare.fees} /></> : "Billable fees from timesheets" },
    { cls: "navy", label: "Hours Worked", val: h1(S.workedHours), sub: <>{h1(S.timeOffHours)} time-off hrs not counted {compare && <Delta now={S.workedHours} before={compare.workedHours} />}</> },
    { cls: "", label: "Billable Hours", val: h1(S.billableHours), sub: `${fmtInt(S.activeClients)} active clients, ${fmtInt(S.billingClients)} billed` },
    { cls: S.utilization >= ytd.utilization ? "good" : "warn", label: "Utilization", val: pc(S.utilization), sub: <>Billable ÷ worked. Year: {pc(ytd.utilization)} {compare && <Delta now={S.utilization} before={compare.utilization} pts />}</> },
    { cls: "navy", label: "Earned per Worked Hour", val: usd(S.earnedPerWorkedHour), sub: `Billing rate ${usd(S.realizedRate)}/hr (break-even cost per hour)` },
    { cls: "warn", label: "Internal Time", val: pc(S.workedHours ? (S.internalHours / S.workedHours) * 100 : 0), sub: `${h1(S.internalHours)} hrs on Cowley's own work` },
    { cls: "warn", label: "Client Time Not Billed", val: usd(S.notBilledValue), sub: `${h1(S.notBilledHours)} hrs at ${usd(meta.standardRate)}/hr standard rate` },
    hasCost
      ? { cls: profit >= 0 ? "good" : "bad", label: profit >= 0 ? "Estimated Profit" : "Estimated Loss", val: usd(profit), sub: `Fees minus ${h1(S.workedHours)} hrs × ${usd(costN)}/hr staff cost` }
      : { cls: "", label: "Profit / Loss", val: "Enter cost", sub: `Break-even is ${usd(breakEven)} of staff cost per worked hour` },
  ];

  return (
    <div style={{ opacity: stale ? 0.55 : 1, transition: "opacity .15s" }}>
      <div className="pf-controls">
        <div className="seg" role="group" aria-label="Period type">
          {GRANS.map((g) => <button key={g} className={`seg-b${meta.gran === g ? " on" : ""}`} aria-pressed={meta.gran === g} onClick={() => onGran(g)}>{GRAN_LABEL[g]}</button>)}
        </div>
        <select className="pill-sel" style={{ marginLeft: 0 }} aria-label="Period" value={meta.period.key} onChange={(e) => onPeriod(e.target.value)}>
          {[...data.periods].reverse().map((p) => <option key={p.key} value={p.key}>{p.label}{p.inProgress ? " (in progress)" : ""}</option>)}
        </select>
        <span className="spacer" />
        <label className="pf-cost" title="Average cost of one hour of staff time. Stored only in this browser.">
          Staff cost per hour $
          <input type="number" min="0" step="1" inputMode="decimal" placeholder="optional" value={cost} onChange={(e) => changeCost(e.target.value)} aria-label="Staff cost per hour in dollars" />
        </label>
      </div>
      <p className="hint" style={{ margin: "10px 2px 0" }}>
        <b>{meta.period.label}</b> · {fmtDate(meta.period.start)} to {fmtDate(meta.period.end < meta.dataTo ? meta.period.end : meta.dataTo)}
        {meta.period.inProgress && " · in progress, so it is not compared with the previous period"}
        {" · "}{fmtInt(S.entries)} timesheet entries
      </p>

      <div className="exec-title" style={{ marginTop: 14 }}>Executive Summary</div>
      <div className="grid4" style={{ marginTop: 0 }}>
        {cards.map((c) => (
          <div key={c.label} className={`exec-card ${c.cls}`}><div className="exec-lbl">{c.label}</div><div className="exec-val">{c.val}</div><div className="exec-sub">{c.sub}</div></div>
        ))}
      </div>

      <div className="two-col" style={{ gridTemplateColumns: "minmax(0, 0.85fr) minmax(0, 1.15fr)" }}>
        <Allocation S={S} />
        <Trend points={trend} metric={metric} onMetric={setMetric} selected={meta.period.key} gran={meta.gran} onPick={onPeriod} />
      </div>

      <RevenueSplitPanel data={data} />

      <div className="panel" style={{ marginTop: 14 }}>
        <div className="sec-h" style={{ margin: "0 0 10px" }}><h2>What the numbers say</h2><span className="hint">Calculated from the timesheets for {meta.period.label}</span></div>
        <div className="pf-ins">
          {data.insights.length === 0 && <p className="hint">Nothing notable for this period.</p>}
          {data.insights.map((i) => (
            <div key={i.title} className={`pf-in ${i.tone}`}><div className="pf-in-t">{i.title}</div><div className="pf-in-d">{i.detail}</div></div>
          ))}
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Performance details">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={`tab${tab === t ? " active" : ""}`} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <div role="tabpanel">
        {tab === "Clients" && <Clients rows={data.clients} showPrev={!!compare} prevLabel={meta.prevLabel} onLog={(c) => { setLogClient(c); setTab("Activity Log"); }} />}
        {tab === "Team" && <Team data={data} />}
        {tab === "Work Performed" && <Work data={data} />}
        {tab === "Activity Log" && <Log key={`${meta.gran}|${meta.period.key}`} gran={meta.gran} period={meta.period.key} client={logClient} onClient={setLogClient} />}
      </div>

      <p className="hint" style={{ marginTop: 14 }}>
        Source: Function Fox Hours tab ({fmtInt(meta.entries)} entries, {fmtDate(meta.dataFrom)} to {fmtDate(meta.dataTo)}).{" "}
        {meta.reconciled === true && "Totals match the sheet's own Total row. "}
        {meta.reconciled === false && "Warning: our totals do not match the sheet's Total row. "}
        Staff cost is not in the sheet, so profit needs the cost box above. Notes come from each timesheet description.
      </p>
    </div>
  );
}

function Allocation({ S }: { S: Metrics }) {
  const parts = [
    { k: "billed", label: "Billed client work", h: S.billedHours, c: "#1f4e73" },
    { k: "nb", label: "Client work not billed", h: S.notBilledHours, c: "#f27b5c" },
    { k: "int", label: "Internal (Cowley's own)", h: S.internalHours, c: "#86c1c9" },
    { k: "off", label: "Time off", h: S.timeOffHours, c: "#c9d5d8" },
  ];
  const total = S.hours || 1;
  return (
    <div className="panel">
      <div className="sec-h" style={{ margin: "0 0 12px" }}><h2>Where the hours went</h2><span className="hint">{h1(S.hours)} hrs logged</span></div>
      <div className="alloc" role="img" aria-label={parts.map((p) => `${p.label} ${pc((p.h / total) * 100)}`).join(", ")}>
        {parts.filter((p) => p.h > 0).map((p) => <div key={p.k} style={{ width: `${(p.h / total) * 100}%`, background: p.c }} title={`${p.label}: ${h1(p.h)} hrs`} />)}
      </div>
      <div className="alloc-legend">
        {parts.map((p) => (
          <div key={p.k}><i style={{ background: p.c }} /><span>{p.label}</span><b>{h1(p.h)} hrs</b><em>{pc((p.h / total) * 100)}</em></div>
        ))}
      </div>
    </div>
  );
}

function shortLabel(p: TrendPoint, gran: Gran) {
  if (gran === "week") return p.label.split(" –")[0];
  if (gran === "month") return p.label.slice(0, 3);
  return p.label;
}

function Trend({ points, metric, onMetric, selected, gran, onPick }: { points: TrendPoint[]; metric: Metric; onMetric: (m: Metric) => void; selected: string; gran: Gran; onPick: (k: string) => void }) {
  const val = (p: TrendPoint) => (metric === "fees" ? p.fees : metric === "hours" ? p.workedHours : p.utilization);
  const fmt = (n: number) => (metric === "fees" ? usd(n) : metric === "hours" ? `${h1(n)} hrs` : pc(n));
  const compact = (n: number) => (metric === "fees" ? (n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : usd(n)) : metric === "hours" ? Math.round(n).toString() : `${Math.round(n)}%`);
  const max = Math.max(1, ...points.map(val));
  return (
    <div className="panel">
      <div className="sec-h" style={{ margin: "0 0 12px" }}>
        <h2>Trend</h2>
        <span className="spacer" />
        <div className="seg" role="group" aria-label="Trend measure">
          {([["fees", "Fees"], ["hours", "Hours"], ["utilization", "Utilization"]] as [Metric, string][]).map(([m, l]) => <button key={m} className={`seg-b${metric === m ? " on" : ""}`} aria-pressed={metric === m} onClick={() => onMetric(m)}>{l}</button>)}
        </div>
      </div>
      <div className="trend" role="group" aria-label="Click a bar to open that period">
        {points.map((p, i) => (
          <button key={p.key} data-lbl={p.key === selected || gran !== "week" || (points.length - 1 - i) % 4 === 0 ? "1" : "0"} className={`trend-col${p.key === selected ? " on" : ""}${p.inProgress ? " part" : ""}`} onClick={() => onPick(p.key)} title={`${p.label}: ${fmt(val(p))}${p.inProgress ? " (in progress)" : ""}`} aria-label={`${p.label}: ${fmt(val(p))}`}>
            {points.length <= 14 && <span className="trend-v">{compact(val(p))}</span>}
            <span className="trend-bar" style={{ height: `${Math.max(2, (val(p) / max) * 100)}%` }} />
            <span className="trend-l">{shortLabel(p, gran)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Notes({ notes, showClient }: { notes: NoteItem[]; showClient?: boolean }) {
  if (!notes.length) return <p className="hint">No timesheet notes in this period.</p>;
  return (
    <ul className="pf-notes">
      {notes.map((n, i) => (
        <li key={i}>
          <span className="pf-nm">{fmtDate(n.date)} · {n.person} · {h1(n.hours)} hrs{showClient && n.client ? ` · ${n.client}` : ""} · {n.task}</span>
          <span>{n.note}</span>
        </li>
      ))}
    </ul>
  );
}

function Clients({ rows, showPrev, prevLabel, onLog }: { rows: ClientRow[]; showPrev: boolean; prevLabel: string | null; onLog: (client: string) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const shown = rows.filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="sec-h" style={{ marginTop: 0 }}>
        <h2>Clients</h2><span className="hint">{shown.length} with time logged. Click a row to see the work performed and latest notes.</span>
        <span className="spacer" />
        <input className="search" type="search" placeholder="Search clients…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search clients" />
      </div>
      <div className="panel" style={{ overflow: "auto", padding: 0 }}>
        <table className="stable">
          <thead><tr><th>Client</th><th className="num">Hours</th><th className="num">Billed hrs</th><th className="num">Not billed</th><th className="num">Fees</th><th className="num">Share</th>{showPrev && <th className="num">vs {prevLabel}</th>}</tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={7} className="empty">No clients match.</td></tr>}
            {shown.map((c) => {
              const isOpen = open === c.name;
              const diff = c.prevFees === null ? null : c.fees - c.prevFees;
              return (
                <Fragment key={c.name}>
                  <tr className="row-clickable" onClick={() => setOpen(isOpen ? null : c.name)} aria-expanded={isOpen}>
                    <td><b>{isOpen ? "▾" : "▸"} {c.name}</b>{c.internal && <span className="badge b-gray" style={{ marginLeft: 8 }}>internal</span>}</td>
                    <td className="num">{h1(c.hours)}</td><td className="num">{h1(c.billedHours)}</td>
                    <td className="num" style={{ color: c.notBilledHours > 0 && !c.internal ? "var(--coral)" : undefined }}>{c.internal ? "—" : h1(c.notBilledHours)}</td>
                    <td className="num">{usd(c.fees)}</td><td className="num">{c.internal ? "—" : pc(c.share)}</td>
                    {showPrev && <td className={`num ${diff === null ? "" : diff >= 0 ? "gap-pos" : "gap-neg"}`}>{diff === null || c.internal ? "—" : `${diff >= 0 ? "+" : "-"}${usd(Math.abs(diff))}`}</td>}
                  </tr>
                  {isOpen && (
                    <tr className="pf-expand"><td colSpan={showPrev ? 7 : 6}>
                      <div className="pf-exp-grid">
                        <div><div className="mf-lbl">Where the hours went</div><div className="svc-wrap" style={{ marginTop: 6 }}>{c.work.map((w) => <span key={w.category} className="svc">{w.category} · {h1(w.hours)} hrs</span>)}</div>
                          <button className="mini-btn" style={{ marginTop: 10 }} onClick={() => onLog(c.name)}>See every entry →</button></div>
                        <div><div className="mf-lbl">Latest notes</div><Notes notes={c.notes} /></div>
                      </div>
                    </td></tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Team({ data }: { data: PerformanceData }) {
  return (
    <>
      <div className="sec-h" style={{ marginTop: 0 }}><h2>Team</h2><span className="hint">Hours and fees by person for {data.meta.period.label}</span></div>
      <div className="panel" style={{ overflow: "auto", padding: 0 }}>
        <table className="stable">
          <thead><tr><th>Person</th><th className="num">Hours</th><th className="num">Billable hrs</th><th className="num">Utilization</th><th className="num">Internal hrs</th><th className="num">Time off</th><th className="num">Fees</th></tr></thead>
          <tbody>
            {data.team.length === 0 && <tr><td colSpan={7} className="empty">No entries.</td></tr>}
            {data.team.map((t) => (
              <tr key={t.person}><td><b>{t.person}</b></td><td className="num">{h1(t.hours)}</td><td className="num">{h1(t.billableHours)}</td><td className="num">{t.workedHours ? pc(t.utilization) : "—"}</td><td className="num">{h1(t.internalHours)}</td><td className="num">{h1(t.timeOffHours)}</td><td className="num">{usd(t.fees)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Work({ data }: { data: PerformanceData }) {
  const [open, setOpen] = useState<string | null>(null);
  const max = Math.max(1, ...data.work.map((w) => w.hours));
  return (
    <>
      <div className="sec-h" style={{ marginTop: 0 }}><h2>Work Performed</h2><span className="hint">Grouped from each entry&apos;s Task. Click a row for the latest timesheet notes.</span></div>
      <div className="panel" style={{ overflow: "auto", padding: 0 }}>
        <table className="stable">
          <thead><tr><th>Type of work</th><th>Hours</th><th className="num">Entries</th><th className="num">Clients</th><th className="num">Internal hrs</th><th className="num">Fees</th></tr></thead>
          <tbody>
            {data.work.length === 0 && <tr><td colSpan={6} className="empty">No entries.</td></tr>}
            {data.work.map((w) => {
              const isOpen = open === w.category;
              return (
                <Fragment key={w.category}>
                  <tr className="row-clickable" onClick={() => setOpen(isOpen ? null : w.category)} aria-expanded={isOpen}>
                    <td><b>{isOpen ? "▾" : "▸"} {w.category}</b></td>
                    <td><div className="prev"><div className="prev-track" role="img" aria-label={`${h1(w.hours)} hours`}><div className="prev-fill" style={{ width: `${(w.hours / max) * 100}%` }} /></div><b style={{ minWidth: 56, textAlign: "right" }}>{h1(w.hours)}</b></div></td>
                    <td className="num">{fmtInt(w.entries)}</td><td className="num">{w.clients || "—"}</td><td className="num">{w.internalHours ? h1(w.internalHours) : "—"}</td><td className="num">{usd(w.fees)}</td>
                  </tr>
                  {isOpen && <tr className="pf-expand"><td colSpan={6}><div className="mf-lbl">Latest notes</div><Notes notes={w.notes} showClient /></td></tr>}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Log({ gran, period, client, onClient }: { gran: Gran; period: string; client: string; onClient: (c: string) => void }) {
  const [q, setQ] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<LogPage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => { setApplied(q.trim()); setPage(0); }, 350);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, 25000);
    const qs = new URLSearchParams({ gran, period, q: applied, client, page: String(page) });
    fetch(`/api/performance/log?${qs}`, { signal: ctrl.signal, cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => null);
        if (!r.ok || !j?.success) throw new Error(j?.error || "Unable to load the activity log.");
        setData(j.data);
        setError("");
      })
      .catch((e: Error) => {
        if (ctrl.signal.aborted && !timedOut) return; // superseded by a newer request, not a failure
        setError(e.name === "AbortError" ? "Loading the activity log took too long." : e.message);
      })
      .finally(() => { clearTimeout(timer); if (!ctrl.signal.aborted || timedOut) setLoading(false); });
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [gran, period, applied, client, page, tries]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <>
      <div className="sec-h" style={{ marginTop: 0 }}>
        <h2>Activity Log</h2><span className="hint">{data ? `${fmtInt(data.total)} entries` : "Loading…"}</span>
        {client && <button className="mini-btn" onClick={() => { onClient(""); setPage(0); setLoading(true); }}>Client: {client} ✕</button>}
        <span className="spacer" />
        <input className="search" type="search" placeholder="Search notes, clients, tasks, people…" value={q} onChange={(e) => { setQ(e.target.value); setLoading(true); }} aria-label="Search activity log" />
      </div>
      {error ? <ErrorState message={error} onRetry={() => { setLoading(true); setTries((n) => n + 1); }} /> : (
        <div className="panel" style={{ overflow: "auto", padding: 0, opacity: loading && data ? 0.55 : 1 }}>
          <table className="stable">
            <thead><tr><th>Date</th><th>Client</th><th>Task</th><th>Person</th><th className="num">Hrs</th><th className="num">Fees</th><th>Note</th></tr></thead>
            <tbody>
              {!data && <tr><td colSpan={7} className="empty">Loading…</td></tr>}
              {data && data.rows.length === 0 && <tr><td colSpan={7} className="empty">No entries match.</td></tr>}
              {data?.rows.map((r, i) => (
                <tr key={`${r.date}-${i}`}>
                  <td style={{ whiteSpace: "nowrap" }}>{fmtDate(r.date)}</td><td className="snm">{r.client}</td><td className="subj">{r.task}</td><td className="subj">{r.person}</td>
                  <td className="num">{h1(r.hours)}</td><td className="num">{r.fees ? usd(r.fees) : r.billable ? "$0" : "—"}</td>
                  <td className="pf-note-cell">{r.note || <span className="hint">no note</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!error && data && pages > 1 && (
        <nav className="hs-pager" aria-label="Pages" style={{ marginTop: 10 }}>
          <button className="hs-pg" disabled={page === 0 || loading} onClick={() => { setPage(page - 1); setLoading(true); }}>‹ Prev</button>
          <span className="hint" style={{ alignSelf: "center" }}>Page {page + 1} of {pages}</span>
          <button className="hs-pg" disabled={page >= pages - 1 || loading} onClick={() => { setPage(page + 1); setLoading(true); }}>Next ›</button>
        </nav>
      )}
    </>
  );
}


type GroupKey = "current" | "newBusiness" | "slowing" | "lost";

function RevenueSplitPanel({ data }: { data: PerformanceData }) {
  const { revenue: r, quickbooks: qb, meta } = data;
  const [open, setOpen] = useState<GroupKey | null>(null);
  const [showQb, setShowQb] = useState(false);
  const cols: { key: GroupKey; title: string; cls: string; g: RevenueGroup; rule: string }[] = [
    { key: "current", title: "Current clients", cls: "navy", g: r.current, rule: `Clients we are actively working with. Time was logged for them in the last ${r.rules.currentDays} days, and they are not new.` },
    { key: "newBusiness", title: "New business", cls: "good", g: r.newBusiness, rule: "Clients we started working with in the last 6 months, with no 2024 or 2025 projects. After about 6 months of active work they become Current." },
    { key: "slowing", title: "Slowing", cls: "warn", g: r.slowing, rule: `Clients that have gone quiet. Last time logged was ${r.rules.currentDays + 1} to ${r.rules.lostDays} days ago, so not lost yet. They return to Current or New as soon as time is logged again.` },
    { key: "lost", title: "Lost or lapsed", cls: "bad", g: r.lost, rule: `Clients we are no longer working with. No time logged in ${r.rules.lostDays}+ days. They come back as soon as time is logged again.` },
  ];
  const total = cols.reduce((s, c) => s + c.g.fees, 0);
  const pct = (n: number) => (total > 0 ? `${((n / total) * 100).toFixed(0)}%` : "0%");
  const opened = open ? cols.find((c) => c.key === open)! : null;
  return (
    <div className="panel" style={{ marginTop: 14 }}>
      <div className="sec-h" style={{ margin: "0 0 10px" }}>
        <h2>Revenue by Client Type</h2>
        <span className="hint">Status as of {fmtDate(r.asOf)} (latest timesheet). Fees are for the whole year; the period figure is for {meta.period.label}.</span>
      </div>

      {qb ? (
        <>
          <div className="grid4" style={{ marginTop: 0, gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            <div className="exec-card navy"><div className="exec-lbl">Function Fox fees (time billed)</div><div className="exec-val">{usd(qb.ffFees)}</div><div className="exec-sub">{fmtDate(qb.from)} to {fmtDate(qb.to)}</div><div className="exec-sub" style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--line, rgba(0,0,0,.1))", fontStyle: "italic" }}>Billable hours logged in Function Fox × the hourly rate. Only time-based work.</div></div>
            <div className="exec-card good"><div className="exec-lbl">QuickBooks revenue (invoiced)</div><div className="exec-val">{usd(qb.invoiced)}</div><div className="exec-sub">Sales by Customer Summary, same dates</div><div className="exec-sub" style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--line, rgba(0,0,0,.1))", fontStyle: "italic" }}>What was actually invoiced to clients, including retainers, fixed fees and project billing.</div></div>
            <div className="exec-card"><div className="exec-lbl">Invoiced beyond timesheet fees</div><div className="exec-val">{usd(qb.gap)}</div><div className="exec-sub" style={{ marginTop: 0, fontStyle: "italic" }}>QuickBooks invoiced minus Function Fox fees. Mostly fixed-fee, retainer and project billing, less time that was never invoiced.</div></div>
          </div>
          <p className="hint" style={{ margin: "8px 2px 0" }}>
            {fmtInt(qb.qbOnly.clients)} QuickBooks customers ({usd(qb.qbOnly.amount)}) have no Function Fox time; {fmtInt(qb.ffOnly.clients)} Function Fox clients ({usd(qb.ffOnly.amount)}) have no QuickBooks sales.{" "}
            <button type="button" className="link-btn" style={{ background: "none", border: 0, padding: 0, color: "var(--accent, #1a6b7a)", cursor: "pointer", font: "inherit", textDecoration: "underline" }} onClick={() => setShowQb(!showQb)}>{showQb ? "Hide client comparison" : "Compare by client"}</button>
          </p>
          {showQb && (
            <div className="table-wrap" style={{ marginTop: 8 }}>
              <table className="stable">
                <thead><tr><th>Client</th><th className="num">Function Fox fees</th><th className="num">QuickBooks invoiced</th><th className="num">Difference</th></tr></thead>
                <tbody>
                  {qb.rows.map((x) => <tr key={x.name}><td>{x.name}</td><td className="num">{usd(x.ffFees)}</td><td className="num">{usd(x.invoiced)}</td><td className="num">{x.gap > 0 ? "+" : ""}{usd(x.gap)}</td></tr>)}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <p className="hint" style={{ margin: "0 2px 8px" }}>QuickBooks revenue is unavailable right now (the Sales by Customer Summary tab could not be read), so only Function Fox fees are shown.</p>
      )}

      <div className="grid4" style={{ marginTop: 12 }}>
        {cols.map((c) => (
          <button key={c.key} type="button" className={`exec-card ${c.cls}`} style={{ textAlign: "left", cursor: "pointer", font: "inherit" }} aria-expanded={open === c.key} onClick={() => setOpen(open === c.key ? null : c.key)}>
            <div className="exec-lbl">{c.title}</div>
            <div className="exec-val">{usd(c.g.fees)}</div>
            <div className="exec-sub">{fmtInt(c.g.clients)} client{c.g.clients === 1 ? "" : "s"} · {pct(c.g.fees)} of fees · {usd(c.g.periodFees)} in {meta.period.label}{c.g.invoiced !== null ? ` · QuickBooks ${usd(c.g.invoiced)}` : ""}</div>
            <div className="exec-sub" style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--line, rgba(0,0,0,.1))", fontStyle: "italic" }}>{c.rule}</div>
          </button>
        ))}
      </div>
      {opened && (
        <div className="table-wrap" style={{ marginTop: 10 }}>
          <table className="stable">
            <thead><tr><th>Client</th><th>First logged</th><th>Last logged</th><th className="num">Days ago</th><th className="num">Fees (year)</th><th className="num">{meta.period.label}</th>{qb && <th className="num">QuickBooks</th>}</tr></thead>
            <tbody>
              {opened.g.rows.length === 0 && <tr><td colSpan={qb ? 7 : 6} className="empty">No clients in this group.</td></tr>}
              {opened.g.rows.map((c) => (
                <tr key={c.name}><td>{c.name}</td><td>{fmtDate(c.firstLogged)}</td><td>{fmtDate(c.lastLogged)}</td><td className="num">{fmtInt(c.daysSince)}</td><td className="num">{usd(c.fees)}</td><td className="num">{c.periodFees ? usd(c.periodFees) : "—"}</td>{qb && <td className="num">{c.invoiced === null ? "—" : usd(c.invoiced)}</td>}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint" style={{ margin: "10px 2px 0" }}>
        <b>How a client moves between groups:</b> a new client becomes Current after about {Math.round(r.rules.newDays / 30)} months of active work. If work stops, a client goes from Current (or New) to Slowing after {r.rules.currentDays} days and to Lost after {r.rules.lostDays} days. It moves back to Current as soon as time is logged again. This updates by itself from the timesheets, so nothing is set by hand. A client with no recent time may only be between projects. Click a card for the client list.
      </p>
    </div>
  );
}
