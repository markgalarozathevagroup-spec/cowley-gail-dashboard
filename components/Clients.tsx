"use client";

import { useState } from "react";
import type { ClientDirectory, ClientSite } from "@/lib/clientTypes";
import { fmtDate, fmtInt } from "@/lib/formatters";
import { useApi } from "@/lib/useApi";
import ErrorState from "./ErrorState";
import LoadingState from "./LoadingState";

type View = "Websites" | "Clients";
type Filter = "All" | "Care & Protection" | "SSL needs attention" | "Has audit" | "In development";
const FILTERS: Filter[] = ["All", "Care & Protection", "SSL needs attention", "Has audit", "In development"];

const matches = (s: ClientSite, f: Filter) =>
  f === "All" ? true : f === "Care & Protection" ? s.care : f === "Has audit" ? s.audits.length > 0 : f === "In development" ? s.status === "In Development" : s.ssl === "expired" || s.ssl === "soon" || s.ssl === "none";

export default function Clients() {
  const { state, retry } = useApi<ClientDirectory>("/api/clients", "Clients and websites", 30000);
  return (
    <section aria-label="Clients and websites">
      {state.status === "loading" && <LoadingState label="Loading the client manager…" cards={4} />}
      {state.status === "error" && <ErrorState message={`Unable to load clients and websites. ${state.error}`} onRetry={retry} />}
      {state.status === "ready" && <Body data={state.data} onRefresh={retry} />}
    </section>
  );
}

function Body({ data, onRefresh }: { data: ClientDirectory; onRefresh: () => void }) {
  const [view, setView] = useState<View>("Websites");
  const [filter, setFilter] = useState<Filter>("All");
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const has = (...values: string[]) => !needle || values.some((v) => v.toLowerCase().includes(needle));

  const sites = data.sites
    .filter((s) => matches(s, filter) && has(s.name, s.client, s.url, s.cms))
    .sort((a, b) => a.client.localeCompare(b.client) || a.name.localeCompare(b.name));
  const clients = data.clients
    .filter((c) => has(c.name, ...c.contacts.flatMap((p) => [p.name, p.email]), ...data.sites.filter((s) => s.clientId === c.id).map((s) => s.name)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const expired = data.sites.filter((s) => s.ssl === "expired").length;
  const soon = data.sites.filter((s) => s.ssl === "soon").length;
  const onPlan = data.clients.filter((c) => c.carePlan).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <div className="sec-h" style={{ marginTop: 0 }}>
        <h2 style={{ fontSize: 16 }}>Clients &amp; Websites</h2>
        <span className="hint">Read-only, from the Cowley client manager{data.updated ? ` · updated there ${fmtDate(data.updated)}` : ""}</span>
      </div>

      <div className="doc-cards" style={{ marginBottom: 12 }}>
        <div className="doc-card review"><div className="v">{fmtInt(data.clients.length)}</div><div className="l">Clients</div></div>
        <div className="doc-card done"><div className="v">{fmtInt(data.sites.length)}</div><div className="l">Websites</div></div>
        <div className={`doc-card ${expired ? "notapproved" : "none"}`}><div className="v">{fmtInt(expired)}</div><div className="l">SSL dates passed{soon ? ` · ${soon} due in 30 days` : ""}</div></div>
        <div className="doc-card needs"><div className="v">{fmtInt(data.sites.filter((s) => s.audits.length).length)}</div><div className="l">Websites with an audit</div></div>
      </div>

      <div className="panel" style={{ marginBottom: 12 }}>
        <div className="card-lbl">★ On Care &amp; Protection ({fmtInt(onPlan.length)})</div>
        {onPlan.length === 0 && <div className="card-sub">No clients are marked in the client manager.</div>}
        {onPlan.map((c) => (
          <div key={c.id} className="cl-line">
            <b>{c.name}</b> · {data.sites.filter((s) => s.clientId === c.id).map((s) => s.name).join(", ") || "no websites listed"}
            <span className="hint"> · {c.carePlan}</span>
          </div>
        ))}
      </div>

      <div className="pf-controls" style={{ marginBottom: 10 }}>
        <div className="seg" role="group" aria-label="View">
          {(["Websites", "Clients"] as View[]).map((v) => <button key={v} className={`seg-b${view === v ? " on" : ""}`} aria-pressed={view === v} onClick={() => setView(v)}>{v}</button>)}
        </div>
        {view === "Websites" && (
          <select className="pill-sel" style={{ marginLeft: 0 }} aria-label="Filter websites" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
            {FILTERS.map((f) => <option key={f} value={f}>{f === "All" ? "All websites" : f} ({data.sites.filter((s) => matches(s, f)).length})</option>)}
          </select>
        )}
        <input className="search" type="search" placeholder={view === "Websites" ? "Search website or client…" : "Search client, contact or site…"} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
        <span className="spacer" />
        <button className="mini-btn" style={{ marginTop: 0 }} onClick={onRefresh}>↻ Refresh</button>
      </div>

      {view === "Websites" ? (
        <div className="panel" style={{ overflow: "auto" }}>
          <table className="stable" style={{ width: "100%", minWidth: 680 }}>
            <thead><tr><th>Website</th><th>Client</th><th>Platform</th><th>Status</th><th>SSL expires</th><th>Launched</th><th>Audits</th></tr></thead>
            <tbody>
              {sites.length === 0 && <tr><td colSpan={7} className="empty">No websites match.</td></tr>}
              {sites.map((s) => (
                <tr key={s.id} style={{ verticalAlign: "top" }}>
                  <td style={{ fontWeight: 700 }}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.name} ↗</a> : s.name}{s.care && <div><span className="badge pr-ok">★ Care &amp; Protection</span></div>}</td>
                  <td>{s.client}</td>
                  <td>{s.cms || "–"}</td>
                  <td>{s.status || "–"}</td>
                  <td><Ssl site={s} /></td>
                  <td>{s.launched ? fmtDate(s.launched) : "–"}</td>
                  <td>{s.audits.length === 0 ? "–" : s.audits.map((a) => <div key={a.url}><a href={a.url} target="_blank" rel="noreferrer">PDF · {fmtDate(a.date)}</a></div>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="cl-grid">
          {clients.length === 0 && <p className="empty">No clients match.</p>}
          {clients.map((c) => {
            const own = data.sites.filter((s) => s.clientId === c.id);
            return (
              <div key={c.id} className="card">
                <div style={{ fontWeight: 800, color: "var(--gray900)" }}>{c.name}</div>
                {c.carePlan && <div><span className="badge pr-ok">★ {c.carePlan}</span></div>}
                {c.notes && <p className="card-sub">{c.notes}</p>}
                <div className="card-lbl" style={{ marginTop: 10 }}>Contacts</div>
                {c.contacts.length === 0 && <div className="card-sub">None listed</div>}
                {c.contacts.map((p) => (
                  <div key={p.id} className="cl-line" style={{ opacity: p.active ? 1 : 0.55 }}>
                    <b>{p.name || "Unnamed"}</b>{p.primary ? <span className="chip" style={{ marginLeft: 6 }}>Primary</span> : null}{p.active ? null : " (inactive)"}
                    {p.email && <div><a href={`mailto:${p.email}`}>{p.email}</a></div>}
                    {p.notes && <div className="card-sub">{p.notes}</div>}
                  </div>
                ))}
                <div className="card-lbl" style={{ marginTop: 10 }}>Websites</div>
                {own.length === 0 && <div className="card-sub">None listed</div>}
                {own.map((s) => <div key={s.id} className="cl-line">{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.name} ↗</a> : s.name}</div>)}
              </div>
            );
          })}
        </div>
      )}
      <p className="hint" style={{ margin: "8px 2px 0" }}>
        To change anything here, edit it in the client manager. Server details are left out of this dashboard on purpose. Audit PDFs ask for the client manager login.
        {data.auditsAvailable ? "" : " The audit list could not be loaded right now."}
      </p>
    </>
  );
}

function Ssl({ site }: { site: ClientSite }) {
  if (site.ssl === "none") return <span className="badge cl-bad">No SSL</span>;
  if (site.ssl === "unknown") return <>–</>;
  return (
    <>
      {fmtDate(site.sslExpires)}
      {site.ssl === "expired" && <div><span className="badge cl-bad">Date passed</span></div>}
      {site.ssl === "soon" && <div><span className="badge cl-warn">Due soon</span></div>}
    </>
  );
}
