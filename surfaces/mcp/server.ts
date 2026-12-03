import crypto from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE
} from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import type { CsvDataset } from '../../src/analytics/exporter';
import type { QuotaResetSchedule, TimeRangeKey } from '../../src/scanner/types';
import { getDashboardHtml } from '../../src/ui/webviewHtml';
import type { DashboardStateMessage } from '../shared/bridgeTypes';
import { formatCompactTextSummary, MeterRuntime } from '../shared/runtime';

declare const __MCP_APP_BRIDGE_CODE__: string | undefined;

const APP_RESOURCE_URI = 'ui://token-meter/dashboard.html';
const MAX_INLINE_RESULT_BYTES = 450_000;

function trimSnapshotForToolResult(stateMsg: DashboardStateMessage): DashboardStateMessage {
  const serialized = JSON.stringify(stateMsg);
  if (Buffer.byteLength(serialized, 'utf8') <= MAX_INLINE_RESULT_BYTES) {
    return stateMsg;
  }
  return {
    ...stateMsg,
    snapshot: {
      ...stateMsg.snapshot,
      conversations: stateMsg.snapshot.conversations.slice(0, 50)
    }
  };
}

export interface CreateMcpServerOptions {
  bridgeScript?: string;
}

export function createMcpServer(
  runtime: MeterRuntime,
  options: CreateMcpServerOptions = {}
): McpServer {
  const bridgeScript =
    options.bridgeScript ??
    (typeof __MCP_APP_BRIDGE_CODE__ === 'string' ? __MCP_APP_BRIDGE_CODE__ : '');

  const server = new McpServer({
    name: 'antigravity-token-meter',
    version: '1.2.0'
  });

  registerAppResource(
    server,
    'Antigravity Token Meter Dashboard',
    APP_RESOURCE_URI,
    {
      description: 'Interactive 4-tab local LLM token & quota telemetry dashboard',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: false
        }
      }
    },
    async () => {
      const nonce = crypto.randomBytes(16).toString('hex');
      const html = getDashboardHtml(nonce, {
        hostMode: 'mcp-app',
        bridgeScript
      });
      return {
        contents: [
          {
            uri: APP_RESOURCE_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: html,
            _meta: {
              ui: {
                prefersBorder: false
              }
            }
          }
        ]
      };
    }
  );

  registerAppTool(
    server,
    'open_token_meter',
    {
      title: 'Token Meter',
      description:
        'Open the live Antigravity Token Meter dashboard and summarize local LLM token usage, context window health, quota reset progress, burn rate, and API-equivalent cost estimates (100% read-only local logs).',
      inputSchema: {
        period: z
          .enum(['sinceReset', 'last5h', 'today', 'last7d', 'last30d', 'allTime'])
          .optional()
          .describe('Optional summary period for the text response (defaults to today).'),
        privacyMode: z
          .boolean()
          .optional()
          .describe('Optional override to mask conversation titles and workspace names.')
      },
      _meta: {
        ui: {
          resourceUri: APP_RESOURCE_URI
        },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'Token Meter' },
            { type: 'global', title: 'Token Meter' }
          ]
        }
      }
    },
    async (args) => {
      if (typeof args.privacyMode === 'boolean') {
        await runtime.setPrivacyMode(args.privacyMode);
      }
      const stateMsg = await runtime.scan();
      const period: TimeRangeKey = args.period ?? 'today';
      const summaryText = formatCompactTextSummary(
        stateMsg.snapshot,
        period,
        stateMsg.privacyMode
      );
      const bounded = trimSnapshotForToolResult(stateMsg);

      return {
        content: [{ type: 'text', text: summaryText }],
        structuredContent: bounded as unknown as Record<string, unknown>
      };
    }
  );

  server.registerTool(
    'atm_get_snapshot',
    {
      title: 'Get Full Token Snapshot',
      description: 'App-only tool that scans local transcript logs and returns the full UsageSnapshot.',
      inputSchema: {},
      _meta: {
        ui: {
          visibility: ['app']
        }
      }
    },
    async () => {
      const stateMsg = await runtime.scan();
      return {
        content: [{ type: 'text', text: 'Snapshot refreshed.' }],
        structuredContent: stateMsg as unknown as Record<string, unknown>
      };
    }
  );

  server.registerTool(
    'atm_inspect_conversation',
    {
      title: 'Inspect Conversation Spikes',
      description: 'App-only tool returning step-by-step context delta and tool blame analysis.',
      inputSchema: {
        conversationId: z.string().min(1)
      },
      _meta: {
        ui: {
          visibility: ['app']
        }
      }
    },
    async ({ conversationId }) => {
      const detail = runtime.inspectConversation(conversationId);
      return {
        content: [{ type: 'text', text: detail ? 'Conversation loaded.' : 'Conversation not found.' }],
        structuredContent: { detail } as unknown as Record<string, unknown>
      };
    }
  );

  server.registerTool(
    'atm_set_privacy_mode',
    {
      title: 'Set Privacy Mode',
      description: 'App-only tool to persist privacy/screenshot masking mode.',
      inputSchema: {
        enabled: z.boolean()
      },
      _meta: {
        ui: {
          visibility: ['app']
        }
      }
    },
    async ({ enabled }) => {
      const stateMsg = await runtime.setPrivacyMode(enabled);
      return {
        content: [{ type: 'text', text: `Privacy mode ${enabled ? 'enabled' : 'disabled'}.` }],
        structuredContent: stateMsg as unknown as Record<string, unknown>
      };
    }
  );

  server.registerTool(
    'atm_mark_quota_reset',
    {
      title: 'Mark Quota Reset Now',
      description: 'App-only tool to set a manual quota reset timestamp to now.',
      inputSchema: {},
      _meta: {
        ui: {
          visibility: ['app']
        }
      }
    },
    async () => {
      const stateMsg = await runtime.markQuotaResetNow();
      return {
        content: [{ type: 'text', text: 'Manual quota reset marker updated.' }],
        structuredContent: stateMsg as unknown as Record<string, unknown>
      };
    }
  );

  server.registerTool(
    'atm_update_quota_config',
    {
      title: 'Update Quota Reset Schedule',
      description: 'App-only tool to update quota reset window settings.',
      inputSchema: {
        schedule: z.enum(['auto5h', 'customCycle', 'daily', 'weekly', 'manual', 'rolling5h']),
        resetHour: z.number().int().min(0).max(23).optional(),
        resetMinute: z.number().int().min(0).max(59).optional(),
        resetWeekday: z.number().int().min(0).max(6).optional(),
        cycleHours: z.number().int().min(1).max(720).optional(),
        nextResetInMinutes: z.number().int().min(1).max(720 * 60).optional(),
        manualResetAtMs: z.number().finite().optional()
      },
      _meta: {
        ui: {
          visibility: ['app']
        }
      }
    },
    async (args) => {
      const stateMsg = await runtime.updateQuotaConfig({
        schedule: args.schedule as QuotaResetSchedule,
        resetHour: args.resetHour,
        resetMinute: args.resetMinute,
        resetWeekday: args.resetWeekday,
        cycleHours: args.cycleHours,
        nextResetInMinutes: args.nextResetInMinutes,
        manualResetAtMs: args.manualResetAtMs
      });
      return {
        content: [{ type: 'text', text: 'Quota reset configuration saved.' }],
        structuredContent: stateMsg as unknown as Record<string, unknown>
      };
    }
  );

  server.registerTool(
    'atm_export_data',
    {
      title: 'Export Token Usage Report',
      description: 'App-only tool to save anonymized or full JSON/CSV usage reports to the plugin data directory.',
      inputSchema: {
        format: z.enum(['json', 'csv']),
        dataset: z.enum(['conversations', 'daily', 'models']).optional(),
        anonymize: z.boolean().optional()
      },
      _meta: {
        ui: {
          visibility: ['app']
        }
      }
    },
    async ({ format, dataset, anonymize }) => {
      const saved = await runtime.exportDataToDisk(
        format,
        (dataset ?? 'conversations') as CsvDataset,
        anonymize
      );
      return {
        content: [{ type: 'text', text: `Exported to ${saved.filePath}` }],
        structuredContent: {
          filePath: saved.filePath,
          filename: saved.filename,
          mimeType: saved.mimeType
        } as Record<string, unknown>
      };
    }
  );

  return server;
}

function parseServerArgs(argv: string[]): { dataDir?: string; brainPaths: string[] } {
  let dataDir: string | undefined;
  const brainPaths: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--data-dir=')) {
      dataDir = arg.slice('--data-dir='.length);
    } else if (arg === '--data-dir' && argv[i + 1]) {
      dataDir = argv[++i];
    } else if (arg.startsWith('--brain-path=')) {
      brainPaths.push(arg.slice('--brain-path='.length));
    } else if (arg === '--brain-path' && argv[i + 1]) {
      brainPaths.push(argv[++i]);
    }
  }

  return { dataDir, brainPaths };
}

async function runStdioServer(): Promise<void> {
  const parsed = parseServerArgs(process.argv.slice(2));
  const runtime = new MeterRuntime({
    dataDir: parsed.dataDir,
    extraBrainPaths: parsed.brainPaths
  });
  await runtime.init();

  const server = createMcpServer(runtime);
  const transport = new StdioServerTransport();

  const shutdown = async () => {
    try {
      await runtime.dispose();
      await server.close();
    } catch (err) {
      console.error('[antigravity-token-meter] Shutdown error:', err);
    }
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown();
  });
  process.on('SIGTERM', () => {
    void shutdown();
  });

  await server.connect(transport);
}

if (
  typeof require !== 'undefined' &&
  typeof module !== 'undefined' &&
  require.main === module &&
  !process.env.VITEST
) {
  runStdioServer().catch((err) => {
    console.error('[antigravity-token-meter] Fatal MCP server error:', err);
    process.exit(1);
  });
}
