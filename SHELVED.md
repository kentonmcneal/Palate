# Palate is shelved

Shelved 2026-11-29 in favour of Hosted (`../Hosted`). Nothing was deleted or
turned off by shelving; this file records the state it was left in and what
still costs money.

## State of the repo when shelved

- Checked-out branch: `codex/handoff-priorities`, pushed to GitHub and
  tracking `origin/codex/handoff-priorities`. Its last real commit is
  `887b437`; on top of that sits one `wip:` snapshot commit holding the 35
  files that were uncommitted at shelving time (mostly under `mobile/`).
  That snapshot was **not type-checked, tested, built or deployed**.
- `main` is 5 commits behind `origin/main`.
- Other local branches: `sdk-upgrade`, `claude/surface-attempts`,
  `codex/aesthetic-release-20261009` (the last two live in worktrees outside
  this folder).

## What is still running

- TestFlight build is still installable through the public link.
- Supabase project `oxzsspbojeyeelbjqjdx` was **paused on 2026-11-29**
  (status INACTIVE; the API answers HTTP 540). The database, edge functions
  and pg_cron jobs are all stopped, so the app cannot log in or load data and
  nothing server-side can call Google. Restore it from the Supabase dashboard;
  a paused free project can only be restored for a limited time (check the
  deadline shown there), after which only a data download remains.
- Google spending policy was set to zero on 2026-10-07 (daily and monthly
  caps both 0, AI scopes disabled, bulk review cron removed). Re-check before
  trusting it; see `docs/codex-handoff/COST_OPTIMIZATION_20261007.md`.

## Recurring costs (from the repo's own cost docs, not from invoices)

| item | cost | to stop it |
|---|---|---|
| Expo / EAS Starter | $19/mo | downgrade to Free in expo.dev billing |
| Apple Developer Program | $99/yr | needed by any iOS app, so keep if Hosted ships on iOS |
| Domain `your-palate.com` | about $12/yr | turn off auto-renew at the registrar |
| Google Cloud (Places) | $0 while caps stay at zero | disable the API key or unlink billing for a hard stop |
| Supabase | $0 (Free) | done: paused 2026-11-29 |
| Vercel (landing) | $0 (Hobby) | nothing needed |
| Resend, Sentry | free tiers | nothing needed |

## To resume

Start with `RESUME_HERE.md` and `FINISH_LINE.md`.
