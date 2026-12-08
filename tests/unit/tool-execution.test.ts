import { EntityNotFoundError, userIdSchema, type BurstLimiter } from '@typist/core'

import { executeTool } from '../../src/entrypoints/tools/tool-execution'
import { describe, expect, it, vi } from './test'

const userId = userIdSchema.parse('a'.repeat(32))

describe('executeTool', () => {
  it('returns a retry hint when the burst limiter denies', async () => {
    const burst = { consume: vi.fn<BurstLimiter['consume']>().mockResolvedValue(false) }
    const execute = vi.fn()

    const result = await executeTool({ burst, userId }, 'search_transcripts', execute)

    expect(result.isError).toBe(true)
    expect(result.content[0]).toEqual({
      type: 'text',
      text: 'Rate limit exceeded. Retry in 60 seconds.',
    })
    expect(execute).not.toHaveBeenCalled()
    expect(burst.consume).toHaveBeenCalledWith(`mcp:search_transcripts:${userId}`)
  })
})

describe('executeTool failures', () => {
  const burst = { consume: vi.fn<BurstLimiter['consume']>().mockResolvedValue(true) }

  it('shows the message of a public client error', async () => {
    const result = await executeTool({ burst, userId }, 'read_transcript', async () => {
      throw new EntityNotFoundError('Transcript not found')
    })

    expect(result.isError).toBe(true)
    expect(result.content[0]).toEqual({ type: 'text', text: 'Transcript not found' })
  })

  it('shows the message of a public error that crossed Workers RPC', async () => {
    const remote = Object.assign(new Error('Free tier quota exceeded'), {
      _tag: 'BillingError',
      billingCode: 'QUOTA_EXCEEDED',
      remote: true,
    })

    const result = await executeTool({ burst, userId }, 'read_transcript', async () => {
      throw remote
    })

    expect(result.content[0]).toEqual({ type: 'text', text: 'Free tier quota exceeded' })
  })

  it('hides the message of an unknown failure', async () => {
    const result = await executeTool({ burst, userId }, 'read_transcript', async () => {
      throw new TypeError('D1 binding failed')
    })

    expect(result.content[0]).toEqual({ type: 'text', text: 'Something went wrong' })
  })
})
