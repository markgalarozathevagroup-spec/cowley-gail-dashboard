import "server-only";
import { SHEET_TABS } from "./constants";
import { readTab } from "./googleSheets";
import { parseQuickBooks } from "./performance";
import type { QuickBooksData } from "./perfTypes";

const TTL_MS = 60_000;
let cache: { at: number; value: QuickBooksData } | null = null;

/** Read the QuickBooks "Sales by Customer Summary" tab (cached for 60 seconds). */
export async function loadQuickBooks(): Promise<QuickBooksData> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const value = parseQuickBooks(await readTab(SHEET_TABS.sales));
  cache = { at: Date.now(), value };
  return value;
}
