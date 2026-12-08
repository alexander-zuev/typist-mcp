import { WorkerEntrypoint } from 'cloudflare:workers'

/**
 * Test stand-in for the main worker's side of the frozen contract
 * (`McpGatewayContract`). Behavior is keyed off inputs so tests stay declarative:
 * - cookie `typist_session=<userId>` resolves a session; `typist_anon=1` marks it anonymous
 * - transcript id ending in `404` throws a tagged EntityNotFoundError
 * - userId containing `gatewaydown` throws an untagged infrastructure failure
 */

const NOT_FOUND_ID = '00000000-0000-4000-8000-000000000404'

// Workers RPC keeps own properties such as `_tag` on a thrown error
class TaggedError extends Error {
  constructor(tag, message) {
    super(message)
    this._tag = tag
    this.classification = 'terminal'
  }
}

const unavailable = () => {
  throw new Error('D1 unavailable')
}
const notFound = () => {
  throw new TaggedError('EntityNotFoundError', 'Transcript not found')
}

const ITEMS = (userId) => [
  {
    id: '11111111-1111-4111-8111-111111111111',
    displayName: `Mining Conference Keynote (owner ${userId})`,
    duration: 3600,
    uploadedAt: '2026-07-20T10:00:00.000Z',
    category: 'lecture',
    topics: ['mining', 'copper'],
    locked: false,
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    displayName: 'Locked Earnings Call',
    duration: 1800,
    uploadedAt: '2026-07-19T09:00:00.000Z',
    category: null,
    topics: null,
    locked: true,
  },
]

const META = {
  displayName: 'Mining Conference Keynote',
  language: 'en',
  duration: 3600,
  category: 'lecture',
  topics: ['mining'],
  locked: false,
}

export class McpGateway extends WorkerEntrypoint {
  async getSession(cookieHeader) {
    const match = /typist_session=([^;\s]+)/.exec(cookieHeader)
    if (!match) return null
    return { userId: match[1], isAnonymous: /typist_anon=1/.test(cookieHeader) }
  }

  async searchTranscripts(userId, input) {
    if (userId.includes('gatewaydown')) unavailable()
    return {
      items: ITEMS(`${userId} query=${input.query ?? 'none'}`),
      nextCursor: input.cursor ? undefined : 'cursor-page-2',
    }
  }

  async readTranscript(userId, input) {
    if (userId.includes('gatewaydown')) unavailable()
    if (input.id === NOT_FOUND_ID) return { kind: 'not_found', id: input.id }
    return {
      kind: 'found',
      id: input.id,
      ...META,
      // Mirrors the real gateway: with includeSegments the timestamps are woven into
      // the rendered text itself, not returned as a separate index to reassemble.
      text: `${input.includeSegments ? '[0:00] ' : ''}chunk for ${userId} offset=${input.offset} maxChars=${input.maxChars} format=${input.format}`,
      offset: input.offset,
      nextOffset: input.offset === 0 ? input.maxChars : undefined,
      totalChars: 100_000,
      truncated: input.offset === 0,
      ...(input.includeSegments
        ? { segments: [{ id: 0, start: 0, end: 1.5, text: 'chunk for', speakerId: 'A' }] }
        : {}),
    }
  }

  async downloadTranscript(userId, input) {
    if (userId.includes('gatewaydown')) unavailable()
    if (input.id === NOT_FOUND_ID) notFound()
    return {
      downloadUrl: 'https://r2.test/export.txt?sig=abc',
      expiresAt: '2026-07-24T20:00:00.000Z',
      format: input.format,
    }
  }
}

export default {
  fetch() {
    return new Response('fixture worker', { status: 404 })
  },
}
