export interface SiteAudit {
  date: string;
  url: string;
}

export type SslState = "expired" | "soon" | "ok" | "none" | "unknown";

export interface ClientSite {
  id: string;
  clientId: string;
  client: string;
  name: string;
  url: string;
  cms: string;
  status: string;
  launched: string;
  sslExpires: string;
  ssl: SslState;
  audits: SiteAudit[];
}

export interface ClientContact {
  id: string;
  name: string;
  email: string;
  primary: boolean;
  active: boolean;
  notes: string;
}

export interface ClientRecord {
  id: string;
  name: string;
  notes: string;
  contacts: ClientContact[];
}

export interface ClientDirectory {
  clients: ClientRecord[];
  sites: ClientSite[];
  updated: string;
  auditsAvailable: boolean;
}
