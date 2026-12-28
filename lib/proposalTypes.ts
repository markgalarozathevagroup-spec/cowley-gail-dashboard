export const PROPOSAL_STATUSES = ["Drafting", "Waiting on Gail", "Sent", "Check status", "Won", "Lost", "Closed"] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];
export const isOpenProposal = (s: string) => !["Won", "Lost", "Closed"].includes(s);

/** Columns of the "Proposals" sheet tab, in order. `key` is the API field name. */
export const PROPOSAL_COLUMNS = [
  { key: "id", header: "Proposal ID" },
  { key: "name", header: "Proposal" },
  { key: "client", header: "Client" },
  { key: "status", header: "Status" },
  { key: "request", header: "Request" },
  { key: "targets", header: "Targets" },
  { key: "questionsDue", header: "Questions Due" },
  { key: "due", header: "Proposal Due" },
  { key: "value", header: "Budget / Value" },
  { key: "waiting", header: "Waiting On" },
  { key: "next", header: "Next Step" },
  { key: "contact", header: "Contact" },
  { key: "source", header: "Source" },
  { key: "updated", header: "Last Updated" },
  { key: "requirements", header: "Proposal Must Include" },
  { key: "dates", header: "Key Dates" },
] as const;

export type ProposalKey = (typeof PROPOSAL_COLUMNS)[number]["key"];
export type Proposal = Record<ProposalKey, string> & { row: number };
export type ProposalFields = Partial<Record<Exclude<ProposalKey, "id" | "updated">, string>>;
export const daysUntil = (iso: string, today: string) => Math.round((Date.parse(iso) - Date.parse(today)) / 86_400_000);
