export const ACTIVITY_KINDS = ["note", "email", "call", "task", "meeting"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
/** Emails are shown but cannot be created or edited from the dashboard. */
export const EDITABLE_KINDS: ActivityKind[] = ["note", "call", "task", "meeting"];

export const KIND_LABEL: Record<ActivityKind, string> = { note: "Note", email: "Email", call: "Call", task: "Task", meeting: "Meeting" };
export const KIND_PLURAL: Record<ActivityKind, string> = { note: "Notes", email: "Emails", call: "Calls", task: "Tasks", meeting: "Meetings" };

export const TASK_STATUS = [["NOT_STARTED", "Not started"], ["IN_PROGRESS", "In progress"], ["WAITING", "Waiting"], ["DEFERRED", "Deferred"], ["COMPLETED", "Completed"]] as const;
export const TASK_PRIORITY = [["", "None"], ["LOW", "Low"], ["MEDIUM", "Medium"], ["HIGH", "High"]] as const;
export const CALL_DIRECTION = [["OUTBOUND", "Outbound"], ["INBOUND", "Inbound"]] as const;
export const CALL_STATUS = [["COMPLETED", "Completed"], ["NO_ANSWER", "No answer"], ["BUSY", "Busy"], ["FAILED", "Failed"], ["CANCELED", "Canceled"]] as const;
export const MEETING_OUTCOME = [["SCHEDULED", "Scheduled"], ["COMPLETED", "Completed"], ["RESCHEDULED", "Rescheduled"], ["NO_SHOW", "No show"], ["CANCELED", "Canceled"]] as const;

export const labelOf = (list: readonly (readonly [string, string])[], v: string) => list.find(([k]) => k === v)?.[1] ?? v;

/** One HubSpot activity, normalised for the dashboard. */
export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  when: string; // ISO timestamp (task: due date, meeting: start)
  title: string; // task subject, call/meeting title, email subject; empty for notes
  body: string; // plain text
  /** kind-specific values: note {}; email {from,to,direction,status}; call {direction,status,duration};
   *  task {status,priority}; meeting {end,outcome,location} */
  fields: Record<string, string>;
}

export interface ActivityList {
  items: ActivityItem[];
  totals: Partial<Record<ActivityKind, number>>; // total in HubSpot per kind
  blocked: ActivityKind[]; // kinds the HubSpot token is not allowed to read
  failed: ActivityKind[]; // kinds that could not be loaded just now
  limit: number;
  url: string; // the same record in HubSpot
}

/** What the dashboard sends to create or change an activity. */
export interface ActivityInput {
  title?: string;
  body?: string;
  when?: string; // ISO timestamp
  fields?: Record<string, string>;
}
