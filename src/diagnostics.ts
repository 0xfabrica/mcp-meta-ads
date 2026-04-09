import type { MetaApiClient } from "./meta-api.js";

export type DiagnosticsReport = {
  status: "ok";
  checked_at: string;
  account: Awaited<ReturnType<MetaApiClient["getAccountOverview"]>>;
  last_7_days: Awaited<ReturnType<MetaApiClient["getAccountInsights"]>>;
  active_campaign_count: number;
  sample_active_campaigns: Array<{
    id: string;
    name: string;
    status: string;
    objective?: string;
    spend_last_7_days: number;
  }>;
};

export async function generateDiagnosticsReport(api: MetaApiClient): Promise<DiagnosticsReport> {
  const [account, last7days, activeCampaigns] = await Promise.all([
    api.getAccountOverview(),
    api.getAccountInsights({
      since: isoDateDaysAgo(7),
      until: isoDateToday()
    }),
    api.listActiveCampaigns(10)
  ]);

  return {
    status: "ok",
    checked_at: new Date().toISOString(),
    account,
    last_7_days: last7days,
    active_campaign_count: activeCampaigns.length,
    sample_active_campaigns: activeCampaigns.slice(0, 5).map((campaign) => ({
      id: campaign.id,
      name: campaign.name,
      status: campaign.status,
      objective: campaign.objective,
      spend_last_7_days: campaign.insights.spend
    }))
  };
}

function isoDateToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function isoDateDaysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}
