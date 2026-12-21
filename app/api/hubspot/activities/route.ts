import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api";
import { HubspotError } from "@/lib/hubspot";
import { createActivity, listActivities, updateActivity } from "@/lib/hubspotActivities";
import { ACTIVITY_KINDS, type ActivityInput, type ActivityKind } from "@/lib/activityTypes";

export const maxDuration = 30;

const status = (e: unknown) => (e instanceof HubspotError ? (e.status >= 400 && e.status < 600 ? e.status : 502) : 500);
const message = (e: unknown, fallback: string) => (e instanceof HubspotError ? e.message : fallback);
const isKind = (k: unknown): k is ActivityKind => typeof k === "string" && (ACTIVITY_KINDS as readonly string[]).includes(k);
const isInput = (b: unknown): b is ActivityInput => !!b && typeof b === "object" && !Array.isArray(b);

/** GET ?type=contact|company&id=…&limit=25 — the activity timeline for one HubSpot record. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const t = sp.get("type");
  if (t !== "company" && t !== "contact") return fail("Invalid record type.", 400);
  const limit = Math.min(100, Math.max(5, parseInt(sp.get("limit") ?? "25", 10) || 25));
  try {
    return ok(await listActivities(t, sp.get("id") ?? "", limit));
  } catch (e) {
    console.error("[api/hubspot/activities GET]", e);
    return fail(message(e, "Unable to load activities from HubSpot."), status(e));
  }
}

/** POST { type, id, kind, input } — add a note, call, task or meeting to a record. */
export async function POST(req: NextRequest) {
  let b: { type?: unknown; id?: unknown; kind?: unknown; input?: unknown };
  try {
    b = await req.json();
  } catch {
    return fail("Invalid request body.", 400);
  }
  if (b.type !== "company" && b.type !== "contact") return fail("Invalid record type.", 400);
  if (typeof b.id !== "string" || !isKind(b.kind) || !isInput(b.input)) return fail("Invalid request.", 400);
  try {
    return ok({ item: await createActivity(b.type, b.id, b.kind, b.input) });
  } catch (e) {
    console.error("[api/hubspot/activities POST]", e);
    return fail(message(e, "Unable to add this to HubSpot."), status(e));
  }
}

/** PATCH { kind, id, input } — change an existing note, call, task or meeting. */
export async function PATCH(req: NextRequest) {
  let b: { kind?: unknown; id?: unknown; input?: unknown };
  try {
    b = await req.json();
  } catch {
    return fail("Invalid request body.", 400);
  }
  if (typeof b.id !== "string" || !isKind(b.kind) || !isInput(b.input)) return fail("Invalid request.", 400);
  try {
    return ok({ item: await updateActivity(b.kind, b.id, b.input) });
  } catch (e) {
    console.error("[api/hubspot/activities PATCH]", e);
    return fail(message(e, "Unable to save this change to HubSpot."), status(e));
  }
}
