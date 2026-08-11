# Ledger — Invoice Follow-Up Agent

A small agent that reads a list of outstanding invoices, decides an urgency
tier for each one (on track / reminder / firm / urgent), and drafts a
follow-up email matched to that tier — tone, urgency, and phrasing all shift
automatically based on how overdue the invoice is.

This is the full agent loop: **read data → reason about urgency → generate
an action → let a human review and send.**

## What's in here

- `index.html` / `style.css` / `app.js` — the dashboard (static, no build step)
- `api/generate.js` — a serverless function that calls the Claude API to
  draft each email, with a rule-based fallback so the demo still works with
  no API key configured
- `sample-invoices.csv` — six sample invoices spanning all four tiers

## Run it locally

No build tools needed. Any static file server works, e.g.:

```bash
npx serve .
```

Note: the `/api/generate` function only runs under Vercel's dev server or
once deployed — see below. Running `npx serve` alone will show the
dashboard but the "Draft" button will 404. Use `vercel dev` instead for a
full local run (see next section).

## Deploy to Vercel (recommended — 2 minutes)

1. Install the CLI if you don't have it: `npm i -g vercel`
2. From this folder, run:
   ```bash
   vercel
   ```
   Accept the defaults — Vercel auto-detects the static files and the
   `api/` folder as serverless functions, no framework config needed.
3. **(Optional but recommended)** Add your Anthropic API key so drafts are
   generated live by Claude instead of the template fallback:
   ```bash
   vercel env add ANTHROPIC_API_KEY
   ```
   Get a key at https://console.anthropic.com/settings/keys — then redeploy:
   ```bash
   vercel --prod
   ```
4. Open the URL Vercel gives you. Click "Draft →" on any invoice.

Without a key, the app still works end-to-end using a rule-based draft
generator (clearly labeled "Template mode" in the top-right pill), so it's
never a dead demo either way.

## How the tiering works

| Days overdue | Tier      | Tone                                              |
|---|---|---|
| not yet due | On track  | Friendly heads-up                                 |
| 1–13        | Reminder  | Warm, assumes good faith                          |
| 14–29       | Firm      | Clearer ask, requests a specific payment date      |
| 30+         | Urgent    | Direct, references account impact, still professional |

## Extending it

- Swap `sample-invoices.csv` for a real export from your invoicing tool (the
  "Load a different invoice file" button accepts any CSV with the same
  columns).
- Wire the "Copy draft" button to an actual email-send API (Gmail, SES,
  Postmark, etc.) to make the loop fully autonomous.
- Add a scheduled job (Vercel Cron) to re-check overdue invoices daily and
  auto-draft new follow-ups without a manual click.
