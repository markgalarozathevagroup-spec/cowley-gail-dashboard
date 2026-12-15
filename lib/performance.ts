import { INTERNAL_CLIENT_PATTERN, STANDARD_RATE } from "./constants";
import { toIsoDate } from "./formatters";
import type {
  ClientRow, ClientStatus, Entry, QuickBooksCompare, QuickBooksData, RevenueClient, RevenueGroup, RevenueSplit, Gran, Insight, Metrics, NoteItem, PerformanceData, PeriodInfo, TeamRow, TrendPoint, WorkRow,
} from "./perfTypes";

/* ---------- parsing ---------- */

const num = (v: unknown) => {
  const n = parseFloat(String(v ?? "").replace(/[$,\s]/g, ""));
  return Number.isNaN(n) ? 0 : n;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const money0 = (n: number) => `${n < 0 ? "-" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
const hrs1 = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 1 })} hrs`;
const pct1 = (n: number) => `${n.toFixed(1)}%`;

export function cleanClient(raw: string): string {
  return INTERNAL_CLIENT_PATTERN.test(raw) ? "Cowley Associates (internal)" : raw.replace(/^\d+-\s*/, "").trim();
}

/** Group the free-text FunctionFox "Task" into a small set of work categories. */
export function workCategory(task: string): string {
  const t = task.toLowerCase();
  if (!t.trim()) return "Other";
  if (/time off/.test(t)) return "Time Off";
  if (/housekeeping/.test(t)) return "Housekeeping (internal)";
  if (/accounting/.test(t)) return "Accounting (internal)";
  if (/internal meeting/.test(t)) return "Internal Meetings";
  if (/marketing \(in-house\)/.test(t)) return "In-house Marketing";
  if (/account svc|project mgmt|account serv/.test(t)) return "Account Management";
  if (/web.*revision|website revision/.test(t)) return "Website Revisions";
  if (/web/.test(t)) return "Website Development & Services";
  if (/digital/.test(t)) return "Digital Marketing";
  if (/res[ea]+rch/.test(t)) return "Research";
  if (/creative/.test(t)) return "Creative & Design";
  if (/copywrit|content/.test(t)) return "Content & Copywriting";
  if (/social/.test(t)) return "Social Media";
  if (/meeting|presentation|call|appointment/.test(t)) return "Meetings & Calls";
  if (/proposal/.test(t)) return "Proposals & New Business";
  if (/training/.test(t)) return "Training";
  return "Other";
}

export interface ParsedSheet {
  entries: Entry[];
  skippedRows: number;
  sheetTotals: { entries: number; hours: number; fees: number } | null;
}

const COLS = {
  date: "timesheet date",
  client: "client",
  project: "project",
  task: "task",
  person: "personnel",
  hours: "hours",
  note: "timesheet description",
  billable: "task billable",
  fees: "task actual fees",
} as const;

/** Parse the "Function Fox Hours" tab. Columns are located by header name. */
export function parseTimesheets(rows: string[][]): ParsedSheet {
  const header = (rows[0] ?? []).map((h) => String(h).trim().toLowerCase());
  const idx = {} as Record<keyof typeof COLS, number>;
  for (const k of Object.keys(COLS) as (keyof typeof COLS)[]) {
    idx[k] = header.indexOf(COLS[k]);
    if (idx[k] < 0) throw new Error(`The Function Fox Hours tab is missing the "${COLS[k]}" column.`);
  }
  const entries: Entry[] = [];
  let skippedRows = 0;
  let sheetTotals: ParsedSheet["sheetTotals"] = null;
  for (const r of rows.slice(1)) {
    if (!r || r.every((c) => !String(c ?? "").trim())) continue;
    const first = String(r[idx.date] ?? "").trim();
    const total = first.match(/^total\s*\(\s*([\d,]+)\s*rows?\s*\)/i);
    if (total) {
      sheetTotals = { entries: num(total[1]), hours: num(r[idx.hours]), fees: num(r[idx.fees]) };
      continue;
    }
    const date = toIsoDate(first);
    if (!date) { skippedRows++; continue; }
    const rawClient = String(r[idx.client] ?? "").trim();
    const task = String(r[idx.task] ?? "").trim();
    const category = workCategory(task);
    entries.push({
      date,
      client: cleanClient(rawClient),
      project: String(r[idx.project] ?? "").trim(),
      task,
      category,
      person: String(r[idx.person] ?? "").trim() || "Unassigned",
      hours: num(r[idx.hours]),
      note: String(r[idx.note] ?? "").replace(/\s+/g, " ").trim(),
      billable: /^y/i.test(String(r[idx.billable] ?? "").trim()),
      fees: num(r[idx.fees]),
      internal: INTERNAL_CLIENT_PATTERN.test(rawClient),
      timeOff: category === "Time Off",
    });
  }
  return { entries, skippedRows, sheetTotals };
}

/* ---------- periods ---------- */

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const utc = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DAY = 86400000;
const short = (iso: string) => `${MON[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;

export function periodOf(gran: Gran, iso: string): Omit<PeriodInfo, "inProgress"> {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  if (gran === "week") {
    const ms = utc(iso);
    const start = isoOf(ms - new Date(ms).getUTCDay() * DAY); // FunctionFox weeks run Sunday to Saturday
    const end = isoOf(utc(start) + 6 * DAY);
    const sameMonth = start.slice(0, 7) === end.slice(0, 7);
    return { key: start, start, end, label: `${short(start)} – ${sameMonth ? Number(end.slice(8, 10)) : short(end)}, ${end.slice(0, 4)}` };
  }
  if (gran === "month") {
    const start = `${y}-${String(m).padStart(2, "0")}-01`;
    const end = isoOf(Date.UTC(y, m, 0));
    return { key: start.slice(0, 7), start, end, label: `${MON[m - 1]} ${y}` };
  }
  if (gran === "quarter") {
    const q = Math.floor((m - 1) / 3);
    const start = `${y}-${String(q * 3 + 1).padStart(2, "0")}-01`;
    const end = isoOf(Date.UTC(y, q * 3 + 3, 0));
    return { key: `${y}-Q${q + 1}`, start, end, label: `Q${q + 1} ${y}` };
  }
  return { key: String(y), start: `${y}-01-01`, end: `${y}-12-31`, label: String(y) };
}

interface Bucket extends PeriodInfo { entries: Entry[] }

export function buildPeriods(entries: Entry[], gran: Gran, dataTo: string): Bucket[] {
  const map = new Map<string, Bucket>();
  for (const e of entries) {
    const p = periodOf(gran, e.date);
    let b = map.get(p.key);
    if (!b) { b = { ...p, inProgress: p.end > dataTo, entries: [] }; map.set(p.key, b); }
    b.entries.push(e);
  }
  return [...map.values()].sort((a, b) => a.start.localeCompare(b.start));
}

/** The entries of one period (used by the activity log). */
export function entriesForPeriod(entries: Entry[], gran: Gran, key: string): Entry[] {
  return entries.filter((e) => periodOf(gran, e.date).key === key);
}

/* ---------- metrics ---------- */

export function compute(es: Entry[]): Metrics {
  let hours = 0, timeOff = 0, billable = 0, billed = 0, internal = 0, notBilled = 0, writeH = 0, writeN = 0, fees = 0, noteless = 0;
  const active = new Set<string>();
  const billing = new Set<string>();
  for (const e of es) {
    hours += e.hours;
    fees += e.fees;
    if (!e.note) noteless++;
    if (e.billable && !e.timeOff) billable += e.hours;
    if (e.timeOff) timeOff += e.hours;
    else if (e.fees > 0) billed += e.hours;
    else if (e.internal) internal += e.hours;
    else {
      notBilled += e.hours;
      if (e.billable && e.hours > 0) { writeH += e.hours; writeN++; }
    }
    if (!e.internal && !e.timeOff) active.add(e.client);
    if (!e.internal && e.fees > 0) billing.add(e.client);
  }
  const worked = hours - timeOff;
  return {
    entries: es.length,
    hours: r2(hours),
    timeOffHours: r2(timeOff),
    workedHours: r2(worked),
    billableHours: r2(billable),
    billedHours: r2(billed),
    internalHours: r2(internal),
    notBilledHours: r2(notBilled),
    writeOffHours: r2(writeH),
    writeOffEntries: writeN,
    fees: r2(fees),
    activeClients: active.size,
    billingClients: billing.size,
    utilization: worked > 0 ? r2((billable / worked) * 100) : 0,
    earnedPerWorkedHour: worked > 0 ? r2(fees / worked) : 0,
    realizedRate: billable > 0 ? r2(fees / billable) : 0,
    notBilledValue: r2(notBilled * STANDARD_RATE),
    noteless,
  };
}

const groupBy = <T,>(xs: T[], key: (x: T) => string) => {
  const m = new Map<string, T[]>();
  for (const x of xs) { const k = key(x); const a = m.get(k); if (a) a.push(x); else m.set(k, [x]); }
  return m;
};

const trunc = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function latestNotes(es: Entry[], n: number, withClient: boolean): NoteItem[] {
  return es
    .filter((e) => e.note)
    .sort((a, b) => b.date.localeCompare(a.date) || b.hours - a.hours)
    .slice(0, n)
    .map((e) => ({ date: e.date, ...(withClient ? { client: e.client } : {}), task: e.task, person: e.person, hours: r2(e.hours), note: trunc(e.note, 240) }));
}

/* ---------- breakdowns ---------- */

function clientRows(es: Entry[], prevEs: Entry[] | null): ClientRow[] {
  const prevFees = new Map<string, number>();
  if (prevEs) for (const [k, v] of groupBy(prevEs, (e) => e.client)) prevFees.set(k, v.reduce((s, e) => s + e.fees, 0));
  const totalFees = es.reduce((s, e) => s + e.fees, 0);
  const rows: ClientRow[] = [];
  for (const [name, list] of groupBy(es, (e) => e.client)) {
    const m = compute(list);
    const mix = new Map<string, number>();
    for (const e of list) mix.set(e.category, (mix.get(e.category) ?? 0) + e.hours);
    rows.push({
      name,
      internal: list[0].internal,
      hours: m.hours,
      billedHours: m.billedHours,
      notBilledHours: m.notBilledHours,
      fees: m.fees,
      share: totalFees > 0 ? r2((m.fees / totalFees) * 100) : 0,
      prevFees: prevEs ? r2(prevFees.get(name) ?? 0) : null,
      work: [...mix.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([category, h]) => ({ category, hours: r2(h) })),
      notes: latestNotes(list, 5, false),
    });
  }
  return rows.sort((a, b) => b.fees - a.fees || b.hours - a.hours);
}

function teamRows(es: Entry[]): TeamRow[] {
  return [...groupBy(es, (e) => e.person)].map(([person, list]) => {
    const m = compute(list);
    return { person, hours: m.hours, workedHours: m.workedHours, billableHours: m.billableHours, fees: m.fees, utilization: m.utilization, internalHours: m.internalHours, notBilledHours: m.notBilledHours, timeOffHours: m.timeOffHours };
  }).sort((a, b) => b.hours - a.hours);
}

function workRows(es: Entry[]): WorkRow[] {
  return [...groupBy(es, (e) => e.category)].map(([category, list]) => ({
    category,
    hours: r2(list.reduce((s, e) => s + e.hours, 0)),
    fees: r2(list.reduce((s, e) => s + e.fees, 0)),
    entries: list.length,
    clients: new Set(list.filter((e) => !e.internal).map((e) => e.client)).size,
    internalHours: r2(list.filter((e) => e.internal).reduce((s, e) => s + e.hours, 0)),
    notes: latestNotes(list, 4, true),
  })).sort((a, b) => b.hours - a.hours);
}

/* ---------- insights ---------- */

const change = (now: number, before: number) => (before ? ((now - before) / before) * 100 : null);

function buildInsights(p: { S: Metrics; P: Metrics | null; Y: Metrics; clients: ClientRow[]; quiet: { name: string; fees: number }[]; label: string; prevLabel: string | null; inProgress: boolean; skipped: number }): Insight[] {
  const { S, P, Y, clients, label, prevLabel, inProgress } = p;
  const out: Insight[] = [];
  if (inProgress) {
    out.push({ tone: "info", title: `${label} is still in progress`, detail: "Numbers cover only the days logged so far, so they are not compared with the previous period." });
  }
  if (P && !inProgress && prevLabel) {
    const d = change(S.fees, P.fees);
    if (d !== null) {
      out.push({
        tone: d >= 2 ? "good" : d <= -2 ? "warn" : "info",
        title: d >= 2 ? "Fees earned are up" : d <= -2 ? "Fees earned are down" : "Fees earned are flat",
        detail: `${money0(S.fees)} earned in ${label} versus ${money0(P.fees)} in ${prevLabel} (${d >= 0 ? "+" : ""}${d.toFixed(1)}%). Hours worked moved from ${hrs1(P.workedHours)} to ${hrs1(S.workedHours)}.`,
      });
    }
  }
  if (S.workedHours > 0) {
    out.push({
      tone: "info",
      title: `Each worked hour earned ${money0(S.earnedPerWorkedHour)}`,
      detail: `Billable work is charged at about ${money0(S.realizedRate)}/hr, but only ${pct1(S.utilization)} of worked hours were billable. This is your break-even point: if the average cost of an hour of staff time is above ${money0(S.earnedPerWorkedHour)}, ${label} lost money. Enter your cost per hour above to see profit or loss.`,
    });
    const du = S.utilization - Y.utilization;
    if (Math.abs(du) >= 3) {
      out.push({
        tone: du > 0 ? "good" : "warn",
        title: du > 0 ? "Utilization is above the year average" : "Utilization is below the year average",
        detail: `${pct1(S.utilization)} of worked hours were billable in ${label}, against ${pct1(Y.utilization)} for the year to date.`,
      });
    }
  }
  const ext = clients.filter((c) => !c.internal && c.fees > 0);
  if (ext.length >= 3 && S.fees > 0) {
    const top3 = ext.slice(0, 3);
    const share = top3.reduce((s, c) => s + c.fees, 0) / S.fees * 100;
    if (share >= 45) {
      out.push({ tone: share >= 65 ? "warn" : "info", title: `Top 3 clients are ${share.toFixed(0)}% of fees`, detail: `${top3.map((c) => `${c.name} (${money0(c.fees)})`).join(", ")}. Revenue depends heavily on a few accounts.` });
    }
  }
  if (S.notBilledHours > 0) {
    const worst = clients.filter((c) => !c.internal && c.notBilledHours > 0).sort((a, b) => b.notBilledHours - a.notBilledHours).slice(0, 3);
    out.push({
      tone: S.notBilledValue > S.fees * 0.1 ? "warn" : "info",
      title: `${hrs1(S.notBilledHours)} of client time earned nothing`,
      detail: `Worth about ${money0(S.notBilledValue)} at the ${money0(STANDARD_RATE)}/hr standard rate.${worst.length ? ` Most: ${worst.map((c) => `${c.name} (${hrs1(c.notBilledHours)})`).join(", ")}.` : ""}`,
    });
  }
  if (S.writeOffEntries > 0) {
    out.push({ tone: "warn", title: `${S.writeOffEntries} billable ${S.writeOffEntries === 1 ? "entry has" : "entries have"} $0 fees`, detail: `${hrs1(S.writeOffHours)} marked billable were recorded with no fees (about ${money0(S.writeOffHours * STANDARD_RATE)} at standard rate). These may be write-offs or missing rates.` });
  }
  if (p.quiet.length && prevLabel) {
    const shown = p.quiet.slice(0, 5);
    out.push({
      tone: "warn",
      title: `${p.quiet.length} client${p.quiet.length === 1 ? "" : "s"} billed in ${prevLabel} but earned nothing in ${label}`,
      detail: `${shown.map((c) => `${c.name} (${money0(c.fees)})`).join(", ")}${p.quiet.length > shown.length ? `, and ${p.quiet.length - shown.length} more` : ""}.`,
    });
  }
  if (S.internalHours > 0 && S.workedHours > 0) {
    const share = (S.internalHours / S.workedHours) * 100;
    out.push({
      tone: share >= 40 ? "warn" : "info",
      title: `${pct1(share)} of worked time was internal`,
      detail: `${hrs1(S.internalHours)} went to Cowley's own work (housekeeping, accounting, internal meetings, in-house marketing) and earned no fees. At the ${money0(STANDARD_RATE)}/hr standard rate that time is worth about ${money0(S.internalHours * STANDARD_RATE)}.`,
    });
  }
  if (S.entries > 0 && S.noteless / S.entries > 0.1) {
    out.push({ tone: "info", title: `${S.noteless} of ${S.entries} entries (${pct1((S.noteless / S.entries) * 100)}) have no note`, detail: "Work performed can only be described from the Task name for those hours. Notes on timesheets make this view more useful." });
  }
  if (p.skipped > 0) {
    out.push({ tone: "warn", title: `${p.skipped} sheet rows were skipped`, detail: "Rows without a valid date are ignored. Check the Function Fox Hours tab." });
  }
  return out;
}

/* ---------- main ---------- */

export function resolvePeriod(buckets: Bucket[], requested?: string): { idx: number } | null {
  if (!buckets.length) return null;
  if (requested) {
    const i = buckets.findIndex((b) => b.key === requested);
    return i < 0 ? null : { idx: i };
  }
  for (let i = buckets.length - 1; i >= 0; i--) if (!buckets[i].inProgress) return { idx: i };
  return { idx: buckets.length - 1 };
}

/* ---------- QuickBooks ---------- */

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

/** Parse the "Sales by Customer Summary" tab: a title row with the date range, then Customer / Total rows. */
export function parseQuickBooks(rows: string[][]): QuickBooksData {
  const num = (v: unknown) => parseFloat(String(v ?? "").replace(/[$,\s]/g, "")) || 0;
  const label = String(rows[0]?.[1] ?? "").trim();
  const m = label.match(/([A-Za-z]{3})\w*\s+(\d{1,2})\s*-\s*([A-Za-z]{3})\w*\s+(\d{1,2}),\s*(\d{4})/);
  if (!m) throw new Error("The QuickBooks tab has no date range in its header.");
  const y = m[5];
  const from = `${y}-${MONTHS[m[1].toLowerCase()] ?? "01"}-${m[2].padStart(2, "0")}`;
  const to = `${y}-${MONTHS[m[3].toLowerCase()] ?? "12"}-${m[4].padStart(2, "0")}`;
  const clients = rows.slice(1).filter((r) => r[0] && !/^total/i.test(String(r[0]).trim())).map((r) => ({ name: String(r[0]).trim(), amount: r2(num(r[1])) }));
  return { label, from, to, total: r2(clients.reduce((s, c) => s + c.amount, 0)), clients };
}

const ALIASES: Record<string, string> = { rms: "researchmarketingstrategies", youngfranklintactair: "yftactair" };
/** Name key that matches the spelling differences between QuickBooks and Function Fox. */
export function clientKey(raw: string): string {
  const k = raw.toLowerCase().replace(/&/g, "and").replace(/^\d+-/, "").replace(/\bsaint\b/g, "st").replace(/\bthe\b/g, "").replace(/\b(community|ctr|center|residential|services|and)\b/g, "").replace(/[^a-z0-9]/g, "").replace(/(inc|llc|pc|co|corp|llp)$/g, "");
  return ALIASES[k] ?? k;
}

function quickBooksCompare(entries: Entry[], qb: QuickBooksData): QuickBooksCompare {
  const ff = new Map<string, { name: string; fees: number }>();
  for (const e of entries) {
    if (e.internal || e.date > qb.to) continue;
    const k = clientKey(e.client);
    const o = ff.get(k) ?? { name: e.client, fees: 0 };
    o.fees += e.fees;
    ff.set(k, o);
  }
  const rows: QuickBooksCompare["rows"] = [];
  let qbOnlyN = 0, qbOnlyAmt = 0;
  const seen = new Set<string>();
  for (const c of qb.clients) {
    const k = clientKey(c.name);
    const f = ff.get(k);
    if (!f) { qbOnlyN++; qbOnlyAmt += c.amount; continue; }
    if (seen.has(k)) { const r = rows.find((x) => clientKey(x.name) === k); if (r) { r.invoiced = r2(r.invoiced + c.amount); r.gap = r2(r.invoiced - r.ffFees); } continue; }
    seen.add(k);
    rows.push({ name: f.name, invoiced: c.amount, ffFees: r2(f.fees), gap: r2(c.amount - f.fees) });
  }
  let ffOnlyN = 0, ffOnlyAmt = 0, ffTotal = 0;
  for (const [k, f] of ff) { ffTotal += f.fees; if (!seen.has(k) && f.fees > 0) { ffOnlyN++; ffOnlyAmt += f.fees; } }
  rows.sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
  return {
    label: qb.label, from: qb.from, to: qb.to, invoiced: qb.total, ffFees: r2(ffTotal), gap: r2(qb.total - ffTotal),
    qbOnly: { clients: qbOnlyN, amount: r2(qbOnlyAmt) }, ffOnly: { clients: ffOnlyN, amount: r2(ffOnlyAmt) }, rows,
  };
}

/* ---------- client status ---------- */

export const CURRENT_DAYS = 60;
export const LOST_DAYS = 90;
export const NEW_AFTER = "2026-02-01"; // first time logged after January
export const NEW_DAYS = 183; // a new client graduates to Current about 6 months after first time logged

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/**
 * Status of every client as of the latest timesheet date.
 *  - Lost: no time logged in 90+ days.
 *  - Slowing: last logged 61 to 90 days ago (not yet lost).
 *  - New business: active in the last 60 days, first time logged after January (no 2024/2025
 *    project codes) and within the last ~6 months. After that it becomes Current.
 *  - Current: active in the last 60 days.
 * Status moves on its own: New -> Current after 6 months, and any client -> Slowing -> Lost
 * if work stops (and back to Current/New as soon as time is logged again).
 */
function revenueSplit(entries: Entry[], cur: Bucket, qb: QuickBooksData | null): RevenueSplit {
  const asOf = entries.reduce((m, e) => (e.date > m ? e.date : m), "0000-00-00");
  type Acc = { first: string; last: string; fees: number; periodFees: number; oldCode: boolean };
  const by = new Map<string, Acc>();
  for (const e of entries) {
    if (e.internal) continue;
    const a = by.get(e.client) ?? { first: "9999-99-99", last: "0000-00-00", fees: 0, periodFees: 0, oldCode: false };
    if (e.hours > 0 && !e.timeOff) { if (e.date < a.first) a.first = e.date; if (e.date > a.last) a.last = e.date; }
    a.fees += e.fees;
    if (/2024|2025/.test(e.project)) a.oldCode = true;
    by.set(e.client, a);
  }
  for (const e of cur.entries) if (!e.internal) { const a = by.get(e.client); if (a) a.periodFees += e.fees; }
  const qbByKey = new Map<string, number>();
  if (qb) for (const c of qb.clients) qbByKey.set(clientKey(c.name), (qbByKey.get(clientKey(c.name)) ?? 0) + c.amount);
  const groups: Record<ClientStatus, RevenueClient[]> = { current: [], newBusiness: [], slowing: [], lost: [] };
  for (const [name, a] of by) {
    if (a.last === "0000-00-00") continue; // no client time at all
    const daysSince = dayDiff(a.last, asOf);
    const status: ClientStatus = daysSince > LOST_DAYS ? "lost" : daysSince > CURRENT_DAYS ? "slowing" : a.first >= NEW_AFTER && !a.oldCode && dayDiff(a.first, asOf) <= NEW_DAYS ? "newBusiness" : "current";
    const inv = qbByKey.get(clientKey(name));
    groups[status].push({ name, status, firstLogged: a.first, lastLogged: a.last, daysSince, fees: r2(a.fees), periodFees: r2(a.periodFees), invoiced: qb ? (inv === undefined ? null : r2(inv)) : null });
  }
  const group = (rows: RevenueClient[], lostSort = false): RevenueGroup => {
    rows.sort((x, y) => y.fees - x.fees || (lostSort ? x.daysSince - y.daysSince : 0));
    return {
      clients: rows.length,
      fees: r2(rows.reduce((s, r) => s + r.fees, 0)),
      periodFees: r2(rows.reduce((s, r) => s + r.periodFees, 0)),
      invoiced: qb ? r2(rows.reduce((s, r) => s + (r.invoiced ?? 0), 0)) : null,
      rows,
    };
  };
  return { asOf, current: group(groups.current), newBusiness: group(groups.newBusiness), slowing: group(groups.slowing), lost: group(groups.lost, true), rules: { currentDays: CURRENT_DAYS, lostDays: LOST_DAYS, newAfter: NEW_AFTER, newDays: NEW_DAYS } };
}

const TREND_MAX: Record<Gran, number> = { week: 26, month: 24, quarter: 12, year: 10 };

export function buildPerformance(parsed: ParsedSheet, gran: Gran, requested?: string, qb: QuickBooksData | null = null): PerformanceData {
  const { entries } = parsed;
  if (!entries.length) throw new Error("The Function Fox Hours tab has no timesheet entries.");
  const dates = entries.map((e) => e.date).sort();
  const dataFrom = dates[0];
  const dataTo = dates[dates.length - 1];
  const buckets = buildPeriods(entries, gran, dataTo);
  const sel = resolvePeriod(buckets, requested);
  if (!sel) throw new Error("That period has no timesheet entries.");
  const cur = buckets[sel.idx];
  const prevB = sel.idx > 0 ? buckets[sel.idx - 1] : null;
  const S = compute(cur.entries);
  const P = prevB ? compute(prevB.entries) : null;
  const Y = compute(entries);
  const comparePrev = prevB && !cur.inProgress ? prevB : null;
  const clients = clientRows(cur.entries, comparePrev ? comparePrev.entries : null);
  const nowFees = new Map<string, number>();
  for (const e of cur.entries) if (!e.internal) nowFees.set(e.client, (nowFees.get(e.client) ?? 0) + e.fees);
  const quiet: { name: string; fees: number }[] = [];
  if (comparePrev) {
    for (const [name, list] of groupBy(comparePrev.entries.filter((e) => !e.internal), (e) => e.client)) {
      const f = list.reduce((s, e) => s + e.fees, 0);
      if (f > 0 && !((nowFees.get(name) ?? 0) > 0)) quiet.push({ name, fees: r2(f) });
    }
    quiet.sort((a, b) => b.fees - a.fees);
  }
  const toTrend = (b: Bucket): TrendPoint => {
    const m = compute(b.entries);
    return { key: b.key, label: b.label, inProgress: b.inProgress, hours: m.hours, workedHours: m.workedHours, billableHours: m.billableHours, fees: m.fees, utilization: m.utilization, earnedPerWorkedHour: m.earnedPerWorkedHour };
  };
  const sums = compute(entries);
  const t = parsed.sheetTotals;
  const reconciled = t ? t.entries === entries.length && Math.abs(t.hours - sums.hours) < 0.05 && Math.abs(t.fees - sums.fees) < 0.5 : null;
  return {
    meta: {
      gran,
      period: { key: cur.key, label: cur.label, start: cur.start, end: cur.end, inProgress: cur.inProgress },
      prevLabel: prevB ? prevB.label : null,
      dataFrom,
      dataTo,
      entries: entries.length,
      skippedRows: parsed.skippedRows,
      reconciled,
      standardRate: STANDARD_RATE,
    },
    periods: buckets.map((b) => ({ key: b.key, label: b.label, start: b.start, end: b.end, inProgress: b.inProgress })),
    trend: buckets.slice(-TREND_MAX[gran]).map(toTrend),
    summary: S,
    prev: P,
    ytd: Y,
    clients,
    team: teamRows(cur.entries),
    work: workRows(cur.entries),
    revenue: revenueSplit(entries, cur, qb),
    quickbooks: qb ? quickBooksCompare(entries, qb) : null,
    insights: buildInsights({ S, P, Y, clients, quiet, label: cur.label, prevLabel: prevB ? prevB.label : null, inProgress: cur.inProgress, skipped: parsed.skippedRows }),
  };
}
