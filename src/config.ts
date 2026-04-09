import dotenv from "dotenv";
import { z } from "zod";

process.env.DOTENV_CONFIG_QUIET = "true";
dotenv.config();

const envSchema = z.object({
  META_APP_ID: z.string().min(1, "META_APP_ID is required"),
  META_APP_SECRET: z.string().min(1, "META_APP_SECRET is required"),
  META_ACCESS_TOKEN: z.string().min(1, "META_ACCESS_TOKEN is required"),
  META_AD_ACCOUNT_ID: z.string().min(1, "META_AD_ACCOUNT_ID is required"),
  META_API_VERSION: z.string().default("v25.0")
});

export type MetaEnv = Readonly<{
  appId: string;
  appSecret: string;
  accessToken: string;
  adAccountId: string;
  apiVersion: string;
}>;

function normalizeAdAccountId(input: string): string {
  const trimmed = input.trim();
  return trimmed.startsWith("act_") ? trimmed.slice(4) : trimmed;
}

export function loadConfig(): MetaEnv {
  const parsed = envSchema.parse(process.env);

  return {
    appId: parsed.META_APP_ID,
    appSecret: parsed.META_APP_SECRET,
    accessToken: parsed.META_ACCESS_TOKEN,
    adAccountId: normalizeAdAccountId(parsed.META_AD_ACCOUNT_ID),
    apiVersion: parsed.META_API_VERSION
  };
}
