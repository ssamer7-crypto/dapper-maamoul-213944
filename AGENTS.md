# AGENTS.md

ROBLOX USER HUNTER: an Arabic (RTL), dark-themed, mobile-first tool that generates short Roblox usernames and checks their availability through Roblox's public endpoints. A single page plus one API route. Built on the TanStack Start "basic" template.

## Architecture

| Piece | File | Notes |
| --- | --- | --- |
| Page | `src/routes/index.tsx` | Settings card, progress, results, fixed bottom action bar (Start / Pause / Resume / Copy). |
| Engine hook | `src/hooks/use-hunter.ts` | Owns the batch state, the request loop, pacing, rate-limit cooldown, retries, localStorage persistence, wake lock. |
| Check API | `src/routes/api.check.ts` | `POST /api/check { usernames: string[] }` (max 10). Batched lookup on `users.roblox.com/v1/usernames/users`, then `auth.roblox.com/v1/usernames/validate` (sign-up context) for the rest, 3 at a time. |
| Generator | `src/lib/generator.ts` | Pattern definitions (`PATTERNS`) and `generateUsernames()`; uses `crypto.getRandomValues`. |
| Shared rules/types | `src/lib/roblox-rules.ts` | Username validity rules, `CheckResult` / `CheckResponse` types, `MAX_PER_REQUEST`. |
| Storage helpers | `src/lib/storage.ts` | Guarded localStorage (Safari private mode), storage keys, `copyText()` with an iOS fallback. |
| UI pieces | `src/components/hunter/*` | `PatternPicker`, `ResultsPanel`. |

## Result semantics (do not weaken)

- `available` ONLY when the validate endpoint returns `code: 0`.
- `taken` when an account exists, `code: 1`, or any other explicit Roblox rejection code (reason `rejected`).
- Everything else (timeouts, 5xx, malformed JSON, 429) is `uncertain`. The client retries retryable ones up to 5 times. Rate-limited names do not use up attempts. Failures of the app's own request (offline, tab suspended) never touch per-name attempts; after 6 in a row the run pauses.
- On a 429 the server stops making upstream calls for that request and returns `rateLimited` + `retryAfter`. The client cools down (exponential, capped at 90s) and slows its pace adaptively.

## Persistence

All in the visitor's browser (localStorage). No database, by design: the data is per-device working state. Keys are in `KEYS` (`ruh:session:v1`, `ruh:settings:v1`, `ruh:seen:v1` capped at 40k names, `ruh:vault:v1` capped at 3k available names). Saves are throttled (800ms) and flushed on `pagehide` / `visibilitychange`. A session saved while running is restored as paused, with a banner prompting «استكمال».

## Conventions

- Theme variables live in `src/styles.css`. Extra status colors: `--ok`, `--taken`, `--unsure` (Tailwind `text-ok`, `bg-unsure/10`, …). Fonts: IBM Plex Sans Arabic (body) and JetBrains Mono (`font-user`, `.user-tag` for usernames, forced LTR).
- The document is `lang="ar" dir="rtl"`. Use logical utilities (`ms-`, `ps-`, `start-`), and wrap usernames in `.user-tag` so they render LTR.
- iOS Safari: keep inputs ≥16px, use `.safe-x` / `.safe-top` / `.safe-bottom` for notch insets, read storage only inside effects, avoid regex lookbehind.
- Don't add fake or sample results, and don't add anything that works around Roblox's protections (proxies, IP rotation, captcha solving).
