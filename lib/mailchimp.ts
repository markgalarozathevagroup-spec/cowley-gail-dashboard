import "server-only";
import type { Campaign, MailchimpData } from "@/app/api/mailchimp/route";

/** True when the server has a Mailchimp API key (format: `<key>-<datacenter>`, e.g. `abc123-us21`). */
export const mailchimpConfigured = () => /-[a-z]{2,3}\d+$/i.test(process.env.MAILCHIMP_API_KEY ?? "");

async function mc<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
  const key = process.env.MAILCHIMP_API_KEY ?? "";
  const dc = key.split("-").pop();
  const url = new URL(`https://${dc}.api.mailchimp.com/3.0${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    headers: { Authorization: `Basic ${Buffer.from(`dashboard:${key}`).toString("base64")}` },
    next: { revalidate: 300 }, // Mailchimp stats move slowly; refresh at most every 5 minutes
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    console.error("[mailchimp]", res.status, path, (await res.text().catch(() => "")).slice(0, 300));
    throw new Error(`Mailchimp returned ${res.status}`);
  }
  return (await res.json()) as T;
}

interface MCList {
  id: string;
  name: string;
  date_created: string;
  stats: { member_count: number; unsubscribe_count: number; cleaned_count: number; campaign_count: number; campaign_last_sent: string; open_rate: number; click_rate: number };
}
interface MCReport {
  campaign_title: string;
  subject_line?: string;
  list_id: string;
  send_time: string;
  emails_sent: number;
  opens: { unique_opens: number; open_rate: number };
  clicks: { unique_subscriber_clicks: number; click_rate: number };
}

const day = (s?: string) => (s ? s.slice(0, 10) : "");

/** Live audience + campaign numbers straight from the Mailchimp Marketing API. */
export async function fetchMailchimp(): Promise<MailchimpData> {
  const { lists } = await mc<{ lists: MCList[] }>("/lists", {
    count: 100,
    fields: "lists.id,lists.name,lists.date_created,lists.stats",
  });
  if (!lists.length) throw new Error("Mailchimp account has no audiences");
  // Use the configured audience, otherwise the largest one.
  const wanted = process.env.MAILCHIMP_AUDIENCE_ID;
  const list = (wanted && lists.find((l) => l.id === wanted)) || [...lists].sort((a, b) => b.stats.member_count - a.stats.member_count)[0];

  const { reports } = await mc<{ reports: MCReport[] }>("/reports", {
    count: 1000,
    fields: "reports.campaign_title,reports.subject_line,reports.list_id,reports.send_time,reports.emails_sent,reports.opens.unique_opens,reports.opens.open_rate,reports.clicks.unique_subscriber_clicks,reports.clicks.click_rate",
  });

  const campaigns: Campaign[] = reports
    .filter((r) => r.list_id === list.id && r.send_time)
    .map((r) => ({
      name: (r.campaign_title || r.subject_line || "Untitled campaign").trim(),
      date: day(r.send_time),
      emailsSent: r.emails_sent ?? 0,
      openRate: (r.opens?.open_rate ?? 0) * 100,
      clickRate: (r.clicks?.click_rate ?? 0) * 100,
      uniqueOpens: r.opens?.unique_opens ?? 0,
      clicks: r.clicks?.unique_subscriber_clicks ?? 0,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const avg = (f: (c: Campaign) => number) => (campaigns.length ? campaigns.reduce((s, c) => s + f(c), 0) / campaigns.length : 0);
  return {
    audience: list.name,
    subscribers: list.stats.member_count,
    unsubscribes: list.stats.unsubscribe_count,
    cleaned: list.stats.cleaned_count,
    campaignsSent: campaigns.length,
    avgOpenRate: list.stats.open_rate ? list.stats.open_rate * 100 : avg((c) => c.openRate),
    avgClickRate: list.stats.click_rate ? list.stats.click_rate * 100 : avg((c) => c.clickRate),
    lastCampaign: campaigns[0]?.date ?? day(list.stats.campaign_last_sent),
    trackingSince: day(list.date_created),
    campaigns,
  };
}
