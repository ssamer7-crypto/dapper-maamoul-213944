// Shared username rules and result types (used by both the browser and the server route).

/** Roblox username rules: 3–20 chars, a–z / 0–9 / one underscore that is not at the start or end. */
export function isValidRobloxUsername(name: string): boolean {
  if (name.length < 3 || name.length > 20) return false
  if (!/^[A-Za-z0-9_]+$/.test(name)) return false
  if (name.startsWith('_') || name.endsWith('_')) return false
  if (name.split('_').length - 1 > 1) return false
  return true
}

export type CheckStatus = 'available' | 'taken' | 'uncertain'

/** Why a name ended up where it did. */
export type CheckReason =
  | 'valid' // Roblox validate endpoint returned code 0
  | 'in-use' // code 1, or an existing account was found
  | 'rejected' // Roblox refused the name for another reason (inappropriate, private info, …)
  | 'rate-limited' // HTTP 429 from Roblox
  | 'network' // timeout, connection error or 5xx
  | 'bad-response' // unexpected payload

export interface CheckResult {
  username: string
  status: CheckStatus
  reason: CheckReason
  /** Roblox validation code when one was returned. */
  code?: number
  /** True when trying again later could produce a definitive answer. */
  retryable: boolean
}

export interface CheckResponse {
  results: CheckResult[]
  /** Set when Roblox signalled a rate limit during this request. */
  rateLimited: boolean
  /** Seconds the client should wait before sending more requests. */
  retryAfter?: number
}

/** Max usernames the API accepts per request. */
export const MAX_PER_REQUEST = 10
