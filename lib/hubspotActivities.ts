import "server-only";
import { HubspotError, hs, recordUrl, type ObjType } from "./hubspot";
import { ACTIVITY_KINDS, EDITABLE_KINDS, CALL_DIRECTION, CALL_STATUS, MEETING_OUTCOME, TASK_PRIORITY, TASK_STATUS, type ActivityInput, type ActivityItem, type ActivityKind, type ActivityList } from "./activityTypes";

const OBJECT: Record<ActivityKind, string> = { note: "notes", email: "emails", call: "calls", task: "tasks", meeting: "meetings" };
// HubSpot-defined association type ids: activity -> contact / company
const ASSOC: Record<ActivityKind, Record<ObjType, number>> = {
  note: { contact: 202, company: 190 },
  email: { contact: 198, company: 186 },
  call: { contact: 194, company: 182 },
  task: { contact: 204, company: 192 },
  meeting: { contact: 200, company: 188 },
};
const PROPS: Record<ActivityKind, string[]> = {
  note: ["hs_note_body", "hs_timestamp"],
  email: ["hs_email_subject", "hs_email_text", "hs_email_html", "hs_email_direction", "hs_email_status", "hs_email_from_email", "hs_email_from_firstname", "hs_email_from_lastname", "hs_email_to_email", "hs_timestamp"],
  call: ["hs_call_title", "hs_call_body", "hs_call_direction", "hs_call_status", "hs_call_duration", "hs_timestamp"],
  task: ["hs_task_subject", "hs_task_body", "hs_task_status", "hs_task_priority", "hs_timestamp"],
  meeting: ["hs_meeting_title", "hs_meeting_body", "hs_meeting_start_time", "hs_meeting_end_time", "hs_meeting_outcome", "hs_meeting_location", "hs_timestamp"],
};

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " " };
/** HubSpot stores bodies as HTML. Show plain text only, so nothing from a body is ever rendered as markup. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  return html
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "• ")
    .replace(/<\s*\/\s*(p|div|li|tr|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const textToHtml = (s: string) => escapeHtml(s).replace(/\r?\n/g, "<br>");

const iso = (v: string | null | undefined): string => {
  if (!v) return "";
  const n = /^\d{10,}$/.test(v) ? Number(v) : Date.parse(v);
  return Number.isNaN(n) ? "" : new Date(n).toISOString();
};

function normalise(kind: ActivityKind, id: string, p: Record<string, string | null>): ActivityItem {
  const when = iso(p.hs_timestamp);
  switch (kind) {
    case "note":
      return { id, kind, when, title: "", body: htmlToText(p.hs_note_body), fields: {} };
    case "email": {
      const from = [p.hs_email_from_firstname, p.hs_email_from_lastname].filter(Boolean).join(" ");
      return {
        id, kind, when, title: p.hs_email_subject ?? "",
        body: p.hs_email_text ? htmlToText(p.hs_email_text) : htmlToText(p.hs_email_html),
        fields: { from: [from, p.hs_email_from_email].filter(Boolean).join(" · "), to: p.hs_email_to_email ?? "", direction: p.hs_email_direction ?? "", status: p.hs_email_status ?? "" },
      };
    }
    case "call":
      return { id, kind, when, title: p.hs_call_title ?? "", body: htmlToText(p.hs_call_body), fields: { direction: p.hs_call_direction ?? "", status: p.hs_call_status ?? "", duration: p.hs_call_duration ?? "" } };
    case "task":
      return { id, kind, when, title: p.hs_task_subject ?? "", body: htmlToText(p.hs_task_body), fields: { status: p.hs_task_status ?? "", priority: p.hs_task_priority && p.hs_task_priority !== "NONE" ? p.hs_task_priority : "" } };
    case "meeting":
      return { id, kind, when: iso(p.hs_meeting_start_time) || when, title: p.hs_meeting_title ?? "", body: htmlToText(p.hs_meeting_body), fields: { end: iso(p.hs_meeting_end_time), outcome: p.hs_meeting_outcome ?? "", location: p.hs_meeting_location ?? "" } };
  }
}

const LIMITS = { title: 200, body: 10000, location: 200 };
const oneOf = (list: readonly (readonly [string, string])[], v: string | undefined, label: string): string | undefined => {
  if (v === undefined) return undefined;
  if (!list.some(([k]) => k === v)) throw new HubspotError(`That is not an allowed ${label}.`, 400);
  return v;
};
const isoOrThrow = (v: string | undefined, label: string): string | undefined => {
  if (v === undefined || v === "") return undefined;
  const n = Date.parse(v);
  if (Number.isNaN(n)) throw new HubspotError(`${label} must be a real date and time.`, 400);
  return new Date(n).toISOString();
};
const text = (v: unknown, max: number, label: string): string | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== "string") throw new HubspotError(`${label} must be text.`, 400);
  if (v.length > max) throw new HubspotError(`${label} must be under ${max.toLocaleString("en-US")} characters.`, 400);
  return v;
};

/** Turn dashboard input into HubSpot properties, validating every value. */
function toProps(kind: ActivityKind, input: ActivityInput, creating: boolean): Record<string, string> {
  const f = input.fields ?? {};
  const title = text(input.title, LIMITS.title, "Title");
  const body = text(input.body, LIMITS.body, "Details");
  const when = isoOrThrow(input.when, "The date");
  const out: Record<string, string> = {};
  const set = (k: string, v: string | undefined) => { if (v !== undefined) out[k] = v; };
  switch (kind) {
    case "note":
      if (creating && !body?.trim()) throw new HubspotError("Write the note first.", 400);
      if (body !== undefined) { if (!body.trim()) throw new HubspotError("A note cannot be empty.", 400); out.hs_note_body = textToHtml(body); }
      set("hs_timestamp", when);
      break;
    case "task":
      if (creating && !title?.trim()) throw new HubspotError("Give the task a title.", 400);
      if (title !== undefined) { if (!title.trim()) throw new HubspotError("A task needs a title.", 400); out.hs_task_subject = title.trim(); }
      if (body !== undefined) out.hs_task_body = textToHtml(body);
      set("hs_task_status", oneOf(TASK_STATUS, f.status, "status"));
      set("hs_task_priority", oneOf(TASK_PRIORITY, f.priority, "priority"));
      set("hs_timestamp", when);
      if (creating) { out.hs_task_type = "TODO"; out.hs_task_status ??= "NOT_STARTED"; }
      break;
    case "call":
      if (creating && !title?.trim() && !body?.trim()) throw new HubspotError("Add a title or notes for the call.", 400);
      if (title !== undefined) out.hs_call_title = title.trim();
      if (body !== undefined) out.hs_call_body = textToHtml(body);
      set("hs_call_direction", oneOf(CALL_DIRECTION, f.direction, "call direction"));
      set("hs_call_status", oneOf(CALL_STATUS, f.status, "call status"));
      set("hs_timestamp", when);
      if (creating) { out.hs_call_direction ??= "OUTBOUND"; out.hs_call_status ??= "COMPLETED"; }
      break;
    case "meeting": {
      if (creating && !title?.trim()) throw new HubspotError("Give the meeting a title.", 400);
      if (title !== undefined) { if (!title.trim()) throw new HubspotError("A meeting needs a title.", 400); out.hs_meeting_title = title.trim(); }
      if (body !== undefined) out.hs_meeting_body = textToHtml(body);
      const end = isoOrThrow(f.end, "The end time");
      set("hs_meeting_end_time", end);
      set("hs_meeting_outcome", oneOf(MEETING_OUTCOME, f.outcome, "outcome"));
      set("hs_meeting_location", text(f.location, LIMITS.location, "Location"));
      if (when) { out.hs_meeting_start_time = when; out.hs_timestamp = when; }
      if (end && when && Date.parse(end) < Date.parse(when)) throw new HubspotError("The meeting cannot end before it starts.", 400);
      if (creating) { out.hs_meeting_outcome ??= "SCHEDULED"; if (!when) throw new HubspotError("Pick when the meeting starts.", 400); }
      break;
    }
    default:
      throw new HubspotError("That kind of activity cannot be changed from the dashboard.", 400);
  }
  if (!Object.keys(out).length) throw new HubspotError("Nothing to save.", 400);
  if (creating && !out.hs_timestamp) out.hs_timestamp = new Date().toISOString();
  return out;
}

const blockedUntil = new Map<ActivityKind, number>();

export async function listActivities(type: ObjType, id: string, limit: number): Promise<ActivityList> {
  if (!/^\d{1,20}$/.test(id)) throw new HubspotError("Invalid record id.", 400);
  const items: ActivityItem[] = [];
  const totals: ActivityList["totals"] = {};
  const blocked: ActivityKind[] = [];
  const failed: ActivityKind[] = [];
  await Promise.all(
    ACTIVITY_KINDS.map(async (kind) => {
      if ((blockedUntil.get(kind) ?? 0) > Date.now()) { blocked.push(kind); return; }
      try {
        const r = await hs<{ total: number; results: { id: string; properties: Record<string, string | null> }[] }>(`/crm/v3/objects/${OBJECT[kind]}/search`, {
          method: "POST",
          body: JSON.stringify({
            filterGroups: [{ filters: [{ propertyName: `associations.${type}`, operator: "EQ", value: id }] }],
            properties: PROPS[kind],
            sorts: [{ propertyName: "hs_timestamp", direction: "DESCENDING" }],
            limit,
          }),
        });
        totals[kind] = r.total;
        for (const x of r.results) items.push(normalise(kind, x.id, x.properties));
      } catch (e) {
        if (e instanceof HubspotError && e.code === "scope") { blocked.push(kind); blockedUntil.set(kind, Date.now() + 5 * 60_000); }
        else { console.error("[hubspot activities]", kind, e instanceof Error ? e.message : e); failed.push(kind); }
      }
    }),
  );
  items.sort((a, b) => (b.when || "").localeCompare(a.when || ""));
  const base = await recordUrl(type);
  return { items, totals, blocked, failed, limit, url: `${base}${id}` };
}

export async function createActivity(type: ObjType, recordId: string, kind: ActivityKind, input: ActivityInput): Promise<ActivityItem> {
  if (!/^\d{1,20}$/.test(recordId)) throw new HubspotError("Invalid record id.", 400);
  if (!EDITABLE_KINDS.includes(kind)) throw new HubspotError("That kind of activity cannot be added from the dashboard.", 400);
  const properties = toProps(kind, input, true);
  const r = await hs<{ id: string; properties: Record<string, string | null> }>(`/crm/v3/objects/${OBJECT[kind]}`, {
    method: "POST",
    body: JSON.stringify({
      properties,
      associations: [{ to: { id: recordId }, types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: ASSOC[kind][type] }] }],
    }),
  });
  return normalise(kind, r.id, { ...properties, ...r.properties });
}

export async function updateActivity(kind: ActivityKind, id: string, input: ActivityInput): Promise<ActivityItem> {
  if (!/^\d{1,20}$/.test(id)) throw new HubspotError("Invalid activity id.", 400);
  if (!EDITABLE_KINDS.includes(kind)) throw new HubspotError("That kind of activity cannot be changed from the dashboard.", 400);
  const properties = toProps(kind, input, false);
  await hs(`/crm/v3/objects/${OBJECT[kind]}/${id}`, { method: "PATCH", body: JSON.stringify({ properties }) });
  const r = await hs<{ id: string; properties: Record<string, string | null> }>(`/crm/v3/objects/${OBJECT[kind]}/${id}?properties=${PROPS[kind].join(",")}`);
  return normalise(kind, r.id, r.properties);
}
