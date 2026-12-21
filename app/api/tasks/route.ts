import { NextRequest } from "next/server";
import { appendRow, readTab, writeCells } from "@/lib/googleSheets";
import { SHEET_TABS } from "@/lib/constants";
import { ok, fail } from "@/lib/api";
import { TASK_PRIORITIES, TASK_STATUSES, isOpenStatus, type Task, type TaskFields, type TaskPriority, type TaskStatus } from "@/lib/taskTypes";

// December Tasks columns: Task ID, Date Added, Task, Details, Owner, Priority, Due Date, Status, Notes, Last Updated, Completed On
const COL = { id: 0, added: 1, task: 2, details: 3, owner: 4, priority: 5, due: 6, status: 7, notes: 8, updated: 9, completedOn: 10 } as const;
const MAX = { task: 200, details: 2000, owner: 60, notes: 5000 } as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TZ = "America/New_York";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
const validDate = (s: string) => DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const cell = (r: string[], i: number) => (r[i] ?? "").trim();

function toTask(r: string[], row: number): Task {
  const status = TASK_STATUSES.find((s) => s.toLowerCase() === cell(r, COL.status).toLowerCase()) ?? "To Do";
  const priority = TASK_PRIORITIES.find((p) => p.toLowerCase() === cell(r, COL.priority).toLowerCase()) ?? "Normal";
  return {
    row,
    id: cell(r, COL.id),
    added: cell(r, COL.added),
    task: cell(r, COL.task),
    details: r[COL.details] ?? "",
    owner: cell(r, COL.owner),
    priority,
    due: cell(r, COL.due),
    status,
    notes: r[COL.notes] ?? "",
    updated: cell(r, COL.updated),
    completedOn: cell(r, COL.completedOn),
  };
}

/** Validate user-supplied fields; returns an error message or the cleaned fields. */
function clean(b: Record<string, unknown>): string | TaskFields {
  const out: TaskFields = {};
  for (const k of ["task", "details", "owner", "notes"] as const) {
    if (b[k] === undefined) continue;
    if (typeof b[k] !== "string") return `${k} must be text.`;
    const v = (b[k] as string).trim();
    if (v.length > MAX[k]) return `${k[0].toUpperCase()}${k.slice(1)} must be under ${MAX[k].toLocaleString("en-US")} characters.`;
    out[k] = k === "details" || k === "notes" ? (b[k] as string) : v;
  }
  if (out.task !== undefined && !out.task) return "A task needs a name.";
  if (b.priority !== undefined) {
    if (!TASK_PRIORITIES.includes(b.priority as TaskPriority)) return "Priority must be High, Normal or Low.";
    out.priority = b.priority as TaskPriority;
  }
  if (b.status !== undefined) {
    if (!TASK_STATUSES.includes(b.status as TaskStatus)) return "Invalid status.";
    out.status = b.status as TaskStatus;
  }
  if (b.due !== undefined) {
    if (typeof b.due !== "string" || (b.due !== "" && !validDate(b.due))) return "Due date must be a real date.";
    out.due = b.due;
  }
  return out;
}

export async function GET() {
  try {
    const rows = await readTab(SHEET_TABS.tasks);
    const items: Task[] = [];
    rows.slice(1).forEach((r, i) => {
      if (!cell(r, COL.task)) return;
      items.push(toTask(r, i + 2));
    });
    return ok({ items, today: today() });
  } catch (e) {
    console.error("[api/tasks GET]", e);
    return fail("Unable to load tasks from Google Sheets.");
  }
}

/** Body: { task, details?, owner?, priority?, due? } — adds one task at the bottom of the tab. */
export async function POST(req: NextRequest) {
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return fail("Invalid request body.", 400);
  }
  if (typeof b.task !== "string" || !b.task.trim()) return fail("A task needs a name.", 400);
  const f = clean({ task: b.task, details: b.details, owner: b.owner, priority: b.priority, due: b.due });
  if (typeof f === "string") return fail(f, 400);
  try {
    const rows = await readTab(SHEET_TABS.tasks);
    const n = rows.slice(1).reduce((m, r) => Math.max(m, parseInt(cell(r, COL.id).replace(/\D/g, ""), 10) || 0), 0) + 1;
    const id = `T-${String(n).padStart(3, "0")}`;
    const now = new Date().toISOString();
    const vals = [id, today(), f.task ?? "", f.details ?? "", f.owner ?? "", f.priority ?? "Normal", f.due ?? "", "To Do", "", now, ""];
    const row = await appendRow(SHEET_TABS.tasks, vals);
    if (!row) throw new Error("The sheet did not report where the task was added.");
    return ok({ item: toTask(vals, row) });
  } catch (e) {
    console.error("[api/tasks POST]", e);
    return fail("Unable to add the task to Google Sheets.");
  }
}

/** Body: { row, id, fields: { task?, details?, owner?, priority?, due?, status?, notes? } } — id must match the row (stale-row guard). */
export async function PATCH(req: NextRequest) {
  let b: { row?: unknown; id?: unknown; fields?: unknown };
  try {
    b = await req.json();
  } catch {
    return fail("Invalid request body.", 400);
  }
  if (!Number.isInteger(b.row) || (b.row as number) < 2) return fail("Invalid row.", 400);
  if (typeof b.id !== "string" || !b.id) return fail("Missing task ID.", 400);
  if (!b.fields || typeof b.fields !== "object") return fail("Nothing to update.", 400);
  const f = clean(b.fields as Record<string, unknown>);
  if (typeof f === "string") return fail(f, 400);
  if (Object.keys(f).length === 0) return fail("Nothing to update.", 400);
  const row = b.row as number;
  try {
    const rows = await readTab(SHEET_TABS.tasks);
    const current = rows[row - 1];
    if (!current || cell(current, COL.id) !== b.id) return fail("That task has moved or changed in the sheet. Please refresh and try again.", 409);
    const cells: Record<number, string> = {};
    const next = toTask(current, row);
    for (const [k, v] of Object.entries(f) as [keyof TaskFields, string][]) {
      cells[COL[k]] = v;
      (next as unknown as Record<string, string>)[k] = v;
    }
    if (f.status !== undefined) {
      next.completedOn = isOpenStatus(f.status) ? "" : next.completedOn || today();
      cells[COL.completedOn] = next.completedOn;
    }
    next.updated = new Date().toISOString();
    cells[COL.updated] = next.updated;
    await writeCells(SHEET_TABS.tasks, row, cells);
    return ok({ item: next });
  } catch (e) {
    console.error("[api/tasks PATCH]", e);
    return fail("Unable to save the change to Google Sheets.");
  }
}
