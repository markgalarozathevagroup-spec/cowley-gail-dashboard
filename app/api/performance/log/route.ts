import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api";
import { GRANS, type Gran, type LogPage } from "@/lib/perfTypes";
import { buildPeriods, entriesForPeriod, resolvePeriod } from "@/lib/performance";
import { loadTimesheets } from "@/lib/timesheets";

export const maxDuration = 30;

const PERIOD_RE = /^\d{4}(-\d{2}(-\d{2})?|-Q[1-4])?$/;
const PAGE_SIZE = 50;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const g = sp.get("gran") ?? "month";
  if (!GRANS.includes(g as Gran)) return fail("Choose weekly, monthly, quarterly or yearly.", 400);
  const period = sp.get("period") ?? undefined;
  if (period && !PERIOD_RE.test(period)) return fail("That period is not valid.", 400);
  const q = (sp.get("q") ?? "").trim().toLowerCase().slice(0, 100);
  const client = (sp.get("client") ?? "").slice(0, 200);
  const page = Math.max(0, Math.min(10000, parseInt(sp.get("page") ?? "0", 10) || 0));
  try {
    const { entries } = await loadTimesheets();
    const dates = entries.map((e) => e.date).sort();
    const buckets = buildPeriods(entries, g as Gran, dates[dates.length - 1]);
    const sel = resolvePeriod(buckets, period);
    if (!sel) return fail("That period has no timesheet entries.", 404);
    let list = entriesForPeriod(entries, g as Gran, buckets[sel.idx].key);
    if (client) list = list.filter((e) => e.client === client);
    if (q) list = list.filter((e) => `${e.client} ${e.project} ${e.task} ${e.person} ${e.note}`.toLowerCase().includes(q));
    list.sort((a, b) => b.date.localeCompare(a.date) || b.hours - a.hours);
    const data: LogPage = {
      total: list.length,
      page,
      pageSize: PAGE_SIZE,
      rows: list.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((e) => ({
        date: e.date, client: e.client, task: e.task, person: e.person, hours: e.hours, billable: e.billable, fees: e.fees, note: e.note.slice(0, 600),
      })),
    };
    return ok(data);
  } catch (e) {
    console.error("[api/performance/log]", e);
    return fail("Unable to load the activity log from Google Sheets.");
  }
}
