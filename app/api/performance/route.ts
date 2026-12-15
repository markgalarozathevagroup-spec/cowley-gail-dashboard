import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api";
import { GRANS, type Gran } from "@/lib/perfTypes";
import { buildPerformance } from "@/lib/performance";
import { loadQuickBooks } from "@/lib/quickbooks";
import { loadTimesheets } from "@/lib/timesheets";

export const maxDuration = 30;

const PERIOD_RE = /^\d{4}(-\d{2}(-\d{2})?|-Q[1-4])?$/;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const g = sp.get("gran") ?? "month";
  if (!GRANS.includes(g as Gran)) return fail("Choose weekly, monthly, quarterly or yearly.", 400);
  const period = sp.get("period") ?? undefined;
  if (period && !PERIOD_RE.test(period)) return fail("That period is not valid.", 400);
  try {
    // QuickBooks is optional: if its tab is missing or unreadable, Function Fox performance still loads.
    const [sheet, qb] = await Promise.all([loadTimesheets(), loadQuickBooks().catch((e) => { console.error("[api/performance] QuickBooks unavailable:", e); return null; })]);
    return ok(buildPerformance(sheet, g as Gran, period, qb));
  } catch (e) {
    console.error("[api/performance]", e);
    const msg = e instanceof Error && /^(That period|The Function Fox)/.test(e.message) ? e.message : "Unable to load Function Fox performance data from Google Sheets.";
    return fail(msg, /^That period/.test(msg) ? 404 : 500);
  }
}
