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

export interface RevenueClient {
  name: string;
  fees: number; // fees this period (for lost clients: fees they paid last period)
  prevFees: number; // fees in the previous period
  firstBilled: string | null; // YYYY-MM-DD of the client's first fee in the data
}

export interface RevenueGroup {
  clients: number;
  fees: number;
  rows: RevenueClient[];
}

/** Revenue split into clients we already had, brand-new clients, and clients who stopped. */
export interface RevenueSplit {
  current: RevenueGroup; // billed this period and in an earlier period
  newBusiness: RevenueGroup; // billed this period, never billed before
  lost: RevenueGroup; // billed last period, nothing this period (fees = last period's)
  prevLabel: string | null;
  prevFees: number | null;
  /** false when the period starts at the first day of the data, so new clients cannot be told apart from existing ones. */
  hasHistory: boolean;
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
