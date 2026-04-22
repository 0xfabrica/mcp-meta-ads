import assert from "node:assert/strict";
import test from "node:test";
import { generateDiagnosticsReport } from "../src/diagnostics.js";
import { MetaApiClient } from "../src/meta-api.js";

type FetchCall = {
  url: string;
  init?: RequestInit;
};

const baseConfig = {
  appId: "app_id",
  appSecret: "app_secret",
  accessToken: "access_token",
  adAccountId: "1234567890",
  apiVersion: "v25.0"
} as const;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json"
    }
  });
}

function asStringBody(init?: RequestInit): string {
  if (!init?.body) {
    return "";
  }

  if (typeof init.body === "string") {
    return init.body;
  }

  if (init.body instanceof URLSearchParams) {
    return init.body.toString();
  }

  return String(init.body);
}

test("createCampaign keeps every created object paused", async () => {
  const calls: FetchCall[] = [];
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const pathname = new URL(String(url)).pathname;

    if (pathname.endsWith("/campaigns")) {
      return jsonResponse({ id: "camp_1", name: "Campaign", status: "PAUSED" });
    }
    if (pathname.endsWith("/adsets")) {
      return jsonResponse({ id: "adset_1", name: "Ad Set", status: "PAUSED" });
    }
    if (pathname.endsWith("/adcreatives")) {
      return jsonResponse({ id: "creative_1", name: "Creative", status: "PAUSED" });
    }
    if (pathname.endsWith("/ads")) {
      return jsonResponse({ id: "ad_1", name: "Ad", status: "PAUSED" });
    }

    throw new Error(`Unexpected request: ${pathname}`);
  }) as typeof globalThis.fetch;

  try {
    const client = new MetaApiClient(baseConfig as never);
    const result = await client.createCampaign({
      campaignName: "Test campaign",
      adsetName: "Test ad set",
      adName: "Test ad",
      dailyBudget: 10,
      destinationUrl: "https://example.com",
      pageId: "123",
      imageUrl: "https://example.com/image.jpg",
      primaryText: "Primary text",
      headline: "Headline",
      countries: ["US"],
      ageMin: 25,
      ageMax: 65,
      objective: "OUTCOME_TRAFFIC"
    });

    assert.equal(result.campaign.status, "PAUSED");
    assert.equal(result.adset.status, "PAUSED");
    assert.equal(result.creative.status, "PAUSED");
    assert.equal(result.ad.status, "PAUSED");

    assert.equal(calls.length, 4);
    const campaignBody = asStringBody(calls[0]?.init);
    const adsetBody = asStringBody(calls[1]?.init);
    const creativeBody = asStringBody(calls[2]?.init);

    assert.match(campaignBody, /is_adset_budget_sharing_enabled=false/);
    assert.match(adsetBody, /bid_strategy=LOWEST_COST_WITHOUT_CAP/);
    assert.match(adsetBody, /optimization_goal=LINK_CLICKS/);
    assert.match(adsetBody, /advantage_audience/);
    assert.match(creativeBody, /picture/);

    for (const call of calls) {
      const body = asStringBody(call.init);
      if (call.url.includes("/campaigns") || call.url.includes("/adsets") || call.url.includes("/ads")) {
        assert.match(body, /status=PAUSED/);
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("createCampaign uses sales-compatible ad set fields when objective is OUTCOME_SALES", async () => {
  const calls: FetchCall[] = [];
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const pathname = new URL(String(url)).pathname;

    if (pathname.endsWith("/campaigns")) {
      return jsonResponse({ id: "camp_sales", name: "Campaign", status: "PAUSED" });
    }
    if (pathname.endsWith("/adsets")) {
      return jsonResponse({ id: "adset_sales", name: "Ad Set", status: "PAUSED" });
    }
    if (pathname.endsWith("/adcreatives")) {
      return jsonResponse({ id: "creative_sales", name: "Creative", status: "PAUSED" });
    }
    if (pathname.endsWith("/ads")) {
      return jsonResponse({ id: "ad_sales", name: "Ad", status: "PAUSED" });
    }

    throw new Error(`Unexpected request: ${pathname}`);
  }) as typeof globalThis.fetch;

  try {
    const client = new MetaApiClient(baseConfig as never);
    await client.createCampaign({
      campaignName: "Sales campaign",
      adsetName: "Sales ad set",
      adName: "Sales ad",
      dailyBudget: 15,
      destinationUrl: "https://example.com/product",
      pageId: "123",
      imageUrl: "https://example.com/image.jpg",
      primaryText: "Primary text",
      headline: "Headline",
      countries: ["ES"],
      ageMin: 25,
      ageMax: 60,
      objective: "OUTCOME_SALES",
      pixelId: "pixel_123"
    });

    const adsetBody = asStringBody(calls[1]?.init);

    assert.match(adsetBody, /optimization_goal=OFFSITE_CONVERSIONS/);
    assert.match(adsetBody, /custom_event_type%22%3A%22PURCHASE%22/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("getCampaignPerformance returns campaign, ad set and ad level metrics", async () => {
  const calls: FetchCall[] = [];
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const parsed = new URL(String(url));
    const pathname = parsed.pathname;

    if (pathname.endsWith("/campaign_1")) {
      return jsonResponse({
        id: "campaign_1",
        name: "Campaign 1",
        status: "ACTIVE",
        effective_status: "ACTIVE",
        objective: "OUTCOME_TRAFFIC"
      });
    }

    if (pathname.endsWith("/campaign_1/insights")) {
      return jsonResponse({
        data: [
          {
            spend: "12.34",
            cpc: "0.56",
            ctr: "2.5",
            impressions: "1000",
            clicks: "25",
            purchase_roas: [{ action_type: "purchase", value: "1.8" }]
          }
        ]
      });
    }

    if (pathname.endsWith("/campaign_1/adsets")) {
      return jsonResponse({
        data: [
          {
            id: "adset_1",
            name: "Ad Set 1",
            status: "ACTIVE",
            effective_status: "ACTIVE",
            daily_budget: "5000",
            lifetime_budget: null
          }
        ]
      });
    }

    if (pathname.endsWith("/adset_1/insights")) {
      return jsonResponse({
        data: [
          {
            spend: "6.50",
            cpc: "0.50",
            ctr: "3.2",
            impressions: "500",
            clicks: "13",
            purchase_roas: [{ action_type: "purchase", value: "1.2" }]
          }
        ]
      });
    }

    if (pathname.endsWith("/adset_1/ads")) {
      return jsonResponse({
        data: [
          {
            id: "ad_1",
            name: "Ad 1",
            status: "ACTIVE",
            effective_status: "ACTIVE"
          }
        ]
      });
    }

    if (pathname.endsWith("/ad_1/insights")) {
      return jsonResponse({
        data: [
          {
            spend: "5.84",
            cpc: "0.64",
            ctr: "1.8",
            impressions: "250",
            clicks: "9",
            purchase_roas: [{ action_type: "purchase", value: "1.1" }]
          }
        ]
      });
    }

    throw new Error(`Unexpected request: ${pathname}`);
  }) as typeof globalThis.fetch;

  try {
    const client = new MetaApiClient(baseConfig as never);
    const result = await client.getCampaignPerformance("campaign_1", {
      days: 7,
      includeAds: true,
      adLimit: 10
    });

    assert.equal(result.campaign.id, "campaign_1");
    assert.equal(result.campaign.name, "Campaign 1");
    assert.equal(result.insights.spend, 12.34);
    assert.equal(result.adsets.length, 1);
    assert.equal(result.adsets[0].ads.length, 1);
    assert.equal(result.adsets[0].ads[0].id, "ad_1");
    assert.equal(result.adsets[0].ads[0].insights.clicks, 9);
    assert.ok(calls.some((call) => call.url.includes("/campaign_1/insights")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("getEntityInsights returns entity metadata and metrics for an ad set", async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (url: string | URL) => {
    const parsed = new URL(String(url));
    const pathname = parsed.pathname;

    if (pathname.endsWith("/act_1234567890/campaigns")) {
      return jsonResponse({ data: [] });
    }

    if (pathname.endsWith("/act_1234567890/adsets")) {
      return jsonResponse({
        data: [
          {
            id: "adset_77",
            name: "Ad Set 77",
            status: "ACTIVE"
          }
        ]
      });
    }

    if (pathname.endsWith("/act_1234567890/ads")) {
      return jsonResponse({ data: [] });
    }

    if (pathname.endsWith("/adset_77")) {
      return jsonResponse({
        id: "adset_77",
        name: "Ad Set 77",
        status: "ACTIVE",
        effective_status: "ACTIVE",
        campaign_id: "campaign_77",
        daily_budget: "2500",
        lifetime_budget: null
      });
    }

    if (pathname.endsWith("/adset_77/insights")) {
      return jsonResponse({
        data: [
          {
            spend: "4.20",
            cpc: "0.42",
            ctr: "3.1",
            impressions: "100",
            clicks: "10",
            actions: [{ action_type: "link_click", value: "10" }],
            cost_per_action_type: [{ action_type: "link_click", value: "0.42" }],
            purchase_roas: []
          }
        ]
      });
    }

    throw new Error(`Unexpected request: ${pathname}`);
  }) as typeof globalThis.fetch;

  try {
    const client = new MetaApiClient(baseConfig as never);
    const result = await client.getEntityInsights("adset_77", { days: 7 });

    assert.equal(result.entity.type, "adset");
    assert.equal(result.entity.campaign_id, "campaign_77");
    assert.equal(result.insights.spend, 4.2);
    assert.equal(result.actions[0]?.action_type, "link_click");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("generateDiagnosticsReport composes account, insights and campaign sample", async () => {
  const api = {
    getAccountOverview: async () => ({
      id: "act_123",
      name: "Demo Account",
      account_status: 1,
      currency: "EUR",
      timezone_name: "Europe/Madrid",
      business_name: "Demo Business"
    }),
    getAccountInsights: async () => ({
      date_range: {
        since: "2026-03-29",
        until: "2026-04-05"
      },
      spend: 9.99,
      cpa: null,
      cpa_action_type: null,
      cpc: 0.5,
      ctr: 1.5,
      roas: null,
      impressions: 1000,
      clicks: 20,
      actions: [],
      cost_per_action_type: [],
      purchase_roas: []
    }),
    listActiveCampaigns: async () => [
      {
        id: "campaign_1",
        name: "Campaign 1",
        status: "ACTIVE",
        effective_status: "ACTIVE",
        objective: "OUTCOME_TRAFFIC",
        insights: {
          spend: 3.21,
          cpc: null,
          ctr: null,
          roas: null,
          impressions: null,
          clicks: null
        },
        adsets: []
      }
    ]
  };

  const report = await generateDiagnosticsReport(api as never);

  assert.equal(report.status, "ok");
  assert.equal(report.account.name, "Demo Account");
  assert.equal(report.active_campaign_count, 1);
  assert.equal(report.sample_active_campaigns[0]?.spend_last_7_days, 3.21);
});
