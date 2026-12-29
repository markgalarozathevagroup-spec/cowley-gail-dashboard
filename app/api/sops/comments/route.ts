import { NextRequest, connection } from "next/server";
import { appendRow, readTab, writeCell } from "@/lib/googleSheets";
import { SHEET_TABS } from "@/lib/constants";
import { ok, fail } from "@/lib/api";
import { COMMENT_KEYS, type SopComment } from "@/lib/sopTypes";

const MAX = { sopId: 20, section: 200, quote: 500, text: 2000, author: 60 };

function toComment(r: string[], row: number): SopComment {
  const c = { row } as SopComment;
  COMMENT_KEYS.forEach((k, i) => { c[k] = (r[i] ?? "").trim(); });
  return c;
}

export async function GET() {
  await connection();
  try {
    const rows = await readTab(SHEET_TABS.sopComments);
    return ok({ items: rows.slice(1).map((r, i) => toComment(r, i + 2)).filter((c) => c.text) });
  } catch (e) {
    console.error("[api/sops/comments GET]", e);
    return fail("Unable to load comments from Google Sheets.");
  }
}

/** Body: { sopId, text, author, section?, quote? } */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return fail("Invalid request body.", 400);
  const f = {} as Record<keyof typeof MAX, string>;
  for (const k of Object.keys(MAX) as (keyof typeof MAX)[]) {
    const v = typeof b[k] === "string" ? (b[k] as string).trim() : "";
    if (v.length > MAX[k]) return fail(`That ${k} is too long.`, 400);
    f[k] = v;
  }
  if (!f.sopId || !f.text) return fail("Write a comment first.", 400);
  if (!f.author) return fail("Add your name so others know who wrote it.", 400);
  try {
    const rows = await readTab(SHEET_TABS.sopComments);
    const full: Record<string, string> = { ...f, id: `C-${String(rows.length || 1).padStart(3, "0")}`, created: new Date().toISOString(), status: "Open" };
    const vals = COMMENT_KEYS.map((k) => full[k] ?? "");
    const row = await appendRow(SHEET_TABS.sopComments, vals);
    return ok({ item: toComment(vals, row) });
  } catch (e) {
    console.error("[api/sops/comments POST]", e);
    return fail("Unable to add the comment.");
  }
}

/** Body: { row, id, status: "Open" | "Resolved" } — comments are never deleted. */
export async function PATCH(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { row?: unknown; id?: unknown; status?: unknown } | null;
  if (!b || !Number.isInteger(b.row) || (b.row as number) < 2 || typeof b.id !== "string") return fail("Invalid request body.", 400);
  if (b.status !== "Open" && b.status !== "Resolved") return fail("Invalid status.", 400);
  const row = b.row as number;
  try {
    if (((await readTab(SHEET_TABS.sopComments))[row - 1]?.[0] ?? "") !== b.id) return fail("That comment has moved. Please refresh.", 409);
    await writeCell(SHEET_TABS.sopComments, COMMENT_KEYS.indexOf("status"), row, b.status);
    return ok({ row });
  } catch (e) {
    console.error("[api/sops/comments PATCH]", e);
    return fail("Unable to save the comment.");
  }
}
