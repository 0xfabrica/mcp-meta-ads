import { createHmac } from "node:crypto";
import type { MetaEnv } from "./config.js";
import { redactString } from "./logger.js";

export type MetaEntityType = "campaign" | "adset" | "ad";

type ResolvedEntity = {
  id: string;
  type: MetaEntityType;
  name: string;
  status: string;
};

export type MetaDateRange = {
  since: string;
  until: string;
};

export type AccountInsights = {
  date_range: MetaDateRange;
  spend: number;
  cpa: number | null;
  cpa_action_type: string | null;
  cpc: number | null;
  ctr: number | null;
  roas: number | null;
  impressions: number | null;
  clicks: number | null;
  actions: Array<{ action_type: string; value: number }>;
  cost_per_action_type: Array<{ action_type: string; value: number }>;
  purchase_roas: Array<{ action_type: string; value: number }>;
};

export type CampaignInsights = {
  spend: number;
  cpc: number | null;
  ctr: number | null;
  roas: number | null;
  impressions: number | null;
  clicks: number | null;
};

export type CampaignRecord = {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  objective?: string;
  insights: CampaignInsights;
  adsets: Array<AdSetRecord>;
};

export type AdRecord = {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  insights: CampaignInsights;
};

export type CampaignPerformance = {
  campaign: {
    id: string;
    name: string;
    status: string;
    effective_status: string;
    objective?: string;
  };
  insights: CampaignInsights;
  adsets: Array<AdSetRecord & { ads: Array<AdRecord> }>;
};

export type EntityInsights = {
  entity: {
    id: string;
    type: MetaEntityType;
    name: string;
    status: string;
    effective_status?: string;
    objective?: string;
    campaign_id?: string;
    adset_id?: string;
    daily_budget?: number | null;
    lifetime_budget?: number | null;
  };
  date_range: {
    since: string;
    until: string;
  };
  insights: CampaignInsights;
  actions: Array<{ action_type: string; value: number }>;
  cost_per_action_type: Array<{ action_type: string; value: number }>;
  purchase_roas: Array<{ action_type: string; value: number }>;
};

export type AccountOverview = {
  id: string;
  name: string;
  account_status: number | null;
  currency: string | null;
  timezone_name: string | null;
  business_name: string | null;
};

export type AdSetRecord = {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  daily_budget: number | null;
  lifetime_budget: number | null;
  insights: CampaignInsights;
};

export type CreatedCampaignTree = {
  campaign: { id: string; name: string; status: string };
  adset: { id: string; name: string; status: string; daily_budget: number };
  creative: { id: string; name: string; status: string };
  ad: { id: string; name: string; status: string };
};

type MetaErrorPayload = {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    fbtrace_id?: string;
  };
};

type RequestOptions = {
  method?: "GET" | "POST";
  path: string;
  params?: Record<string, string | number | boolean | undefined | null>;
};

export class MetaApiError extends Error {
  public readonly code?: number;
  public readonly status: number;

  constructor(message: string, status: number, code?: number) {
    super(message);
    this.name = "MetaApiError";
    this.status = status;
    this.code = code;
  }
}

function toMajorUnits(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = typeof value === "number" ? value : Number.parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

function toBudgetMinorUnits(value: number): number {
  return Math.max(1, Math.round(value * 100));
}

function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return formatIsoDate(date);
}

function currentDateIso(): string {
  return formatIsoDate(new Date());
}

function parseArrayField<T>(value: unknown, mapEntry: (entry: Record<string, unknown>) => T): T[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
    .map(mapEntry);
}

function firstNumericEntry(entries: Array<{ action_type: string; value: number }>): { action_type: string; value: number } | null {
  for (const entry of entries) {
    if (Number.isFinite(entry.value)) {
      return entry;
    }
  }

  return null;
}

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export class MetaApiClient {
  private readonly baseUrl: string;
  private readonly appSecretProof: string;
  private readonly entityTypeCache = new Map<string, ResolvedEntity>();

  constructor(private readonly config: MetaEnv) {
    this.baseUrl = `https://graph.facebook.com/${config.apiVersion}`;
    this.appSecretProof = createHmac("sha256", config.appSecret).update(config.accessToken).digest("hex");
  }

  private async request<T>({ method = "GET", path, params = {} }: RequestOptions): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`);
    const entries = {
      ...params,
      access_token: this.config.accessToken,
      appsecret_proof: this.appSecretProof
    };

    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(entries)) {
      if (value === undefined || value === null) {
        continue;
      }

      const stringValue =
        typeof value === "string"
          ? value
          : typeof value === "number" || typeof value === "boolean"
            ? String(value)
            : JSON.stringify(value);

      if (method === "GET") {
        url.searchParams.set(key, stringValue);
      } else {
        body.set(key, stringValue);
      }
    }

    const response = await fetch(url, {
      method,
      headers:
        method === "POST"
          ? {
              "Content-Type": "application/x-www-form-urlencoded"
            }
          : {
              Accept: "application/json"
            },
      body: method === "POST" ? body : undefined
    });

    const text = await response.text();
    const parsed = safeJsonParse(text);
    const payload = parsed as MetaErrorPayload & Record<string, unknown>;

    if (!response.ok || payload?.error) {
      const metaError = payload?.error;
      const code = metaError?.code;
      const message =
        metaError?.message ??
        `Meta API request failed with HTTP ${response.status}${metaError?.error_subcode ? ` (subcode ${metaError.error_subcode})` : ""}`;

      throw new MetaApiError(message, response.status, code);
    }

    return parsed as T;
  }

  private async list<T>(path: string, params: Record<string, string | number | boolean | undefined | null> = {}): Promise<T[]> {
    const response = await this.request<{ data?: T[] }>({ path, params });
    return Array.isArray(response.data) ? response.data : [];
  }

  private async listAll<T>(
    path: string,
    params: Record<string, string | number | boolean | undefined | null> = {},
    pageLimit = 100
  ): Promise<T[]> {
    const collected: T[] = [];
    let after: string | undefined;

    while (true) {
      const response = await this.request<{ data?: T[]; paging?: { cursors?: { after?: string } } }>({
        path,
        params: {
          ...params,
          limit: pageLimit,
          ...(after ? { after } : {})
        }
      });

      if (Array.isArray(response.data) && response.data.length > 0) {
        collected.push(...response.data);
      }

      after = response.paging?.cursors?.after;
      if (!after || !response.data || response.data.length === 0) {
        break;
      }
    }

    return collected;
  }

  private rememberEntity(entity: ResolvedEntity): ResolvedEntity {
    this.entityTypeCache.set(entity.id, entity);
    return entity;
  }

  private async resolveEntity(entityId: string): Promise<ResolvedEntity | null> {
    const cached = this.entityTypeCache.get(entityId);
    if (cached) {
      return cached;
    }

    const [campaigns, adsets, ads] = await Promise.all([
      this.listAll<Record<string, unknown>>(`/act_${this.config.adAccountId}/campaigns`, {
        fields: ["id", "name", "status"].join(",")
      }),
      this.listAll<Record<string, unknown>>(`/act_${this.config.adAccountId}/adsets`, {
        fields: ["id", "name", "status"].join(",")
      }),
      this.listAll<Record<string, unknown>>(`/act_${this.config.adAccountId}/ads`, {
        fields: ["id", "name", "status"].join(",")
      })
    ]);

    for (const campaign of campaigns) {
      if (String(campaign.id ?? "") === entityId) {
        return this.rememberEntity({
          id: entityId,
          type: "campaign",
          name: String(campaign.name ?? ""),
          status: String(campaign.status ?? "")
        });
      }
    }

    for (const adset of adsets) {
      if (String(adset.id ?? "") === entityId) {
        return this.rememberEntity({
          id: entityId,
          type: "adset",
          name: String(adset.name ?? ""),
          status: String(adset.status ?? "")
        });
      }
    }

    for (const ad of ads) {
      if (String(ad.id ?? "") === entityId) {
        return this.rememberEntity({
          id: entityId,
          type: "ad",
          name: String(ad.name ?? ""),
          status: String(ad.status ?? "")
        });
      }
    }

    return null;
  }

  private async getSingleInsights(path: string, params: Record<string, string | number | boolean | undefined | null> = {}): Promise<Record<string, unknown>> {
    const rows = await this.list<Record<string, unknown>>(path, params);
    return rows[0] ?? {};
  }

  private parseInsights(row: Record<string, unknown>): CampaignInsights {
    return {
      spend: toMajorUnits(row.spend) ?? 0,
      cpc: toMajorUnits(row.cpc),
      ctr: toMajorUnits(row.ctr),
      roas: this.extractRoas(row.purchase_roas),
      impressions: toMajorUnits(row.impressions),
      clicks: toMajorUnits(row.clicks)
    };
  }

  private extractRoas(value: unknown): number | null {
    const entries = parseArrayField(value, (entry) => ({
      action_type: String(entry.action_type ?? "unknown"),
      value: toMajorUnits(entry.value) ?? 0
    }));
    const first = firstNumericEntry(entries);
    return first ? first.value : null;
  }

  private parseActions(value: unknown): Array<{ action_type: string; value: number }> {
    return parseArrayField(value, (entry) => ({
      action_type: String(entry.action_type ?? "unknown"),
      value: toMajorUnits(entry.value) ?? 0
    }));
  }

  private getTimeframe(days = 7): { date_range: { since: string; until: string }; params: Record<string, string> } {
    const since = daysAgo(days);
    const until = currentDateIso();

    if (days === 7) {
      return {
        date_range: { since, until },
        params: {
          date_preset: "last_7d"
        }
      };
    }

    return {
      date_range: { since, until },
      params: {
        time_range: JSON.stringify({ since, until })
      }
    };
  }

  async getAccountInsights(dateRange: MetaDateRange): Promise<AccountInsights> {
    const row = await this.getSingleInsights(`/act_${this.config.adAccountId}/insights`, {
      level: "account",
      time_range: JSON.stringify(dateRange),
      fields: [
        "spend",
        "cpc",
        "ctr",
        "impressions",
        "clicks",
        "actions",
        "cost_per_action_type",
        "purchase_roas"
      ].join(",")
    });

    const actions = this.parseActions(row.actions);
    const costPerActionType = this.parseActions(row.cost_per_action_type);
    const purchaseRoas = this.parseActions(row.purchase_roas);
    const firstCpa = firstNumericEntry(costPerActionType);

    return {
      date_range: dateRange,
      spend: toMajorUnits(row.spend) ?? 0,
      cpa: firstCpa ? firstCpa.value : null,
      cpa_action_type: firstCpa?.action_type ?? null,
      cpc: toMajorUnits(row.cpc),
      ctr: toMajorUnits(row.ctr),
      roas: purchaseRoas[0]?.value ?? null,
      impressions: toMajorUnits(row.impressions),
      clicks: toMajorUnits(row.clicks),
      actions,
      cost_per_action_type: costPerActionType,
      purchase_roas: purchaseRoas
    };
  }

  async listActiveCampaigns(limit = 25): Promise<CampaignRecord[]> {
    const campaigns = await this.listAll<Record<string, unknown>>(`/act_${this.config.adAccountId}/campaigns`, {
      effective_status: JSON.stringify(["ACTIVE"]),
      fields: ["id", "name", "status", "effective_status", "objective"].join(","),
    });

    const last7Days = { date_preset: "last_7d" };

    return Promise.all(
      campaigns.slice(0, limit).map(async (campaign) => {
        const campaignId = String(campaign.id ?? "");
        const [campaignInsightRow, adsets] = await Promise.all([
          this.getSingleInsights(`/${campaignId}/insights`, {
            ...last7Days,
            fields: ["spend", "cpc", "ctr", "impressions", "clicks", "purchase_roas"].join(",")
          }),
          this.listAll<Record<string, unknown>>(`/${campaignId}/adsets`, {
            fields: ["id", "name", "status", "effective_status", "daily_budget", "lifetime_budget"].join(","),
          })
        ]);

        const adsetRecords = await Promise.all(
          adsets.map(async (adset) => {
            const adsetId = String(adset.id ?? "");
            const insightRow = await this.getSingleInsights(`/${adsetId}/insights`, {
              ...last7Days,
              fields: ["spend", "cpc", "ctr", "impressions", "clicks", "purchase_roas"].join(",")
            });

            return {
              id: adsetId,
              name: String(adset.name ?? ""),
              status: String(adset.status ?? ""),
              effective_status: String(adset.effective_status ?? ""),
              daily_budget: toMajorUnits(adset.daily_budget),
              lifetime_budget: toMajorUnits(adset.lifetime_budget),
              insights: this.parseInsights(insightRow)
            } satisfies AdSetRecord;
          })
        );

        return {
          id: campaignId,
          name: String(campaign.name ?? ""),
          status: String(campaign.status ?? ""),
          effective_status: String(campaign.effective_status ?? ""),
          objective: typeof campaign.objective === "string" ? campaign.objective : undefined,
          insights: this.parseInsights(campaignInsightRow),
          adsets: adsetRecords
        } satisfies CampaignRecord;
      })
    );
  }

  async getAccountOverview(): Promise<AccountOverview> {
    const account = await this.request<Record<string, unknown>>({
      path: `/act_${this.config.adAccountId}`,
      params: {
        fields: ["id", "name", "account_status", "currency", "timezone_name", "business_name"].join(",")
      }
    });

    return {
      id: String(account.id ?? `act_${this.config.adAccountId}`),
      name: String(account.name ?? ""),
      account_status: toMajorUnits(account.account_status),
      currency: typeof account.currency === "string" ? account.currency : null,
      timezone_name: typeof account.timezone_name === "string" ? account.timezone_name : null,
      business_name: typeof account.business_name === "string" ? account.business_name : null
    };
  }

  async getCampaignPerformance(
    campaignId: string,
    options: { days?: number; includeAds?: boolean; adLimit?: number } = {}
  ): Promise<CampaignPerformance> {
    const days = options.days ?? 7;
    const includeAds = options.includeAds ?? true;
    const adLimit = options.adLimit ?? 25;
    const timeframe = this.getTimeframe(days);
    const campaignMeta = await this.request<Record<string, unknown>>({
      path: `/${campaignId}`,
      params: {
        fields: ["id", "name", "status", "effective_status", "objective"].join(",")
      }
    });

    const campaignInsightRow = await this.getSingleInsights(`/${campaignId}/insights`, {
      ...timeframe.params,
      fields: ["spend", "cpc", "ctr", "impressions", "clicks", "purchase_roas"].join(",")
    });

    const adsets = await this.listAll<Record<string, unknown>>(`/${campaignId}/adsets`, {
      fields: ["id", "name", "status", "effective_status", "daily_budget", "lifetime_budget"].join(",")
    });

    const adsetRecords = await Promise.all(
      adsets.map(async (adset) => {
        const adsetId = String(adset.id ?? "");
        const adsetInsightRow = await this.getSingleInsights(`/${adsetId}/insights`, {
          ...timeframe.params,
          fields: ["spend", "cpc", "ctr", "impressions", "clicks", "purchase_roas"].join(",")
        });

        const ads = includeAds
          ? await this.listAll<Record<string, unknown>>(`/${adsetId}/ads`, {
              fields: ["id", "name", "status", "effective_status"].join(",")
            }, Math.min(adLimit, 100))
          : [];

        const adRecords = includeAds
          ? await Promise.all(
              ads.slice(0, adLimit).map(async (ad) => {
                const adId = String(ad.id ?? "");
                const adInsightRow = await this.getSingleInsights(`/${adId}/insights`, {
                  ...timeframe.params,
                  fields: ["spend", "cpc", "ctr", "impressions", "clicks", "purchase_roas"].join(",")
                });

                return {
                  id: adId,
                  name: String(ad.name ?? ""),
                  status: String(ad.status ?? ""),
                  effective_status: String(ad.effective_status ?? ""),
                  insights: this.parseInsights(adInsightRow)
                } satisfies AdRecord;
              })
            )
          : [];

        return {
          id: adsetId,
          name: String(adset.name ?? ""),
          status: String(adset.status ?? ""),
          effective_status: String(adset.effective_status ?? ""),
          daily_budget: toMajorUnits(adset.daily_budget),
          lifetime_budget: toMajorUnits(adset.lifetime_budget),
          insights: this.parseInsights(adsetInsightRow),
          ads: adRecords
        } satisfies AdSetRecord & { ads: Array<AdRecord> };
      })
    );

    return {
      campaign: {
        id: String(campaignMeta.id ?? campaignId),
        name: String(campaignMeta.name ?? ""),
        status: String(campaignMeta.status ?? ""),
        effective_status: String(campaignMeta.effective_status ?? ""),
        objective: typeof campaignMeta.objective === "string" ? campaignMeta.objective : undefined
      },
      insights: this.parseInsights(campaignInsightRow),
      adsets: adsetRecords
    };
  }

  async getEntityInsights(
    entityId: string,
    options: { entityType?: MetaEntityType; days?: number } = {}
  ): Promise<EntityInsights> {
    const resolved = options.entityType
      ? this.rememberEntity({
          id: entityId,
          type: options.entityType,
          name: "",
          status: ""
        })
      : await this.resolveEntity(entityId);

    if (!resolved) {
      throw new MetaApiError(`Entity ${entityId} was not found in this ad account`, 404);
    }

    const timeframe = this.getTimeframe(options.days ?? 7);
    const fieldsByType: Record<MetaEntityType, string[]> = {
      campaign: ["id", "name", "status", "effective_status", "objective"],
      adset: ["id", "name", "status", "effective_status", "campaign_id", "daily_budget", "lifetime_budget"],
      ad: ["id", "name", "status", "effective_status", "adset_id", "campaign_id"]
    };

    const entityMeta = await this.request<Record<string, unknown>>({
      path: `/${entityId}`,
      params: {
        fields: fieldsByType[resolved.type].join(",")
      }
    });

    const insightRow = await this.getSingleInsights(`/${entityId}/insights`, {
      ...timeframe.params,
      fields: [
        "spend",
        "cpc",
        "ctr",
        "impressions",
        "clicks",
        "actions",
        "cost_per_action_type",
        "purchase_roas"
      ].join(",")
    });

    return {
      entity: {
        id: String(entityMeta.id ?? entityId),
        type: resolved.type,
        name: String(entityMeta.name ?? resolved.name),
        status: String(entityMeta.status ?? resolved.status),
        effective_status: typeof entityMeta.effective_status === "string" ? entityMeta.effective_status : undefined,
        objective: typeof entityMeta.objective === "string" ? entityMeta.objective : undefined,
        campaign_id: typeof entityMeta.campaign_id === "string" ? entityMeta.campaign_id : undefined,
        adset_id: typeof entityMeta.adset_id === "string" ? entityMeta.adset_id : undefined,
        daily_budget: toMajorUnits(entityMeta.daily_budget),
        lifetime_budget: toMajorUnits(entityMeta.lifetime_budget)
      },
      date_range: timeframe.date_range,
      insights: this.parseInsights(insightRow),
      actions: this.parseActions(insightRow.actions),
      cost_per_action_type: this.parseActions(insightRow.cost_per_action_type),
      purchase_roas: this.parseActions(insightRow.purchase_roas)
    };
  }

  async pauseEntity(entityId: string, entityType?: MetaEntityType): Promise<{ id: string; status: string; type?: MetaEntityType; name?: string }> {
    const resolved = entityType ? this.rememberEntity({
      id: entityId,
      type: entityType,
      name: "",
      status: ""
    }) : await this.resolveEntity(entityId);

    if (!resolved) {
      throw new MetaApiError(`Entity ${entityId} was not found in this ad account`, 404);
    }

    const response = await this.request<{ success?: boolean; id?: string; status?: string }>({
      method: "POST",
      path: `/${entityId}`,
      params: {
        status: "PAUSED"
      }
    });

    return {
      id: response.id ?? entityId,
      status: response.status ?? "PAUSED",
      type: resolved.type,
      name: resolved.name
    };
  }

  async updateBudget(
    entityId: string,
    newDailyBudget: number,
    entityType?: Exclude<MetaEntityType, "ad">
  ): Promise<{ id: string; daily_budget_minor_units: number; type: MetaEntityType }> {
    const resolved = entityType ? this.rememberEntity({
      id: entityId,
      type: entityType,
      name: "",
      status: ""
    }) : await this.resolveEntity(entityId);

    if (!resolved) {
      throw new MetaApiError(`Entity ${entityId} was not found in this ad account`, 404);
    }

    if (resolved.type === "ad") {
      throw new MetaApiError("Budget can only be updated on campaigns or ad sets, not ads", 400);
    }

    const dailyBudgetMinorUnits = toBudgetMinorUnits(newDailyBudget);

    const response = await this.request<{ id?: string; daily_budget?: string }>({
      method: "POST",
      path: `/${entityId}`,
      params: {
        daily_budget: dailyBudgetMinorUnits
      }
    });

    return {
      id: response.id ?? entityId,
      daily_budget_minor_units: dailyBudgetMinorUnits,
      type: resolved.type
    };
  }

  async createCampaign(input: {
    campaignName: string;
    adsetName: string;
    adName: string;
    dailyBudget: number;
    destinationUrl: string;
    pageId: string;
    imageUrl: string;
    primaryText: string;
    headline: string;
    description?: string;
    instagramActorId?: string;
    urlTags?: string;
    callToActionType?: string;
    pixelId?: string;
    countries: string[];
    ageMin: number;
    ageMax: number;
    objective: string;
  }): Promise<CreatedCampaignTree> {
    const usesSalesObjective = input.objective === "OUTCOME_SALES" && Boolean(input.pixelId);
    const optimizationGoal = usesSalesObjective ? "OFFSITE_CONVERSIONS" : "LINK_CLICKS";
    const promotedObject = input.pixelId
      ? {
          pixel_id: input.pixelId,
          custom_event_type: usesSalesObjective ? "PURCHASE" : "PAGE_VIEW"
        }
      : undefined;

    // Safety invariant: every object created by this tool must remain paused by default.
    const campaign = await this.request<{ id: string; name?: string; status?: string }>({
      method: "POST",
      path: `/act_${this.config.adAccountId}/campaigns`,
      params: {
        name: input.campaignName,
        objective: input.objective,
        status: "PAUSED",
        special_ad_categories: JSON.stringify([]),
        is_adset_budget_sharing_enabled: false
      }
    });

    const adset = await this.request<{ id: string; name?: string; status?: string }>({
      method: "POST",
      path: `/act_${this.config.adAccountId}/adsets`,
      params: {
        name: input.adsetName,
        campaign_id: campaign.id,
        status: "PAUSED",
        daily_budget: toBudgetMinorUnits(input.dailyBudget),
        billing_event: "IMPRESSIONS",
        bid_strategy: "LOWEST_COST_WITHOUT_CAP",
        optimization_goal: optimizationGoal,
        destination_type: "WEBSITE",
        promoted_object: promotedObject ? JSON.stringify(promotedObject) : undefined,
        targeting: JSON.stringify({
          geo_locations: {
            countries: input.countries
          },
          age_min: input.ageMin,
          age_max: input.ageMax,
          publisher_platforms: ["facebook", "instagram"],
          facebook_positions: ["feed", "story"],
          instagram_positions: ["stream", "story"],
          targeting_automation: {
            advantage_audience: 0
          }
        })
      }
    });

    const objectStorySpec = {
      page_id: input.pageId,
      ...(input.instagramActorId ? { instagram_user_id: input.instagramActorId } : {}),
      link_data: {
        link: input.destinationUrl,
        message: input.primaryText,
        picture: input.imageUrl,
        name: input.headline,
        description: input.description,
        call_to_action: {
          type: input.callToActionType ?? "LEARN_MORE",
          value: {
            link: input.destinationUrl
          }
        }
      }
    };

    const creative = await this.request<{ id: string; name?: string; status?: string }>({
      method: "POST",
      path: `/act_${this.config.adAccountId}/adcreatives`,
      params: {
        name: `${input.campaignName} creative`,
        object_story_spec: JSON.stringify(objectStorySpec),
        url_tags: input.urlTags,
        degrees_of_freedom_spec: JSON.stringify({
          creative_features_spec: {
            standard_enhancements: {
              enroll_status: "OPT_OUT"
            }
          }
        })
      }
    });

    const ad = await this.request<{ id: string; name?: string; status?: string }>({
      method: "POST",
      path: `/act_${this.config.adAccountId}/ads`,
      params: {
        name: input.adName,
        adset_id: adset.id,
        status: "PAUSED",
        creative: JSON.stringify({
          creative_id: creative.id
        })
      }
    });

    return {
      campaign: {
        id: campaign.id,
        name: campaign.name ?? input.campaignName,
        status: campaign.status ?? "PAUSED"
      },
      adset: {
        id: adset.id,
        name: adset.name ?? input.adsetName,
        status: adset.status ?? "PAUSED",
        daily_budget: toBudgetMinorUnits(input.dailyBudget)
      },
      creative: {
        id: creative.id,
        name: creative.name ?? `${input.campaignName} creative`,
        status: creative.status ?? "PAUSED"
      },
      ad: {
        id: ad.id,
        name: ad.name ?? input.adName,
        status: ad.status ?? "PAUSED"
      }
    };
  }
}

export function sanitizeMetaErrorForLogs(error: unknown, secrets: string[]): unknown {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: redactString(error.message, secrets),
      stack: error.stack ? redactString(error.stack, secrets) : undefined
    };
  }

  return error;
}
