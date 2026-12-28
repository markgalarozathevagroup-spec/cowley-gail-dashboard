import "server-only";
import type { ClientDirectory, ClientSite, SiteAudit, SslState } from "./clientTypes";

/**
 * Read-only loader for the Cowley client manager (HTTP Basic login, kept server-side).
 * Only the fields listed here ever leave the server. Server records, IPs, PHP/CMS versions,
 * risk ratings, verification notes and website notes are deliberately never copied.
 */
const BASE = "https://cowleystaging.com/clientmanager/";
const TTL_MS = 60_000;
const SOON_DAYS = 30;
/** Free-text notes mentioning any of these are withheld. */
const SENSITIVE_NOTE = /php|\bip\b|\d+\.\d+\.\d+\.\d+|password|passwd|login|credential|vulnerab|hack|malware|ssh|ftp|cpanel|wp-admin|exploit|outdated/i;

export class ClientManagerError extends Error {}

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const list = (v: unknown): Raw[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Raw[]) : []);
/** Same test the client manager uses to mark a client as on the plan. */
const carePlan = (v: unknown) => (/care\s*(&|and)\s*protection/i.test(str(v)) ? str(v) : "");
const note = (v: unknown) => (SENSITIVE_NOTE.test(str(v)) ? "" : str(v));

async function getJson(path: string): Promise<Raw> {
  const user = process.env.CLIENTMANAGER_USER;
  const password = process.env.CLIENTMANAGER_PASSWORD;
  if (!user || !password) throw new ClientManagerError("The client manager login is not set up on this server yet (CLIENTMANAGER_USER and CLIENTMANAGER_PASSWORD).");
  const res = await fetch(BASE + path, {
    headers: { Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}` },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (res.status === 401) throw new ClientManagerError("The client manager rejected the saved login.");
  if (!res.ok) throw new ClientManagerError(`The client manager returned an error (${res.status}).`);
  return (await res.json()) as Raw;
}

/** "12/1/2026" or "2026-12-01" -> "2026-12-01"; anything else -> "". */
function isoDate(v: unknown): string {
  const s = str(v);
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

function sslState(raw: string, iso: string, today: string, soon: string): SslState {
  if (/^no ssl$/i.test(raw)) return "none";
  if (!iso) return "unknown";
  return iso < today ? "expired" : iso <= soon ? "soon" : "ok";
}

function auditsBySite(manifest: Raw): Map<string, SiteAudit[]> {
  const out = new Map<string, SiteAudit[]>();
  for (const a of list(manifest.audits)) {
    const date = isoDate(a.date);
    for (const [id, path] of Object.entries((a.sites ?? {}) as Raw)) {
      const p = str(path);
      if (!/^audits\/[^?#]+\.pdf$/i.test(p) || p.includes("..")) continue;
      out.set(id, [...(out.get(id) ?? []), { date, url: BASE + encodeURI(p) }]);
    }
  }
  for (const v of out.values()) v.sort((a, b) => b.date.localeCompare(a.date));
  return out;
}

let cache: { at: number; value: ClientDirectory } | null = null;

export async function loadClientDirectory(): Promise<ClientDirectory> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  // Audits are optional: the directory still loads if the audit list is unavailable.
  const [inventory, manifest] = await Promise.all([
    getJson("api/data.php?action=active"),
    getJson("audits/manifest.json").catch((e) => { console.error("[clientManager] audits unavailable:", e); return null; }),
  ]);
  const data = inventory.data as Raw | undefined;
  if (!data || !Array.isArray(data.clients) || !Array.isArray(data.websites)) throw new ClientManagerError("The client manager sent data in an unexpected format.");

  const audits = auditsBySite(manifest ?? {});
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const soon = new Date(now.getTime() + SOON_DAYS * 86_400_000).toISOString().slice(0, 10);

  const onPlan = new Set(list(data.clients).filter((c) => carePlan(c.maintenanceAgreement)).map((c) => str(c.id)));

  const sites: ClientSite[] = list(data.websites).map((w) => {
    const sslExpires = isoDate(w.sslExpiration);
    const url = str(w.url);
    return {
      id: str(w.id),
      clientId: str(w.clientId),
      client: str(w.clientName),
      name: str(w.name),
      url: /^https?:\/\//i.test(url) ? url : "",
      cms: str(w.cms).replace(/\s+v?\d.*$/i, "").replace(/\s+NA$/, "").replace(/\s*\(.*\)$/, "").replace(/^wordpress$/i, "WordPress"), // product name only, never the version
      status: str(w.status),
      launched: isoDate(w.launchDate),
      sslExpires,
      ssl: sslState(str(w.sslExpiration), sslExpires, today, soon),
      audits: audits.get(str(w.id)) ?? [],
      care: onPlan.has(str(w.clientId)),
    };
  });

  const value: ClientDirectory = {
    clients: list(data.clients).map((c) => ({
      id: str(c.id),
      name: str(c.name),
      notes: note(c.notes),
      carePlan: carePlan(c.maintenanceAgreement),
      contacts: list(c.contacts).map((p) => ({
        id: str(p.id),
        name: str(p.name),
        email: str(p.email),
        primary: p.primary === true,
        active: str(p.status) !== "Inactive",
        notes: note(p.notes),
      })),
    })),
    sites,
    updated: isoDate(data.updated),
    auditsAvailable: manifest !== null,
  };
  cache = { at: Date.now(), value };
  return value;
}
