export type Gran = "week" | "month" | "quarter" | "year";
export const GRANS: Gran[] = ["week", "month", "quarter", "year"];

/** One FunctionFox timesheet entry (one row of the "Function Fox Hours" tab). */
export interface Entry {
  date: string; // YYYY-MM-DD
  client: string; // cleaned display name
  project: string;
  task: string;
  category: string; // normalised work category
  person: string;
  hours: number;
  note: string;
  billable: boolean; // "Task Billable" = Yes
  fees: number; // "Task Actual Fees"
  internal: boolean; // Cowley's own client code (1000-…)
  timeOff: boolean;
}

export interface Metrics {
  entries: number;
  hours: number; // everything logged
  timeOffHours: number;
  workedHours: number; // hours minus time off
  billableHours: number; // Task Billable = Yes
  billedHours: number; // hours that earned fees
  internalHours: number; // Cowley's own work (not time off)
  notBilledHours: number; // client hours that earned $0 (incl. write-offs)
  writeOffHours: number; // marked billable but $0 (subset of notBilledHours)
  writeOffEntries: number;
  fees: number;
  activeClients: number;
  billingClients: number;
  utilization: number; // billableHours / workedHours, percent
  earnedPerWorkedHour: number; // fees / workedHours
  realizedRate: number; // fees / billableHours
  notBilledValue: number; // notBilledHours x standard rate
  noteless: number; // entries with no note
}

export interface NoteItem {
  date: string;
  client?: string;
  task: string;
  person: string;
  hours: number;
  note: string;
}

export interface ClientRow {
  name: string;
  internal: boolean;
  hours: number;
  billedHours: number;
  notBilledHours: number;
  fees: number;
  share: number; // % of period fees
  prevFees: number | null;
  work: { category: string; hours: number }[];
  notes: NoteItem[];
}

export interface TeamRow {
  person: string;
  hours: number;
  workedHours: number;
  billableHours: number;
  fees: number;
  utilization: number;
  internalHours: number;
  notBilledHours: number;
  timeOffHours: number;
}

export interface WorkRow {
  category: string;
  hours: number;
  fees: number;
  entries: number;
  clients: number;
  internalHours: number;
  notes: NoteItem[];
}

export interface Insight {
  tone: "good" | "warn" | "info";
  title: string;
  detail: string;
}

export interface TrendPoint {
  key: string;
  label: string;
  inProgress: boolean;
  hours: number;
  workedHours: number;
  billableHours: number;
  fees: number;
  utilization: number;
  earnedPerWorkedHour: number;
}

export interface PeriodInfo {
  key: string;
  label: string;
  start: string;
  end: string;
  inProgress: boolean;
}

export type ClientStatus = "current" | "newBusiness" | "slowing" | "lost";

export interface RevenueClient {
  name: string;
  status: ClientStatus;
  firstLogged: string; // YYYY-MM-DD, first client time in the data
  lastLogged: string; // YYYY-MM-DD, most recent client time
  daysSince: number; // days between lastLogged and the latest date in the data
  fees: number; // Function Fox fees, whole year to date
  periodFees: number; // Function Fox fees in the selected period
  invoiced: number | null; // QuickBooks sales; null when there is no QuickBooks data or no match
}

export interface RevenueGroup {
  clients: number;
  fees: number;
  periodFees: number;
  invoiced: number | null;
  rows: RevenueClient[];
}

/** Clients grouped by how recently and when they started logging time. */
export interface RevenueSplit {
  asOf: string; // latest date in the timesheet data
  current: RevenueGroup;
  newBusiness: RevenueGroup;
  slowing: RevenueGroup;
  lost: RevenueGroup;
  rules: { currentDays: number; lostDays: number; newAfter: string; newDays: number };
}

/** Raw QuickBooks "Sales by Customer Summary" figures. */
export interface QuickBooksData {
  label: string; // e.g. "Jan 1 - Nov 19, 2026"
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
  total: number;
  clients: { name: string; amount: number }[];
}

export interface QuickBooksCompare {
  label: string;
  from: string;
  to: string;
  invoiced: number; // QuickBooks total
  ffFees: number; // Function Fox fees for the same dates
  gap: number; // invoiced - ffFees
  /** QuickBooks customers with no matching Function Fox client. */
  qbOnly: { clients: number; amount: number };
  /** Function Fox clients with fees but no QuickBooks sales. */
  ffOnly: { clients: number; amount: number };
  rows: { name: string; invoiced: number; ffFees: number; gap: number }[]; // matched clients, largest |gap| first
}

export interface PerformanceData {
  meta: {
    gran: Gran;
    period: PeriodInfo;
    prevLabel: string | null;
    dataFrom: string;
    dataTo: string;
    entries: number;
    skippedRows: number;
    /** true/false when the sheet's own Total row could be compared with our sums; null if there is no Total row. */
    reconciled: boolean | null;
    standardRate: number;
  };
  periods: PeriodInfo[];
  trend: TrendPoint[];
  summary: Metrics;
  prev: Metrics | null;
  ytd: Metrics;
  clients: ClientRow[];
  team: TeamRow[];
  work: WorkRow[];
  insights: Insight[];
  revenue: RevenueSplit;
  quickbooks: QuickBooksCompare | null;
}

export interface LogRow {
  date: string;
  client: string;
  task: string;
  person: string;
  hours: number;
  billable: boolean;
  fees: number;
  note: string;
}

export interface LogPage {
  total: number;
  page: number;
  pageSize: number;
  rows: LogRow[];
}
