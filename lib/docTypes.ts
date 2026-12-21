export interface DocItem {
  row: number;
  title: string;
  purpose: string;
  link: string;
  status: "Pending Review" | "Approved" | "Not Approved";
}

export const isHttpUrl = (s: string) => /^https?:\/\/\S+$/i.test(s);
