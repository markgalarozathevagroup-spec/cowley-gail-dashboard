"use client";

import type { CalendarItem } from "@/app/api/campaign-calendar/route";
import type { HubspotSummary } from "@/app/api/hubspot/route";
import type { MailchimpData } from "@/app/api/mailchimp/route";
import { isOpenStatus, type Task } from "@/lib/taskTypes";
import type { Lead } from "@/lib/leadTypes";
import type { PerformanceData } from "@/lib/perfTypes";
import { daysUntil, isOpenProposal, type Proposal } from "@/lib/proposalTypes";
import Link from "next/link";
import { Sparkline } from "@/lib/spark";
import { BENCHMARKS, EXCLUDED_CAMPAIGN_WORDS, MIN_BEST_CAMPAIGN_SENT } from "@/lib/constants";
import { fmtDate, fmtHours, fmtInt, fmtMoney, fmtPct } from "@/lib/formatters";
import { useApi } from "@/lib/useApi";

type Api<T> = ReturnType<typeof useApi<T>>;

function StatCard<T>({ icon, label, api, pick, note, spark }: {
  icon: string; label: string; api: Api<T>;
  pick: (d: T) => string; note?: (d: T) => string | undefined; spark?: (d: T) => React.ReactNode;
}) {
  const s = api.state;
  return (
    <div className="card">
      <div className="card-top"><div className="card-lbl">{label}</div><div aria-hidden>{icon}</div></div>
      {s.status === "loading" && <div role="status" aria-label={`Loading ${label}`}><div className="skel" style={{ height: 30, width: "70%" }} /></div>}
      {s.status === "error" && (
        <div role="alert" className="card-err">Unable to load<button onClick={api.retry}>Retry</button></div>
      )}
      {s.status === "ready" && (
        <>
          <div className="card-val">{pick(s.data)}</div>
          {note && <div className="card-sub">{note(s.data)}</div>}
          {spark && spark(s.data)}
        </>
      )}
    </div>
  );
}

const isExcluded = (name: string) => EXCLUDED_CAMPAIGN_WORDS.some((w) => name.toLowerCase().includes(w));
const plural = (n: number, one: string, many = `${one}s`) => `${fmtInt(n)} ${n === 1 ? one : many}`;

export default function Overview() {
  const mc = useApi<MailchimpData>("/api/mailchimp", "Mailchimp");
  const hs = useApi<HubspotSummary>("/api/hubspot?summary=1", "Hubspot");
  const leads = useApi<{ leads: Lead[] }>("/api/leads", "Leads");
  const sales = useApi<PerformanceData>("/api/performance?gran=year", "Performance");
  const gail = useApi<{ items: Task[]; today: string }>("/api/tasks", "Tasks");
  const cal = useApi<{ items: CalendarItem[] }>("/api/campaign-calendar", "Campaign Calendar");

  const m = mc.state.status === "ready" ? mc.state.data : null;
  const L = leads.state.status === "ready" ? leads.state.data.leads : null;
  const S = sales.state.status === "ready" ? sales.state.data : null;
  const H = hs.state.status === "ready" ? hs.state.data : null;
  const G = gail.state.status === "ready" ? gail.state.data : null;
  const C = cal.state.status === "ready" ? cal.state.data.items : null;

  const best = m?.campaigns.filter((c) => !isExcluded(c.name) && c.emailsSent >= MIN_BEST_CAMPAIGN_SENT).sort((a, b) => b.openRate - a.openRate)[0];
  const pending = L?.filter((l) => l.status === "Pending Review").length ?? 0;
  const approved = L?.filter((l) => l.status === "Approved").length ?? 0;
  const topClient = S ? S.clients.find((c) => !c.internal && c.fees > 0) ?? null : null;

  // Smart insights: built only from sources that loaded
  const insights: { icon: string; tag: string; body: React.ReactNode }[] = [];
  if (m && m.campaigns.length) {
    const latest = [...m.campaigns].sort((a, b) => b.date.localeCompare(a.date))[0];
    const d = latest.openRate - m.avgOpenRate;
    const all = BENCHMARKS.find((b) => b.industry === "All Users")!;
    const dd = m.avgOpenRate - all.open;
    insights.push({ icon: "✉️", tag: "Mailchimp", body: <><b>{fmtInt(m.subscribers)}</b> subscribers with an average open rate of <b>{fmtPct(m.avgOpenRate)}</b> and click rate of <b>{fmtPct(m.avgClickRate)}</b>. Your latest campaign opened at <b>{fmtPct(latest.openRate)}</b> ({Math.abs(d).toFixed(2)} pts {d >= 0 ? "above" : "below"} average). Overall average is {Math.abs(dd).toFixed(2)} pts {dd >= 0 ? "above" : "below"} the Mailchimp all-users benchmark.</> });
  }
  if (H) insights.push({ icon: "🧩", tag: "HubSpot", body: <><b>{fmtInt(H.companies)}</b> companies are loaded in CRM with <b>{fmtInt(H.contacts)}</b> contacts.</> });
  if (S) insights.push({ icon: "💰", tag: "Revenue", body: <><b>{fmtMoney(S.summary.fees)}</b> in fees earned from <b>{fmtHours(S.summary.workedHours)}</b> worked hours this year, or <b>{fmtMoney(S.summary.earnedPerWorkedHour)}</b> per hour. Only <b>{fmtPct(S.summary.utilization)}</b> of worked hours were billable; <b>{fmtHours(S.summary.internalHours)}</b> went to Cowley&apos;s own work. See Performance for weekly, monthly and quarterly detail.</> });
  if (L) insights.push({ icon: "🎯", tag: "Leads", body: <><b>{fmtInt(pending)}</b> leads are pending review, <b>{fmtInt(approved)}</b> are approved, and <b>{fmtInt(L.filter((l) => l.rating.toLowerCase() === "hot").length)}</b> are rated Hot.</> });
  if (G) {
    const open = G.items.filter((i) => isOpenStatus(i.status));
    const late = open.filter((i) => i.due && i.due < G.today).length;
    insights.push({ icon: "✅", tag: "Denver's Tasks", body: open.length ? <><b>{plural(open.length, "task")}</b> {open.length === 1 ? "is" : "are"} open{late ? <>, <b>{late}</b> overdue</> : ""}.</> : <>No open tasks.</> });
  }
  if (C) {
    const n = C.filter((i) => i.status === "Pending Review").length;
    if (n) insights.push({ icon: "📅", tag: "Campaign Calendar", body: <><b>{plural(n, "campaign")}</b> in the Campaign Calendar {n === 1 ? "is" : "are"} awaiting review.</> });
  }
  const loading = [mc, leads, sales, gail, cal, hs].some((x) => x.state.status === "loading");
  const failed = [mc, leads, sales, gail, cal, hs].some((x) => x.state.status === "error");

  return (
    <>
      <div className="panel hero">
        <div className="hero-top">
          <div>
            <div className="kicker">Executive Dashboard</div>
            <div className="hero-title">A visual snapshot of Cowley&apos;s marketing, pipeline, and revenue performance.</div>
            <div className="hero-sub">See the health of the newsletter audience, CRM, lead review queue, and revenue drivers in one overview built for quick scanning.</div>
          </div>
          <div className="badges">
            <div className="hbadge"><div className="hbadge-lbl">Audience</div><div className="hbadge-val">{m ? `${fmtInt(m.subscribers)} subscribers` : "—"}</div></div>
            <div className="hbadge"><div className="hbadge-lbl">Pipeline</div><div className="hbadge-val">{L ? `${fmtInt(pending)} pending review` : "—"}</div></div>
          </div>
        </div>
      </div>

      <div className="grid4">
        <StatCard icon="👥" label="Total Subscribers" api={mc} pick={(d) => fmtInt(d.subscribers)} note={(d) => d.audience} />
        <StatCard icon="💵" label="Fees Earned" api={sales} pick={(d) => fmtMoney(d.summary.fees)} note={(d) => `Function Fox, ${fmtDate(d.meta.dataFrom)} to ${fmtDate(d.meta.dataTo)}`} />
        <StatCard icon="📝" label="Leads Pending" api={leads} pick={(d) => fmtInt(d.leads.filter((l) => l.status === "Pending Review").length)} note={() => "Awaiting Gail's review"} />
        <StatCard icon="✅" label="Leads Approved" api={leads} pick={(d) => fmtInt(d.leads.filter((l) => l.status === "Approved").length)} note={(d) => `${fmtInt(d.leads.filter((l) => l.status === "Not Approved").length)} not approved`} />
      </div>
      <div className="grid4">
        <StatCard icon="📬" label="Avg Open Rate" api={mc} pick={(d) => fmtPct(d.avgOpenRate)} note={() => "All campaigns"}
          spark={(d) => <Sparkline data={[...d.campaigns].sort((a, b) => a.date.localeCompare(b.date)).map((c) => c.openRate)} color="#5a9fa9" />} />
        <StatCard icon="🖱️" label="Avg Click Rate" api={mc} pick={(d) => fmtPct(d.avgClickRate)} note={() => "All campaigns"}
          spark={(d) => <Sparkline data={[...d.campaigns].sort((a, b) => a.date.localeCompare(b.date)).map((c) => c.clickRate)} color="#f27b5c" />} />
        <StatCard icon="🧩" label="HubSpot Companies" api={hs} pick={(d) => fmtInt(d.companies)} note={(d) => `${fmtInt(d.contacts)} contacts`} />
        <StatCard icon="⏱️" label="Hours Worked" api={sales} pick={(d) => `${fmtHours(d.summary.workedHours)} hrs`} note={(d) => `${fmtPct(d.summary.utilization)} billable, ${fmtMoney(d.summary.earnedPerWorkedHour)} earned per hour`} />
      </div>

      <ProposalsPanel />

      <div className="two-col">
        <div className="panel">
          <div className="sec-h" style={{ margin: "0 0 12px" }}><h2>Smart Insights</h2></div>
          <div className="ins-list">
            {loading && insights.length === 0 && <p role="status" className="hint">Loading insights…</p>}
            {!loading && insights.length === 0 && <p className="hint">No insights are available right now.</p>}
            {insights.map((i) => (
              <div key={i.tag} className="ins-card"><div className="ins-ic" aria-hidden>{i.icon}</div><div className="ins-copy"><span className="ins-tag">{i.tag}</span>{i.body}</div></div>
            ))}
            {failed && !loading && <p className="hint">Some insights are unavailable because a data source did not load.</p>}
          </div>
        </div>
        <div className="panel">
          <div className="sec-h" style={{ margin: "0 0 12px" }}><h2>Key Highlights</h2><span className="hint">Top items at a glance</span></div>
          <div className="high-list">
            {best && <div className="high-item"><div className="high-lbl">Best Campaign</div><div className="high-main">{best.name}</div><div className="high-sub">{fmtDate(best.date)} · {fmtPct(best.openRate)} open rate · {fmtInt(best.clicks)} clicks</div></div>}
            {topClient && <div className="high-item"><div className="high-lbl">Top Revenue Customer</div><div className="high-main">{topClient.name}</div><div className="high-sub">{fmtMoney(topClient.fees)} in fees, {fmtHours(topClient.hours)} hours</div></div>}
            {L && <div className="high-item"><div className="high-lbl">Lead Review Queue</div><div className="high-main"><span className="chip">{fmtInt(pending)} pending</span><span className="chip">{fmtInt(approved)} approved</span></div><div className="high-sub">Review pending leads first, then move approved leads into outreach.</div></div>}
            {S && <div className="high-item"><div className="high-lbl">Function Fox Summary</div><div className="high-main">{fmtHours(S.summary.hours)} hours logged</div><div className="high-sub">{fmtMoney(S.summary.fees)} in fees across {fmtInt(S.summary.billingClients)} billed clients.</div></div>}
            {!best && !topClient && !L && !S && <p className="hint">{loading ? "Loading…" : "No highlights available."}</p>}
          </div>
        </div>
      </div>
    </>
  );
}

/** Open proposals that are being worked on, nearest deadline first. */
function ProposalsPanel() {
  const api = useApi<{ items: Proposal[]; today: string }>("/api/proposals", "Proposals");
  const s = api.state;
  const open = s.status === "ready" ? s.data.items.filter((p) => isOpenProposal(p.status)) : [];
  const active = open.filter((p) => p.status !== "Check status").sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  const unconfirmed = open.length - active.length;
  return (
    <div className="panel" style={{ marginBottom: 14, overflow: "auto" }}>
      <div className="sec-h" style={{ margin: "0 0 12px" }}>
        <h2>Proposals</h2>
        <Link className="hint" href="/proposals">See all details →</Link>
      </div>
      {s.status === "loading" && <p role="status" className="hint">Loading proposals…</p>}
      {s.status === "error" && <p role="alert" className="card-err">Unable to load proposals. <button onClick={api.retry}>Retry</button></p>}
      {s.status === "ready" && (
        <>
          <table className="stable" style={{ width: "100%", minWidth: 640 }}>
            <thead><tr><th>Proposal</th><th>Due</th><th>Budget / value</th><th>Status</th><th>Waiting on</th></tr></thead>
            <tbody>
              {active.length === 0 && <tr><td colSpan={5} className="empty">No active proposals.</td></tr>}
              {active.map((p) => {
                const d = p.due ? daysUntil(p.due, s.data.today) : null;
                return (
                  <tr key={p.row} style={{ verticalAlign: "top" }}>
                    <td><b>{p.name}</b><div className="hint">{p.client}</div></td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {p.due ? fmtDate(p.due) : "No date"}
                      {d !== null && p.status !== "Sent" && <div><span className={`badge ${d < 0 ? "cl-bad" : d <= 14 ? "cl-warn" : "pr-ok"}`}>{d < 0 ? "Date passed" : plural(d, "day") + " left"}</span></div>}
                    </td>
                    <td style={{ maxWidth: 220 }}>{p.value || "Not known"}</td>
                    <td><span className="chip">{p.status}</span></td>
                    <td style={{ maxWidth: 320 }}><div className="pr-clamp">{p.waiting || "–"}</div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {unconfirmed > 0 && <p className="hint" style={{ margin: "8px 0 0" }}>{plural(unconfirmed, "other proposal")} need their status confirmed.</p>}
        </>
      )}
    </div>
  );
}
