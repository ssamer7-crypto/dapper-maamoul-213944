// Safe localStorage helpers. Safari (private mode, storage full, ITP) can throw on any access,
// so every call is guarded and falls back to an in-memory copy for the current page.

const memory = new Map<string, string>()
let storageWorks: boolean | null = null

export function storageAvailable(): boolean {
  if (storageWorks !== null) return storageWorks
  try {
    const key = '__ruh_probe__'
    window.localStorage.setItem(key, '1')
    window.localStorage.removeItem(key)
    storageWorks = true
  } catch {
    storageWorks = false
  }
  return storageWorks
}

export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = storageAvailable()
      ? window.localStorage.getItem(key)
      : (memory.get(key) ?? null)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function writeJSON(key: string, value: unknown): boolean {
  const raw = JSON.stringify(value)
  memory.set(key, raw)
  if (!storageAvailable()) return false
  try {
    window.localStorage.setItem(key, raw)
    return true
  } catch {
    return false
  }
}

export function removeKey(key: string) {
  memory.delete(key)
  try {
    if (storageAvailable()) window.localStorage.removeItem(key)
  } catch {
    // ignore
  }
}

export const KEYS = {
  session: 'ruh:session:v1',
  settings: 'ruh:settings:v1',
  seen: 'ruh:seen:v1',
  vault: 'ruh:vault:v1',
} as const

/** Copies text, with a textarea fallback for older iOS Safari and non-secure contexts. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.top = '0'
    ta.style.left = '0'
    ta.style.opacity = '0'
    ta.style.fontSize = '16px' // prevents iOS zoom
    document.body.appendChild(ta)
    const range = document.createRange()
    range.selectNodeContents(ta)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
    ta.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    sel?.removeAllRanges()
    return ok
  } catch {
    return false
  }
}
