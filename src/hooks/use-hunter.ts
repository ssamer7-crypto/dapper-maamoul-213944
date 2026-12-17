import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { generateUsernames } from '@/lib/generator'
import {
  MAX_PER_REQUEST,
  type CheckReason,
  type CheckResponse,
} from '@/lib/roblox-rules'
import { KEYS, readJSON, removeKey, storageAvailable, writeJSON } from '@/lib/storage'

export type ItemStatus = 'pending' | 'available' | 'taken' | 'uncertain'

export interface Item {
  /** username */
  n: string
  s: ItemStatus
  r?: CheckReason
  /** Roblox validation code */
  c?: number
  /** failed attempts (network / bad response) */
  a: number
  /** time the final result was recorded */
  t?: number
}

export type RunState = 'idle' | 'running' | 'paused' | 'done'

export interface Session {
  v: 1
  id: string
  createdAt: number
  patterns: string[]
  items: Item[]
  runState: RunState
}

export interface Settings {
  patterns: string[]
  count: number
  skipSeen: boolean
}

export interface VaultEntry {
  n: string
  t: number
}

export const MAX_BATCH = 1000
const MAX_ATTEMPTS = 5
const MIN_PACE_MS = 600
const MAX_PACE_MS = 5000
const REQUEST_TIMEOUT_MS = 30000
const MAX_CLIENT_FAILURES = 6
const SEEN_CAP = 40000
const VAULT_CAP = 3000

export const DEFAULT_SETTINGS: Settings = {
  patterns: ['q-mixed', 's-2l2d', 's-3l-us'],
  count: 200,
  skipSeen: true,
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type WakeLockSentinelLike = { release: () => Promise<void> }

export function useHunter() {
  const [hydrated, setHydrated] = useState(false)
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS)
  const [session, setSession] = useState<Session | null>(null)
  const [vault, setVault] = useState<VaultEntry[]>([])
  const [seenCount, setSeenCount] = useState(0)
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const [restored, setRestored] = useState(false)
  const [connectionIssue, setConnectionIssue] = useState(false)
  const [persistent, setPersistent] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  const [rate, setRate] = useState(0) // names / minute

  const sessionRef = useRef<Session | null>(null)
  const seenRef = useRef<Set<string>>(new Set())
  const vaultRef = useRef<VaultEntry[]>([])
  const loopToken = useRef(0)
  const paceRef = useRef(MIN_PACE_MS)
  const finishTimes = useRef<number[]>([])
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wakeLock = useRef<WakeLockSentinelLike | null>(null)
  const onDoneRef = useRef<((s: Session) => void) | null>(null)

  // ---------- persistence ----------
  const flushSave = useCallback(() => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    if (sessionRef.current) writeJSON(KEYS.session, sessionRef.current)
    writeJSON(KEYS.seen, Array.from(seenRef.current).slice(-SEEN_CAP))
    writeJSON(KEYS.vault, vaultRef.current)
  }, [])

  const scheduleSave = useCallback(() => {
    if (saveTimer.current) return
    saveTimer.current = setTimeout(flushSave, 800)
  }, [flushSave])

  const commit = useCallback(
    (next: Session | null) => {
      sessionRef.current = next
      setSession(next ? { ...next } : null)
      scheduleSave()
    },
    [scheduleSave],
  )

  // Load once in the browser (never during render — avoids hydration mismatch).
  useEffect(() => {
    setPersistent(storageAvailable())
    const savedSettings = readJSON<Settings>(KEYS.settings, DEFAULT_SETTINGS)
    setSettingsState({ ...DEFAULT_SETTINGS, ...savedSettings })
    const seen = readJSON<string[]>(KEYS.seen, [])
    seenRef.current = new Set(Array.isArray(seen) ? seen : [])
    setSeenCount(seenRef.current.size)
    const v = readJSON<VaultEntry[]>(KEYS.vault, [])
    vaultRef.current = Array.isArray(v) ? v : []
    setVault(vaultRef.current)
    const saved = readJSON<Session | null>(KEYS.session, null)
    if (saved && saved.v === 1 && Array.isArray(saved.items)) {
      const hasPending = saved.items.some((i) => i.s === 'pending')
      if (saved.runState === 'running') {
        saved.runState = hasPending ? 'paused' : 'done'
        if (hasPending) setRestored(true)
      } else if (saved.runState === 'paused' && hasPending) {
        setRestored(true)
      }
      sessionRef.current = saved
      setSession({ ...saved })
    }
    setHydrated(true)
  }, [])

  // Save immediately when Safari hides / unloads the page.
  useEffect(() => {
    const onHide = () => flushSave()
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushSave()
      else if (sessionRef.current?.runState === 'running') void acquireWakeLock()
    }
    window.addEventListener('pagehide', onHide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onHide)
      document.removeEventListener('visibilitychange', onVisibility)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flushSave])

  // Ticker for countdowns / speed while running.
  const running = session?.runState === 'running'
  useEffect(() => {
    if (!running && cooldownUntil < Date.now()) return
    const id = setInterval(() => {
      const t = Date.now()
      setNow(t)
      finishTimes.current = finishTimes.current.filter((x) => t - x < 60000)
      setRate(finishTimes.current.length)
    }, 1000)
    return () => clearInterval(id)
  }, [running, cooldownUntil])

  const setSettings = useCallback((patch: Partial<Settings>) => {
    setSettingsState((prev) => {
      const next = { ...prev, ...patch }
      writeJSON(KEYS.settings, next)
      return next
    })
  }, [])

  // ---------- wake lock (keeps iPhone screen on while scanning, iOS 16.4+) ----------
  async function acquireWakeLock() {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> }
      }
      if (nav.wakeLock && !wakeLock.current) {
        wakeLock.current = await nav.wakeLock.request('screen')
      }
    } catch {
      wakeLock.current = null
    }
  }
  function releaseWakeLock() {
    const lock = wakeLock.current
    wakeLock.current = null
    lock?.release().catch(() => {})
  }

  // ---------- engine ----------
  const applyResults = useCallback((res: CheckResponse) => {
    const s = sessionRef.current
    if (!s) return
    const byName = new Map(res.results.map((r) => [r.username, r]))
    const t = Date.now()
    const items = s.items.map((item) => {
      const r = byName.get(item.n)
      if (!r || item.s !== 'pending') return item
      if (r.status === 'available' || r.status === 'taken') {
        finishTimes.current.push(t)
        seenRef.current.add(item.n)
        if (r.status === 'available' && !vaultRef.current.some((v) => v.n === item.n)) {
          vaultRef.current = [{ n: item.n, t }, ...vaultRef.current].slice(0, VAULT_CAP)
        }
        return { ...item, s: r.status, r: r.reason, c: r.code, t }
      }
      // Uncertain. Rate-limited names weren't actually checked, so they don't use up an attempt.
      if (r.reason === 'rate-limited') return { ...item, r: r.reason }
      const attempts = item.a + 1
      if (!r.retryable || attempts >= MAX_ATTEMPTS) {
        finishTimes.current.push(t)
        return { ...item, s: 'uncertain' as const, r: r.reason, a: attempts, t }
      }
      return { ...item, a: attempts, r: r.reason }
    })
    sessionRef.current = { ...s, items }
    setSeenCount(seenRef.current.size)
    setVault(vaultRef.current)
  }, [])

  const runLoop = useCallback(
    async (token: number) => {
      let clientFailures = 0
      let rateHits = 0
      await acquireWakeLock()

      const alive = () =>
        token === loopToken.current && sessionRef.current?.runState === 'running'
      const wait = async (ms: number) => {
        const end = Date.now() + ms
        while (Date.now() < end && alive()) await sleep(Math.min(250, end - Date.now()))
      }

      while (alive()) {
        const s = sessionRef.current!
        const sessionId = s.id
        const batch = s.items
          .filter((i) => i.s === 'pending')
          .slice(0, MAX_PER_REQUEST)
          .map((i) => i.n)

        if (batch.length === 0) {
          const done = { ...s, runState: 'done' as const }
          commit(done)
          flushSave()
          releaseWakeLock()
          onDoneRef.current?.(done)
          return
        }

        let response: CheckResponse | null = null
        try {
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
          const res = await fetch('/api/check', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ usernames: batch }),
            signal: controller.signal,
            cache: 'no-store',
          })
          clearTimeout(timer)
          if (res.ok) response = (await res.json()) as CheckResponse
          else if (res.status === 400) {
            // Should never happen with generated names: mark them uncertain instead of looping.
            response = {
              rateLimited: false,
              results: batch.map((username) => ({
                username,
                status: 'uncertain',
                reason: 'bad-response',
                retryable: false,
              })),
            }
          }
        } catch {
          response = null
        }

        // A request that finishes after "pause" still carries real answers: keep them,
        // unless the batch was cleared or replaced meanwhile.
        if (token !== loopToken.current) {
          if (response && sessionRef.current?.id === sessionId) {
            applyResults(response)
            commit(sessionRef.current)
          }
          return
        }

        if (!response) {
          // Our own request failed (offline, Safari backgrounded the tab, function timeout).
          // Names keep their attempts — nothing was learned about them.
          clientFailures++
          setConnectionIssue(true)
          if (clientFailures >= MAX_CLIENT_FAILURES) {
            commit({ ...sessionRef.current!, runState: 'paused' })
            flushSave()
            releaseWakeLock()
            return
          }
          await wait(Math.min(30000, 1500 * 2 ** clientFailures))
          continue
        }

        clientFailures = 0
        setConnectionIssue(false)
        applyResults(response)
        commit(sessionRef.current)

        // Stop the run as soon as Roblox confirms an available username.
        const foundAvailable = sessionRef.current?.items.some((item) => item.s === 'available')
        if (foundAvailable) {
          const done = { ...sessionRef.current!, runState: 'done' as const }
          loopToken.current++
          commit(done)
          flushSave()
          releaseWakeLock()
          onDoneRef.current?.(done)
          return
        }

        if (response.rateLimited) {
          rateHits++
          paceRef.current = Math.min(MAX_PACE_MS, paceRef.current * 1.6)
          const cool = Math.min(
            90,
            Math.max(response.retryAfter ?? 10, 5 * 2 ** (rateHits - 1)),
          )
          const until = Date.now() + cool * 1000
          setCooldownUntil(until)
          setNow(Date.now())
          await wait(cool * 1000)
          setCooldownUntil(0)
        } else {
          rateHits = 0
          paceRef.current = Math.max(MIN_PACE_MS, paceRef.current * 0.92)
          await wait(paceRef.current)
        }
      }
      releaseWakeLock()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [applyResults, commit, flushSave],
  )

  const startLoop = useCallback(() => {
    const s = sessionRef.current
    if (!s) return
    loopToken.current++
    setRestored(false)
    setConnectionIssue(false)
    commit({ ...s, runState: 'running' })
    void runLoop(loopToken.current)
  }, [commit, runLoop])

  // ---------- public actions ----------
  const start = useCallback(
    (opts: Settings): { generated: number } => {
      const count = Math.max(1, Math.min(MAX_BATCH, Math.floor(opts.count)))
      const names = generateUsernames(
        opts.patterns,
        count,
        opts.skipSeen ? seenRef.current : new Set(),
      )
      if (names.length === 0) return { generated: 0 }
      loopToken.current++
      finishTimes.current = []
      paceRef.current = MIN_PACE_MS
      const s: Session = {
        v: 1,
        id: Date.now().toString(36),
        createdAt: Date.now(),
        patterns: opts.patterns,
        items: names.map((n) => ({ n, s: 'pending', a: 0 })),
        runState: 'paused',
      }
      sessionRef.current = s
      startLoop()
      flushSave()
      return { generated: names.length }
    },
    [startLoop, flushSave],
  )

  const pause = useCallback(() => {
    const s = sessionRef.current
    if (!s || s.runState !== 'running') return
    loopToken.current++
    setCooldownUntil(0)
    commit({ ...s, runState: 'paused' })
    flushSave()
    releaseWakeLock()
  }, [commit, flushSave])

  const resume = useCallback(() => {
    const s = sessionRef.current
    if (!s || !s.items.some((i) => i.s === 'pending')) return
    startLoop()
  }, [startLoop])

  const recheckUncertain = useCallback(() => {
    const s = sessionRef.current
    if (!s) return 0
    let n = 0
    const items = s.items.map((i) => {
      if (i.s !== 'uncertain') return i
      n++
      return { n: i.n, s: 'pending' as const, a: 0 }
    })
    if (n === 0) return 0
    sessionRef.current = { ...s, items }
    startLoop()
    return n
  }, [startLoop])

  const clearSession = useCallback(() => {
    loopToken.current++
    releaseWakeLock()
    sessionRef.current = null
    setSession(null)
    setRestored(false)
    setCooldownUntil(0)
    removeKey(KEYS.session)
  }, [])

  const clearVault = useCallback(() => {
    vaultRef.current = []
    setVault([])
    writeJSON(KEYS.vault, [])
  }, [])

  const clearSeen = useCallback(() => {
    seenRef.current = new Set()
    setSeenCount(0)
    writeJSON(KEYS.seen, [])
  }, [])

  const setOnDone = useCallback((fn: (s: Session) => void) => {
    onDoneRef.current = fn
  }, [])

  // ---------- derived stats ----------
  const stats = useMemo(() => {
    const out = { total: 0, available: 0, taken: 0, uncertain: 0, pending: 0 }
    for (const i of session?.items ?? []) {
      out.total++
      out[i.s]++
    }
    return out
  }, [session])

  const cooldownLeft = Math.max(0, Math.ceil((cooldownUntil - now) / 1000))

  return {
    hydrated,
    persistent,
    settings,
    setSettings,
    session,
    stats,
    vault,
    seenCount,
    rate,
    cooldownLeft,
    restored,
    connectionIssue,
    start,
    pause,
    resume,
    recheckUncertain,
    clearSession,
    clearVault,
    clearSeen,
    setOnDone,
  }
}
