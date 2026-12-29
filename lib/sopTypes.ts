/** Columns of the "SOPs" tab, in order. The first four match the Documents tab. */
export const SOP_COLUMNS = [
  { key: "title", header: "Title", max: 300 },
  { key: "purpose", header: "Purpose", max: 3000 },
  { key: "link", header: "Link", max: 2000 },
  { key: "status", header: "Status", max: 40 },
  { key: "id", header: "SOP ID", max: 20 },
  { key: "category", header: "Category", max: 120 },
  { key: "dated", header: "Dated", max: 10 },
  { key: "content", header: "Content", max: 45000 }, // a sheet cell holds 50,000 characters
] as const;

export type SopKey = (typeof SOP_COLUMNS)[number]["key"];
export type Sop = Record<SopKey, string> & { row: number };

/** Columns of the "SOP Comments" tab, in order. */
export const COMMENT_KEYS = ["id", "sopId", "section", "quote", "text", "author", "created", "status"] as const;
export type SopComment = Record<(typeof COMMENT_KEYS)[number], string> & { row: number };
