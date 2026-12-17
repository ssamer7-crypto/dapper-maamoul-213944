# ROBLOX USER HUNTER — صائد يوزرات روبلوكس

An Arabic, mobile-first web tool that generates short Roblox usernames (4-character and "near 3-character" combinations) and checks whether each one is free to register, in batches of up to 1,000 names.

## What it does

- **Generates** unique names from selectable patterns:
  - 4-character: four letters, or mixed letters and digits.
  - Near 3-character: two letters + two digits, three letters + `_` (the only symbol Roblox allows), three letters + a digit, three letters with one repeated, and two letters + `_` + a digit.
- **Checks automatically, with no Roblox login**, through Roblox's own public endpoints: a batched lookup of existing accounts, then the same username validation Roblox's sign-up page runs.
- **Sorts results** into متاح (available), مستخدم (taken, including names Roblox rejects), and غير مؤكد (uncertain). A name is shown as available **only** when Roblox explicitly accepts it. Errors and rate limits are never shown as available.
- **Retries** temporary network or server errors automatically, and backs off when Roblox signals a rate limit (HTTP 429), honouring its retry hints.
- **Saves progress and results** in the browser, so a refresh (or iOS Safari reloading the tab) can be resumed with «استكمال».
- Start / Pause / Resume / Copy-available controls, a saved list of every available name found, and a history so new batches skip names already checked.
- Tuned for iPhone Safari: safe-area insets, no input zoom, clipboard fallback, guarded storage for private mode, and a screen wake lock while scanning.

## Tech

- TanStack Start (React 19, TanStack Router) on Netlify
- Tailwind CSS 4 + shadcn/ui components, lucide icons, sonner toasts
- One server route, `POST /api/check`, which runs as a Netlify Function and talks to Roblox (browsers can't call Roblox's APIs directly because of CORS)

## Run locally

```bash
pnpm install
netlify dev        # or: pnpm dev
```

Open the printed URL. The `/api/check` route needs outbound internet access to `users.roblox.com` and `auth.roblox.com`.

## Notes

- "Available" reflects the moment of the check; someone else can register the name afterwards.
- Roblox rate limits by IP. When that happens, the app pauses and resumes on its own, and the affected names stay pending rather than being guessed.
