import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { appErrors, createLogger, type BurstLimiter, type UserId } from '@typist/core'

import { type ToolName } from './tool-policy'
import { toolError } from './tool-result'

const logger = createLogger('typist-mcp')

interface ToolExecutionContext {
  burst: BurstLimiter
  userId: UserId
}

/** A public client error, local or from the gateway over RPC, keeps its message; a 5xx stays generic. */
function expectedToolMessage(error: unknown): string | null {
  const resolved = appErrors.resolve(error)
  if (resolved === null || resolved.status >= 500) return null
  return resolved.payload.message
}

export async function executeTool(
  context: ToolExecutionContext,
  tool: ToolName,
  execute: () => Promise<CallToolResult>,
): Promise<CallToolResult> {
  try {
    const allowed = await context.burst.consume(`mcp:${tool}:${context.userId}`)
    if (!allowed) {
      logger.info('mcp_tool_rate_limited', { tool, userId: context.userId })
      return toolError('Rate limit exceeded. Retry in 60 seconds.')
    }

    return await execute()
  } catch (error) {
    const expected = expectedToolMessage(error)
    if (expected !== null) return toolError(expected)
    logger.error('mcp_tool_failed', { error, userId: context.userId, details: { tool } })
    return toolError('Something went wrong')
  }
}
