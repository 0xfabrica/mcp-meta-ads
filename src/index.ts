#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { generateDiagnosticsReport } from "./diagnostics.js";
import { logSafeError } from "./logger.js";
import { MetaApiClient } from "./meta-api.js";
import { registerMetaAdsTools } from "./tools.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const api = new MetaApiClient(config);
  const command = process.argv[2];

  if (command === "doctor" || command === "diagnose") {
    const report = await generateDiagnosticsReport(api);
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  const server = new McpServer({
    name: "mcp-meta-ads",
    version: "1.0.0"
  });

  registerMetaAdsTools(server, api, [config.accessToken, config.appSecret]);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  logSafeError("Fatal startup error", error, []);
  process.exitCode = 1;
});
