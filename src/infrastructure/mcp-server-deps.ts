import {
  WorkersBurstLimiter,
  type BurstLimiter,
  type McpGatewayContract,
  type PostHogAnalyticsService,
} from '@typist/core'
import { KVClient } from 'better-ship/cloudflare/kv-client'

import { createAnalyticsService } from './analytics/create-analytics-service'
import { OAuthStateReplayStore } from './auth/oauth-state-replay-store'

export interface McpServerExecutionContext {
  waitUntil(promise: Promise<unknown>): void
}

export interface McpServerDeps {
  env: McpEnv
  executionCtx: McpServerExecutionContext
  stores: {
    oauthStateReplay: OAuthStateReplayStore
  }
  clients: {
    gateway: McpGatewayContract
  }
  services: {
    analytics: PostHogAnalyticsService
  }
  burst: BurstLimiter
}

/** Composition root shared by the OAuth Worker and the MCP Durable Object. */
export function createMcpServerDeps(
  env: McpEnv,
  executionCtx: McpServerExecutionContext,
): McpServerDeps {
  const gateway = env.TYPIST_GATEWAY as typeof env.TYPIST_GATEWAY & McpGatewayContract
  const oauthKv = new KVClient(env.OAUTH_KV)

  return {
    env,
    executionCtx,
    stores: {
      oauthStateReplay: new OAuthStateReplayStore(oauthKv),
    },
    clients: {
      gateway,
    },
    services: {
      analytics: createAnalyticsService(env, executionCtx),
    },
    burst: new WorkersBurstLimiter(env.MCP_BURST_60_PER_MIN),
  }
}
