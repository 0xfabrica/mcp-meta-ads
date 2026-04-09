import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { MetaApiClient } from "./meta-api.js";
import { logSafeError } from "./logger.js";

function toTextContent(payload: unknown): { content: Array<{ type: "text"; text: string }> } {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2)
      }
    ]
  };
}

function toErrorContent(message: string): { isError: true; content: Array<{ type: "text"; text: string }> } {
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: message
      }
    ]
  };
}

function formatMetaError(prefix: string, error: unknown): string {
  if (error instanceof Error) {
    return `${prefix}: ${error.message}`;
  }

  return `${prefix}: unexpected error`;
}

export function registerMetaAdsTools(server: McpServer, api: MetaApiClient, secrets: string[]): void {
  server.tool(
    "get_account_insights",
    "Get spend, CPA, CPC, CTR, and ROAS for the ad account over a date range.",
    {
      since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
      until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
    },
    async ({ since, until }) => {
      try {
        const result = await api.getAccountInsights({ since, until });
        return toTextContent(result);
      } catch (error) {
        logSafeError("get_account_insights failed", error, secrets);
        return toErrorContent(formatMetaError("Unable to fetch account insights", error));
      }
    }
  );

  server.tool(
    "list_active_campaigns",
    "List active campaigns with their ad sets and last-7-days metrics.",
    {
      limit: z.number().int().positive().max(100).optional()
    },
    async ({ limit }) => {
      try {
        const result = await api.listActiveCampaigns(limit ?? 25);
        return toTextContent(result);
      } catch (error) {
        logSafeError("list_active_campaigns failed", error, secrets);
        return toErrorContent(formatMetaError("Unable to list active campaigns", error));
      }
    }
  );

  server.tool(
    "get_entity_insights",
    "Inspect insights for any campaign, ad set, or ad by ID.",
    {
      entity_id: z.string().min(1),
      entity_type: z.enum(["campaign", "adset", "ad"]).optional(),
      days: z.number().int().positive().max(90).default(7)
    },
    async ({ entity_id, entity_type, days }) => {
      try {
        const result = await api.getEntityInsights(entity_id, {
          entityType: entity_type,
          days
        });
        return toTextContent(result);
      } catch (error) {
        logSafeError("get_entity_insights failed", error, secrets);
        return toErrorContent(formatMetaError("Unable to inspect entity insights", error));
      }
    }
  );

  server.tool(
    "get_campaign_performance",
    "Inspect a single campaign by ID with campaign, ad set, and optional ad-level metrics.",
    {
      campaign_id: z.string().min(1),
      days: z.number().int().positive().max(90).default(7),
      include_ads: z.boolean().default(true),
      ad_limit: z.number().int().positive().max(100).default(25)
    },
    async ({ campaign_id, days, include_ads, ad_limit }) => {
      try {
        const result = await api.getCampaignPerformance(campaign_id, {
          days,
          includeAds: include_ads,
          adLimit: ad_limit
        });
        return toTextContent(result);
      } catch (error) {
        logSafeError("get_campaign_performance failed", error, secrets);
        return toErrorContent(formatMetaError("Unable to inspect campaign performance", error));
      }
    }
  );

  server.tool(
    "pause_underperforming_entity",
    "Pause a campaign, ad set, or ad by ID. The tool always sets the object status to PAUSED.",
    {
      entity_id: z.string().min(1),
      entity_type: z.enum(["campaign", "adset", "ad"]).optional()
    },
    async ({ entity_id, entity_type }) => {
      try {
        const result = await api.pauseEntity(entity_id, entity_type);
        return toTextContent({
          paused: true,
          entity_id: result.id,
          entity_type: result.type,
          entity_name: result.name,
          status: result.status
        });
      } catch (error) {
        logSafeError("pause_underperforming_entity failed", error, secrets);
        return toErrorContent(formatMetaError("Unable to pause entity", error));
      }
    }
  );

  server.tool(
    "update_budget",
    "Update the daily budget for a campaign or ad set. Budget values are expressed in the account currency.",
    {
      entity_id: z.string().min(1),
      new_daily_budget: z.number().positive(),
      entity_type: z.enum(["campaign", "adset"]).optional()
    },
    async ({ entity_id, new_daily_budget, entity_type }) => {
      try {
        const result = await api.updateBudget(entity_id, new_daily_budget, entity_type);
        return toTextContent({
          updated: true,
          entity_id: result.id,
          entity_type: result.type,
          daily_budget_minor_units: result.daily_budget_minor_units,
          daily_budget: new_daily_budget
        });
      } catch (error) {
        logSafeError("update_budget failed", error, secrets);
        return toErrorContent(formatMetaError("Unable to update budget", error));
      }
    }
  );

  server.tool(
    "create_campaign",
    "Create a paused campaign > ad set > ad structure. Every created object is forced to PAUSED.",
    {
      campaign_name: z.string().min(1),
      adset_name: z.string().min(1),
      ad_name: z.string().min(1),
      daily_budget: z.number().positive(),
      destination_url: z.string().url(),
      page_id: z.string().min(1),
      image_url: z.string().url(),
      primary_text: z.string().min(1).default("Discover how our product can help your team move faster."),
      headline: z.string().min(1).default("See the product in action"),
      description: z.string().optional(),
      instagram_actor_id: z.string().min(1).optional(),
      url_tags: z.string().min(1).optional(),
      call_to_action_type: z
        .enum(["LEARN_MORE", "SIGN_UP", "BOOK_TRAVEL", "CONTACT_US", "DOWNLOAD", "GET_OFFER", "APPLY_NOW"])
        .optional(),
      pixel_id: z.string().min(1).optional(),
      objective: z
        .enum(["OUTCOME_TRAFFIC", "OUTCOME_LEADS", "OUTCOME_SALES", "OUTCOME_ENGAGEMENT"])
        .default("OUTCOME_TRAFFIC"),
      countries: z.array(z.string().length(2)).min(1).default(["US"]),
      age_min: z.number().int().min(18).max(65).default(25),
      age_max: z.number().int().min(18).max(65).default(65)
    },
    async ({
      campaign_name,
      adset_name,
      ad_name,
      daily_budget,
      destination_url,
      page_id,
      image_url,
      primary_text,
      headline,
      description,
      instagram_actor_id,
      url_tags,
      call_to_action_type,
      pixel_id,
      objective,
      countries,
      age_min,
      age_max
    }) => {
      if (age_min > age_max) {
        return toErrorContent("Unable to create campaign: age_min must be less than or equal to age_max");
      }

      try {
        const result = await api.createCampaign({
          campaignName: campaign_name,
          adsetName: adset_name,
          adName: ad_name,
          dailyBudget: daily_budget,
          destinationUrl: destination_url,
          pageId: page_id,
          imageUrl: image_url,
          primaryText: primary_text,
          headline,
          description,
          instagramActorId: instagram_actor_id,
          urlTags: url_tags,
          callToActionType: call_to_action_type,
          pixelId: pixel_id,
          objective,
          countries,
          ageMin: age_min,
          ageMax: age_max
        });

        return toTextContent({
          created: true,
          safety_rule: "All created objects are PAUSED by default.",
          ...result
        });
      } catch (error) {
        logSafeError("create_campaign failed", error, secrets);
        return toErrorContent(formatMetaError("Unable to create campaign", error));
      }
    }
  );
}
