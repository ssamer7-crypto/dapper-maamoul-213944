import { isValidRobloxUsername } from './roblox-rules'

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'
const DIGITS = '0123456789'
const ALNUM = LETTERS + DIGITS

export type PatternGroup = 'quad' | 'semi'

export interface Pattern {
  id: string
  group: PatternGroup
  label: string
  hint: string
  examples: string[]
  /** Templates: L = letter, D = digit, X = letter or digit, _ = underscore, A/B/C = repeated letter slots. */
  templates: string[]
}

export const PATTERNS: Pattern[] = [
  {
    id: 'q-letters',
    group: 'quad',
    label: '٤ أحرف',
    hint: 'أربعة أحرف إنجليزية',
    examples: ['kzqv', 'mxow'],
    templates: ['LLLL'],
  },
  {
    id: 'q-mixed',
    group: 'quad',
    label: 'أحرف وأرقام',
    hint: 'أربع خانات مختلطة',
    examples: ['k7q2', 'x9ab'],
    templates: ['XXXX'],
  },
  {
    id: 's-2l2d',
    group: 'semi',
    label: 'حرفان + رقمان',
    hint: 'ترتيب ثابت أو مختلط',
    examples: ['zq47', 'k3v8', '19xq'],
    templates: ['LLDD', 'DDLL', 'LDLD', 'DLDL', 'LDDL', 'DLLD'],
  },
  {
    id: 's-3l-us',
    group: 'semi',
    label: '٣ أحرف + _',
    hint: 'الرمز الوحيد المسموح به في Roblox',
    examples: ['k_zq', 'xq_v'],
    templates: ['L_LL', 'LL_L'],
  },
  {
    id: 's-3l-d',
    group: 'semi',
    label: '٣ أحرف + رقم',
    hint: 'رقم في أي موضع',
    examples: ['kzq7', '4xqv', 'kz9q'],
    templates: ['LLLD', 'DLLL', 'LLDL', 'LDLL'],
  },
  {
    id: 's-repeat',
    group: 'semi',
    label: 'ثلاثي بحرف مكرر',
    hint: 'ثلاثة أحرف مع تكرار أحدها',
    examples: ['kkzq', 'xqqv', 'zqvv'],
    templates: ['AABC', 'ABBC', 'ABCC', 'ABAC', 'ABCA'],
  },
  {
    id: 's-2l-us-d',
    group: 'semi',
    label: 'حرفان + _ + رقم',
    hint: 'تركيبة قريبة من الثلاثي',
    examples: ['kz_7', 'k_q4', '7_kq'],
    templates: ['LL_D', 'L_LD', 'L_DL', 'D_LL', 'LD_L'],
  },
]

function randomIndex(max: number): number {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return buf[0] % max
}

function pick(chars: string): string {
  return chars[randomIndex(chars.length)]
}

function fillTemplate(template: string): string {
  // Distinct letters for A/B/C slots so "repeat" patterns repeat exactly one letter.
  const slots: Record<string, string> = {}
  const used = new Set<string>()
  let out = ''
  for (const ch of template) {
    if (ch === 'L') out += pick(LETTERS)
    else if (ch === 'D') out += pick(DIGITS)
    else if (ch === 'X') out += pick(ALNUM)
    else if (ch === '_') out += '_'
    else {
      if (!slots[ch]) {
        let letter = pick(LETTERS)
        while (used.has(letter)) letter = pick(LETTERS)
        used.add(letter)
        slots[ch] = letter
      }
      out += slots[ch]
    }
  }
  return out
}

/**
 * Generates up to `count` unique, Roblox-valid usernames from the selected patterns,
 * skipping anything in `exclude` (names already checked earlier).
 */
export function generateUsernames(
  patternIds: string[],
  count: number,
  exclude: Set<string> = new Set(),
): string[] {
  const templates = PATTERNS.filter((p) => patternIds.includes(p.id)).flatMap(
    (p) => p.templates.map((t) => ({ pattern: p.id, t })),
  )
  if (templates.length === 0 || count <= 0) return []

  // Pick a pattern first, then a template within it, so every selected pattern gets a fair share.
  const byPattern = new Map<string, string[]>()
  for (const { pattern, t } of templates) {
    byPattern.set(pattern, [...(byPattern.get(pattern) ?? []), t])
  }
  const patternList = Array.from(byPattern.values())

  const result = new Set<string>()
  const maxAttempts = count * 60
  for (let i = 0; i < maxAttempts && result.size < count; i++) {
    const group = patternList[randomIndex(patternList.length)]
    const name = fillTemplate(group[randomIndex(group.length)])
    if (!isValidRobloxUsername(name)) continue
    if (exclude.has(name) || result.has(name)) continue
    result.add(name)
  }
  return Array.from(result)
}
