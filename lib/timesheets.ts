import "server-only";
import { SHEET_TABS } from "./constants";
import { readTab } from "./googleSheets";
import { parseTimesheets, type ParsedSheet } from "./performance";

const TTL_MS = 60_000;
let cache: { at: number; value: ParsedSheet } | null = null;
let inflight: Promise<ParsedSheet> | null = null;

/** Read and parse the Function Fox Hours tab. Cached for 60 seconds so one page view makes one sheet read. */
export async function loadTimesheets(): Promise<ParsedSheet> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  if (!inflight) {
    inflight = readTab(SHEET_TABS.functionFox)
      .then((rows) => {
        const value = parseTimesheets(rows);
        cache = { at: Date.now(), value };
        return value;
      })
      .finally(() => { inflight = null; });
  }
  return inflight;
}
