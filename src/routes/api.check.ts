import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import {
  MAX_PER_REQUEST,
  isValidRobloxUsername,
  type CheckResponse,
  type CheckResult,
} from '@/lib/roblox-rules'

/**
 * POST /api/check  { usernames: string[] }  (max 10 per request)
 *
 * Checks username availability with Roblox's own public, unauthenticated endpoints:
 *  1. users.roblox.com/v1/usernames/users  – one batched lookup that finds names already owned by an account.
 *  2. auth.roblox.com/v1/usernames/validate – the same check Roblox's sign-up form runs, for the remaining names.
 *
 * A name is reported "available" ONLY when the validate endpoint answers code 0.
 * Anything that fails, times out or is rate limited is reported "uncertain" — never available.
 */

const input = z.object({
  usernames: z
    .array(z.string().trim().min(3).max(20))
    .min(1)
    .max(MAX_PER_REQUEST),
})

const UPSTREAM_TIMEOUT_MS = 7000
const VALIDATE_CONCURRENCY = 3
const VALIDATE_URL = 'https://auth.roblox.com/v1/usernames/validate'
const LOOKUP_URL = 'https://users.roblox.com/v1/usernames/users'

class RateLimitError extends Error {
  retryAfter: number
  constructor(retryAfter: number) {
    super('rate limited')
    this.retryAfter = retryAfter
  }
}

function parseRetryAfter(res: Response): number {
  const header =
    res.headers.get('retry-after') ?? res.headers.get('x-ratelimit-reset')
  const seconds = header ? Number.parseInt(header, 10) : Number.NaN
  if (!Number.isFinite(seconds)) return 15
  return Math.min(60, Math.max(3, seconds))
}

async function fetchWithTimeout(
  url: string,
  init: Omit<RequestInit, 'headers'> & { headers?: Record<string, string> } = {},
) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: { accept: 'application/json', ...(init.headers ?? {}) },
    })
  } finally {
    clearTimeout(timer)
  }
}

/** Returns the lower-cased names that already belong to an account. Throws on failure. */
async function lookupExisting(names: string[]): Promise<Set<string>> {
  const res = await fetchWithTimeout(LOOKUP_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ usernames: names, excludeBannedUsers: false }),
  })
  if (res.status === 429) throw new RateLimitError(parseRetryAfter(res))
  if (!res.ok) throw new Error(`lookup ${res.status}`)
  const body = (await res.json()) as {
    data?: Array<{ requestedUsername?: string; name?: string }>
  }
  if (!body || !Array.isArray(body.data)) throw new Error('lookup payload')
  const found = new Set<string>()
  for (const user of body.data) {
    if (typeof user.requestedUsername === 'string')
      found.add(user.requestedUsername.toLowerCase())
    if (typeof user.name === 'string') found.add(user.name.toLowerCase())
  }
  return found
}

async function validateName(username: string): Promise<CheckResult> {
  const url = new URL(VALIDATE_URL)
  url.searchParams.set('request.username', username)
  url.searchParams.set('request.birthday', '2000-01-01T00:00:00.000Z')
  url.searchParams.set('request.context', 'Signup')

  let res: Response
  try {
    res = await fetchWithTimeout(url.toString())
  } catch {
    return { username, status: 'uncertain', reason: 'network', retryable: true }
  }

  if (res.status === 429) throw new RateLimitError(parseRetryAfter(res))
  if (res.status >= 500) {
    return { username, status: 'uncertain', reason: 'network', retryable: true }
  }
  if (!res.ok) {
    return {
      username,
      status: 'uncertain',
      reason: 'bad-response',
      retryable: true,
    }
  }

  let body: { code?: unknown }
  try {
    body = (await res.json()) as { code?: unknown }
  } catch {
    return {
      username,
      status: 'uncertain',
      reason: 'bad-response',
      retryable: true,
    }
  }

  const code = typeof body?.code === 'number' ? body.code : undefined
  if (code === 0)
    return { username, status: 'available', reason: 'valid', code, retryable: false }
  if (code === 1)
    return { username, status: 'taken', reason: 'in-use', code, retryable: false }
  if (typeof code === 'number')
    return { username, status: 'taken', reason: 'rejected', code, retryable: false }
  return {
    username,
    status: 'uncertain',
    reason: 'bad-response',
    retryable: true,
  }
}

async function checkBatch(names: string[]): Promise<CheckResponse> {
  const results = new Map<string, CheckResult>()
  let rateLimited = false
  let retryAfter: number | undefined

  // Step 1: batched lookup of existing accounts (cheap, one request).
  let existing = new Set<string>()
  try {
    existing = await lookupExisting(names)
  } catch (err) {
    if (err instanceof RateLimitError) {
      rateLimited = true
      retryAfter = err.retryAfter
    }
    // On any lookup failure, fall back to validating every name.
  }
  for (const name of names) {
    if (existing.has(name.toLowerCase())) {
      results.set(name, {
        username: name,
        status: 'taken',
        reason: 'in-use',
        code: 1,
        retryable: false,
      })
    }
  }

  // Step 2: sign-up validation for the rest. Stop issuing calls as soon as Roblox rate-limits us.
  const queue = names.filter((n) => !results.has(n))
  let stop = rateLimited
  const worker = async () => {
    while (queue.length > 0 && !stop) {
      const name = queue.shift()!
      try {
        results.set(name, await validateName(name))
      } catch (err) {
        if (err instanceof RateLimitError) {
          stop = true
          rateLimited = true
          retryAfter = Math.max(retryAfter ?? 0, err.retryAfter)
        }
        results.set(name, {
          username: name,
          status: 'uncertain',
          reason: err instanceof RateLimitError ? 'rate-limited' : 'network',
          retryable: true,
        })
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(VALIDATE_CONCURRENCY, queue.length) }, worker),
  )

  // Anything not reached because of the rate limit stays uncertain.
  for (const name of names) {
    if (!results.has(name)) {
      results.set(name, {
        username: name,
        status: 'uncertain',
        reason: 'rate-limited',
        retryable: true,
      })
    }
  }

  return {
    results: names.map((n) => results.get(n)!),
    rateLimited,
    retryAfter,
  }
}

export const Route = createFileRoute('/api/check')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: unknown
        try {
          body = await request.json()
        } catch {
          return Response.json({ error: 'Invalid JSON' }, { status: 400 })
        }
        const parsed = input.safeParse(body)
        if (!parsed.success) {
          return Response.json(
            { error: `Send 1–${MAX_PER_REQUEST} usernames` },
            { status: 400 },
          )
        }

        const unique = Array.from(new Set(parsed.data.usernames))
        const invalid = unique.filter((n) => !isValidRobloxUsername(n))
        if (invalid.length > 0) {
          return Response.json(
            { error: 'Invalid username format', invalid },
            { status: 400 },
          )
        }

        const payload = await checkBatch(unique)
        return Response.json(payload, {
          headers: { 'cache-control': 'no-store' },
        })
      },
    },
  },
})
