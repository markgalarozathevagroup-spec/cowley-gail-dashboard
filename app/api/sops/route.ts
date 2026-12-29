import { NextRequest, connection } from "next/server";
import { appendRow, readTab, writeCells } from "@/lib/googleSheets";
import { SHEET_TABS } from "@/lib/constants";
import { ok, fail } from "@/lib/api";
import { LEAD_STATUSES, normalizeStatus, type LeadStatus } from "@/lib/leadTypes";
import { isHttpUrl } from "@/lib/docTypes";
import { SOP_COLUMNS, type Sop, type SopKey } from "@/lib/sopTypes";

const col = (key: SopKey) => SOP_COLUMNS.findIndex((c) => c.key === key);

function toSop(r: string[], row: number): Sop {
  const s = { row } as Sop;
  SOP_COLUMNS.forEach((c, i) => { s[c.key] = (r[i] ?? "").trim(); });
  s.status = normalizeStatus(s.status);
  return s;
}

/** Validate user-supplied fields; returns an error message or the cleaned fields. */
function clean(b: Record<string, unknown>): string | Partial<Record<SopKey, string>> {
  const out: Partial<Record<SopKey, string>> = {};
  for (const { key, header, max } of SOP_COLUMNS) {
    if (key === "id" || b[key] === undefined) continue;
    if (typeof b[key] !== "string") return `${header} must be text.`;
    const v = (b[key] as string).trim();
    if (v.length > max) return `${header} must be under ${max.toLocaleString("en-US")} characters.`;
    if (key === "link" && v && !isHttpUrl(v)) return "Link must start with http:// or https://.";
    if (key === "status" && !LEAD_STATUSES.includes(v as LeadStatus)) return "Invalid status.";
    if (key === "dated" && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Dated must be a real date.";
    out[key] = v;
  }
  if (out.title === "") return "An SOP needs a title.";
  return out;
}

export async function GET() {
  await connection();
  try {
    const rows = await readTab(SHEET_TABS.sops);
    return ok({ items: rows.slice(1).map((r, i) => toSop(r, i + 2)).filter((s) => s.title) });
  } catch (e) {
    console.error("[api/sops GET]", e);
    return fail("Unable to load the SOPs from Google Sheets.");
  }
}

/** Body: SOP fields (title required) — added at the bottom as Pending Review. */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return fail("Invalid request body.", 400);
  const f = clean(b);
  if (typeof f === "string") return fail(f, 400);
  if (!f.title) return fail("An SOP needs a title.", 400);
  try {
    const rows = await readTab(SHEET_TABS.sops);
    const n = rows.slice(1).reduce((m, r) => Math.max(m, parseInt((r[col("id")] ?? "").replace(/\D/g, ""), 10) || 0), 0) + 1;
    const full: Partial<Record<SopKey, string>> = { ...f, status: "Pending Review", id: `SOP-${String(n).padStart(2, "0")}` };
    const vals = SOP_COLUMNS.map((c) => full[c.key] ?? "");
    const row = await appendRow(SHEET_TABS.sops, vals);
    if (!row) throw new Error("The sheet did not report where the SOP was added.");
    return ok({ item: toSop(vals, row) });
  } catch (e) {
    console.error("[api/sops POST]", e);
    return fail("Unable to add the SOP to Google Sheets.");
  }
}

/** Body: { row, id, fields } — id must match the row (stale-row guard). */
export async function PATCH(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { row?: unknown; id?: unknown; fields?: unknown } | null;
  if (!b) return fail("Invalid request body.", 400);
  if (!Number.isInteger(b.row) || (b.row as number) < 2) return fail("Invalid row.", 400);
  if (typeof b.id !== "string" || !b.id) return fail("Missing SOP ID.", 400);
  if (!b.fields || typeof b.fields !== "object") return fail("Nothing to update.", 400);
  const f = clean(b.fields as Record<string, unknown>);
  if (typeof f === "string") return fail(f, 400);
  if (Object.keys(f).length === 0) return fail("Nothing to update.", 400);
  const row = b.row as number;
  try {
    const current = (await readTab(SHEET_TABS.sops))[row - 1];
    if (!current || (current[col("id")] ?? "").trim() !== b.id) return fail("That SOP has moved or changed in the sheet. Please refresh and try again.", 409);
    await writeCells(SHEET_TABS.sops, row, Object.fromEntries(Object.entries(f).map(([k, v]) => [col(k as SopKey), v])));
    return ok({ item: { ...toSop(current, row), ...f } });
  } catch (e) {
    console.error("[api/sops PATCH]", e);
    return fail("Unable to save the change to Google Sheets.");
  }
}
