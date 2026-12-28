import { NextRequest, connection } from "next/server";
import { appendRow, readTab, writeCells } from "@/lib/googleSheets";
import { SHEET_TABS } from "@/lib/constants";
import { ok, fail } from "@/lib/api";
import { PROPOSAL_COLUMNS, PROPOSAL_STATUSES, type Proposal, type ProposalFields, type ProposalStatus } from "@/lib/proposalTypes";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s: string) => DATE_RE.test(s) && new Date(`${s}T00:00:00Z`).toJSON()?.slice(0, 10) === s;
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const col = (key: string) => PROPOSAL_COLUMNS.findIndex((c) => c.key === key);

function toProposal(r: string[], row: number): Proposal {
  const p = { row } as Proposal;
  PROPOSAL_COLUMNS.forEach((c, i) => { p[c.key] = (r[i] ?? "").trim(); });
  return p;
}

/** Validate user-supplied fields; returns an error message or the cleaned fields. */
function clean(b: Record<string, unknown>): string | ProposalFields {
  const out: Record<string, string> = {};
  for (const { key, header } of PROPOSAL_COLUMNS) {
    if (key === "id" || key === "updated" || b[key] === undefined) continue;
    if (typeof b[key] !== "string") return `${header} must be text.`;
    const v = (b[key] as string).trim();
    if (v.length > 2000) return `${header} must be under 2,000 characters.`;
    if ((key === "due" || key === "questionsDue") && v && !validDate(v)) return `${header} must be a real date.`;
    if (key === "status" && !PROPOSAL_STATUSES.includes(v as ProposalStatus)) return "Invalid status.";
    out[key] = v;
  }
  if (out.name === "") return "A proposal needs a name.";
  return out;
}

export async function GET() {
  await connection();
  try {
    const rows = await readTab(SHEET_TABS.proposals);
    const items = rows.slice(1).map((r, i) => toProposal(r, i + 2)).filter((p) => p.name);
    return ok({ items, today: today() });
  } catch (e) {
    console.error("[api/proposals GET]", e);
    return fail("Unable to load proposals from Google Sheets.");
  }
}

/** Body: proposal fields (name required) — adds one proposal at the bottom of the tab. */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return fail("Invalid request body.", 400);
  const f = clean(b);
  if (typeof f === "string") return fail(f, 400);
  if (!f.name) return fail("A proposal needs a name.", 400);
  try {
    const rows = await readTab(SHEET_TABS.proposals);
    const n = rows.slice(1).reduce((m, r) => Math.max(m, parseInt((r[0] ?? "").replace(/\D/g, ""), 10) || 0), 0) + 1;
    const full: Record<string, string> = { status: "Drafting", ...f, id: `P-${String(n).padStart(2, "0")}`, updated: new Date().toISOString() };
    const vals = PROPOSAL_COLUMNS.map((c) => full[c.key] ?? "");
    const row = await appendRow(SHEET_TABS.proposals, vals);
    if (!row) throw new Error("The sheet did not report where the proposal was added.");
    return ok({ item: toProposal(vals, row) });
  } catch (e) {
    console.error("[api/proposals POST]", e);
    return fail("Unable to add the proposal to Google Sheets.");
  }
}

/** Body: { row, id, fields } — id must match the row (stale-row guard). */
export async function PATCH(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { row?: unknown; id?: unknown; fields?: unknown } | null;
  if (!b) return fail("Invalid request body.", 400);
  if (!Number.isInteger(b.row) || (b.row as number) < 2) return fail("Invalid row.", 400);
  if (typeof b.id !== "string" || !b.id) return fail("Missing proposal ID.", 400);
  if (!b.fields || typeof b.fields !== "object") return fail("Nothing to update.", 400);
  const f = clean(b.fields as Record<string, unknown>);
  if (typeof f === "string") return fail(f, 400);
  if (Object.keys(f).length === 0) return fail("Nothing to update.", 400);
  const row = b.row as number;
  try {
    const rows = await readTab(SHEET_TABS.proposals);
    const current = rows[row - 1];
    if (!current || (current[0] ?? "").trim() !== b.id) return fail("That proposal has moved or changed in the sheet. Please refresh and try again.", 409);
    const changes: Record<string, string> = { ...f, updated: new Date().toISOString() };
    await writeCells(SHEET_TABS.proposals, row, Object.fromEntries(Object.entries(changes).map(([k, v]) => [col(k), v])));
    return ok({ item: { ...toProposal(current, row), ...changes } });
  } catch (e) {
    console.error("[api/proposals PATCH]", e);
    return fail("Unable to save the change to Google Sheets.");
  }
}
