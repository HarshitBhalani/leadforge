# LeadForge

Private lead finder for website + marketing freelancing.

- **Phase 1:** search a niche in a city and find the businesses that have **no website** or only a **social page**. Export to CSV.
- **Phase 2:** **audit** every website (SSL, mobile, SEO, outdated code, booking, tech stack), run a Lighthouse **speed test**, and score each lead.
- **Phase 3:** **contacts** with source + confidence (WhatsApp detection, email domain checks), **ready-to-send messages**
  (email, WhatsApp, Instagram DM, call script, 2 follow-ups) in English / Arabic / German, a free **homepage mockup**
  for leads without a working site, per-country outreach rules (US, Canada, UK, Germany, Kuwait and the Gulf...).

- **Phase 4:** **CRM pipeline** (New → Contacted → Replied → Meeting → Proposal → Won/Lost), owner, follow-up reminders,
  notes + activity timeline, **do-not-contact list**, **packages & prices**, **proposal PDFs** (English/Arabic) and a **revenue dashboard**.

- **Phase 5:** **email sequences** from your own mailbox (3 emails: now, +3 days, +7 days, same thread), sent one at a time
  within a daily limit during the lead's business hours, and **reply reading** (IMAP) with automatic classification
  (interested / wants a call / not interested / unsubscribe / out of office / bounce), suggested replies and an **Inbox**.

- **Phase 6:** **change alerts** (a lead's site went down / came back / changed platform / moved, or a business without a
  site got one), **subject-line A/B tests** with a significance check, and **nightly database backups**.

Target markets so far: USA, Canada, UK/AU, and **Kuwait + Gulf** (WhatsApp/Instagram first, Arabic + English).

100% open source, no paid APIs, no card. Data sources are read live from the internet (nothing is downloaded):

| Source | What | License |
| --- | --- | --- |
| OpenStreetMap (Overpass + Nominatim) | Businesses + city boundary | ODbL |
| Overture Maps Places (public Azure Blob mirror, read with DuckDB over HTTPS) | Businesses: phone, website, socials | CDLA-Permissive 2.0 |

The Azure mirror is used because the AWS S3 copy was ~900x slower from our network.

## First-time setup

Needs Node 20.9+, Docker Desktop running, and Google Chrome installed (used for speed tests).

```bash
npm install
npm run setup:env        # creates .env with random secrets (never commit it)
npm run db:up            # Postgres in Docker, only on 127.0.0.1:55432
npm run db:migrate       # tables for app, login, job queue (run again after every update)
npm run user:create -- you@example.com "Your Name"   # asks for a password (12+ chars)
```

## Daily use (two terminals)

```bash
npm run worker   # terminal 1: searches, website audits, speed tests (keep it open)
npm run dev      # terminal 2: open http://localhost:3000
```

The worker does not reload code on its own. After pulling an update, stop it (Ctrl+C) and start it again.

First login asks you to set up 2FA with an authenticator app. Save the backup codes.

## How a search runs

1. **Find:** the city boundary comes from OpenStreetMap, then businesses come from OpenStreetMap + Overture. Duplicates are merged and chain branches are flagged.
2. **Audit:** every website is checked, 6 at a time (~3 min for 300 sites). The audit records HTTPS/SSL, mobile viewport, title/meta/H1, copyright year, outdated code, booking, contact form, tap-to-call, socials, emails and the tech stack.
3. **Speed test:** the top 30 leads get a mobile Lighthouse test automatically (~20 s each, one at a time). Any other lead can be tested with one click.
4. **Score:** each lead gets a **Website** and a **Marketing** opportunity score from 0 to 100. Every point comes from a named issue, shown on the lead page.

What the website status means:
- **Unverified:** the site's bot protection (Cloudflare, SiteGround captcha...) blocked the check. We don't bypass it. Check it by hand.
- **Domain dead / Site down / Parked:** the site is gone or broken. These are hot leads.
- **Chain:** the same name or website appears 3+ times in the city. Hidden by default because head office usually handles marketing.

The **first** search after a new monthly Overture release builds a small index (which file covers which
area). On a slow connection that takes several minutes; later searches reuse it.

## Outreach (Phase 3)

- Fill **Settings** first (your name, agency, phone, website; postal address is required for US/Canada emails).
- On a lead page: pick the channel tab, switch English/Arabic, edit, then **Copy**, **Open in WhatsApp** (pre-filled) or **Open in email app**.
  Nothing is ever sent automatically.
- **Contacts:** every phone/email/WhatsApp/social shows where it came from and a confidence bar.
  WhatsApp is detected from `wa.me` buttons on their site, or guessed from Gulf mobile numbers. Email domains are checked for mail records
  (if the local DNS refuses, public resolvers 1.1.1.1/8.8.8.8 are used; `DNS_SERVERS` in `.env` overrides).
- **Mockup:** for leads with no website, a social page only, or a dead site. Rendered with your installed Chrome to `data/mockups/` (git-ignored), shown only to signed-in users.
- **Country rules:** each lead shows the best channels, languages and cold-email rule for its country. Germany/Austria: no cold email.

## CRM (Phase 4)

- **Settings → Packages & prices:** add your fixed packages (name, price, currency, deliverables, timeline). Proposals take
  prices only from here.
- **Lead page → Pipeline:** stage dropdown, owner (Assign to me), next follow-up date, notes, activity timeline.
  Clicking **Open in WhatsApp / Open in email app** logs the contact, moves a New lead to Contacted and sets a follow-up 3 days out.
- **Proposals:** pick a package, optional discount, English or Arabic → PDF (audit findings + deliverables + price + terms).
  Mark it Sent, then Accepted (records the deal, stage Won) or Declined.
- **Do not contact:** adds the lead's phones, emails and own domain to the list and marks it Lost. Any lead matching the list
  shows a red banner and its send buttons are disabled. Manage it in Settings → Do-not-contact list.
- **Pipeline page:** follow-ups due today/overdue, then every contacted lead by stage. **Revenue page:** contacted, reply
  rate, deals, revenue per currency, days to close, funnel, monthly revenue, and breakdowns by niche, country and service.
- Proposal PDFs are stored in `data/proposals/` (git-ignored) and served only to signed-in users.

## Email sequences (Phase 5)

1. Create a **separate** outreach mailbox (e.g. outreach@yourbrand.com on Zoho/Google Workspace/Outlook) with SPF + DKIM, and an app password.
2. Put its SMTP + IMAP settings in `.env` (see `.env.example`), restart the worker and the app.
   **Settings → Email → Test connection** must show `SMTP: ok` and `IMAP: ok`.
3. On a lead page, **Email sequence → Start sequence**: pick the address, edit the 3 emails, start.

What the system guarantees:
- Nothing is sent unless you start a sequence for that lead. Replies are **never** sent automatically.
- Before **every** email: country rule (no cold email in Germany/Austria; Canada/Saudi/Ireland/Switzerland need the
  "published address" confirmation), postal address present for US/Canada, not on the do-not-contact list, not bounced,
  not won/lost, no reply yet.
- One email at a time, at most `EMAIL_DAILY_LIMIT` per day, `EMAIL_MIN_GAP_MINUTES` + random jitter apart, only 9:00-17:00 on the
  lead's working days (Sun-Thu in the Gulf). Plain text, `List-Unsubscribe` header, opt-out line, follow-ups in the same thread.
- The inbox is read every 3 minutes. A reply stops the sequence, moves the lead to Replied/Meeting and sets a follow-up for today.
  "Unsubscribe" and "not interested" go on the do-not-contact list (the domain too only if it's the business's own website domain).
  Bounces mark the address as bad. Out-of-office replies don't stop anything.

### Testing email safely

A local test mail server (GreenMail, open source) catches everything; nothing leaves your machine:

```bash
docker compose --env-file .env --profile mailtest up -d greenmail   # SMTP 127.0.0.1:3025, IMAP 127.0.0.1:3143
# run the worker / app with: SMTP_HOST=127.0.0.1 SMTP_PORT=3025 SMTP_SECURE=false SMTP_USER=out@leadforge.test SMTP_PASS=test
#                            IMAP_HOST=127.0.0.1 IMAP_PORT=3143 IMAP_SECURE=false EMAIL_IGNORE_BUSINESS_HOURS=true
docker stop leadforge-greenmail-1 && docker rm leadforge-greenmail-1  # when done
```

`EMAIL_IGNORE_BUSINESS_HOURS` is for testing only. `scripts/dev/mail-integration-test.ts` runs the full flow against GreenMail.

## Alerts, A/B tests, backups (Phase 6)

- **Alerts page** (badge in the header): every Monday the websites of pipeline leads and hot leads (score 70+) are re-checked.
  You get an alert when a site **goes down** (rebuild pitch), **comes back**, or **changes platform** (e.g. Wix → WordPress).
  Every day the worker checks for a new Overture release; when one appears, each search is re-read and matched by stable ids,
  so a business that **got a website** (or moved to a new domain) raises an alert and is re-audited. "Check now" runs both at once.
  Any re-check of a website (button, sweep, `audit:rerun`) compares against the previous audit.
- **A/B tests** page: create two subject lines (`{name}` = business name), then pick the test when starting a sequence; each
  sequence gets A or B at random. The page shows reply and positive-reply rates and names a winner only when the difference is
  significant (two-proportion z-test, 95%) with at least 20 sent per variant.
- **Backups:** every night (21:30 UTC) while the worker runs, `pg_dump` → `data/backups/leadforge-<date>.sql.gz`, newest 14 kept.
  Run one now with `npm run db:backup`. Restore:
  `gunzip -c data/backups/<file>.sql.gz | docker exec -i leadforge-db-1 psql -U leadforge -d leadforge`
  Copy `data/backups/` to an external drive now and then: backups on the same disk don't protect against a dead disk.

Scheduled jobs (worker, UTC): email send every minute · inbox every 3 min · Overture release check daily 04:00 ·
website re-check Mondays 06:00 · backup daily 21:30.

### Optional: AI polishing (free, local)

Drafts work without AI. To let a local model rewrite them more naturally:

1. Install Ollama from https://ollama.com (free, open source).
2. `ollama pull qwen2.5:3b` (about 2 GB; fits an 8 GB laptop). Bigger/better: `qwen2.5:7b` (needs 16 GB).
3. Optional `.env`: `OLLAMA_MODEL=qwen2.5:3b`, `OLLAMA_URL=http://127.0.0.1:11434`.
4. Click **Polish with AI** on a lead. The model only sees our facts and template, never website text, and output that adds links or loses the business name is discarded.

## Meta Ads clients mode

Finds online-store brands (jewellery, cosmetics, fashion, furniture, wellness, lifestyle) that could use Facebook/Instagram
ads management, scores them and drafts an email that states only facts we verified.

- **Website facts are automatic:** the browser scan records the store platform, products on the homepage, Meta/other pixels,
  analytics, socials, trust signals (reviews, returns, shipping, about, contact) and a schema.org founder if the site has one.
- **The Ad Library check is manual:** each lead has a Meta Ads Library link; open it and mark *Active ads* (with the count and
  creative notes) or *No active ads found*. Why by hand: Meta's Ad Library API only returns political/social-issue ads (and EU
  ads), not commercial ads for the US/UK/Gulf, and scraping the Ad Library breaks Meta's terms.
- **Score (0-100):** business quality 20 · website & products 20 · Meta Ads opportunity 25 · growth potential 20 · contact info 15.
  Each point has a reason in the UI. Not a fit (no score): website doesn't open, chain, or an agency.
  Priority: High 80+, Medium 60-79, Low below 60.
- **Categories:** **A** active ads seen → "free Meta Ads audit" email · **B** no active ads found → "free growth strategy" email
  (says we *couldn't find* active ads, never that they never advertised) · **C** research incomplete (default) → no email until checked.
  Proof lines in emails come only from your Settings (one claim per line); empty = no claims.
- **Lead sheet:** *Export Meta sheet* on a search downloads a 24-column CSV (`/api/searches/<id>/meta-export`, best score first).
  In Google Sheets: **File > Import > Upload**, then "Replace current sheet" or "Insert new sheet".
- **Emails never auto-send:** drafts are for you to review and send yourself.
- After changing the weights or re-entering facts in bulk: `npm run meta:rescore`. Sanity checks: `npx tsx scripts/dev/meta-check.ts`.

## Hosting for free (no card)

LeadForge needs Postgres, a worker that runs all the time with headless Chrome (speed tests, mockups, PDFs), DuckDB and
a few GB of RAM. Free cloud tiers either need a card (Oracle Always Free, Google Cloud, AWS, Azure, Fly.io), sleep when idle
(Render), or can't run a background worker with Chrome (Vercel, Netlify). So the free setup is:

**One of your own machines + Tailscale** (private network, free personal plan, no card):

1. Pick the machine that is on most (a desktop, an old laptop or a mini PC). Install Docker Desktop, Node 20+, Chrome, Git.
2. `git clone https://github.com/HarshitBhalani/leadforge.git`, then the *First-time setup* steps above.
3. Install Tailscale on that machine and on your partner's laptop/phone, logged into the same tailnet.
   On the server: `tailscale serve --bg 3000` gives a private HTTPS address like `https://<machine>.<tailnet>.ts.net`.
4. In `.env` set `BETTER_AUTH_URL=https://<machine>.<tailnet>.ts.net` (login only works on the address set here).
5. Run in production mode: `npm run build`, then keep two processes running: `npm start` and `npm run worker`.
   On Windows, add both to Task Scheduler ("At log on"), or use `npx pm2 start "npm start" --name web && npx pm2 start "npm run worker" --name worker`.
6. Each partner gets their own account: `npm run user:create -- them@example.com "Name"` on the server.

Nothing is exposed to the public internet: only devices in your tailnet can open the app.
Fully open-source alternative to Tailscale's coordination server: Headscale (self-hosted).

If you later accept a card for identity verification only, Oracle Cloud "Always Free" (4 ARM cores, 24 GB RAM) runs the whole
stack 24/7 at no cost, the same way.

## Dev tools

```bash
npm run search:run -- dentist "Austin, Texas, USA"   # run a search without the UI (no audits)
npm run audit:rerun -- <search-id>                    # re-audit a search after changing audit rules
npm run contacts:rebuild -- [search-id]               # rebuild contacts from stored data (all searches if no id)
npx tsx --env-file=.env scripts/dev/enqueue-search.ts dentist "Kuwait City, Kuwait"   # queue a full search like the UI
npx tsx scripts/dev/audit-probe.ts https://example.com   # audit raw URLs, no database
npx tsx scripts/dev/raw-html.ts https://example.com      # see the HTML the auditor receives
```

## Security

- No public sign-up. Users are created only with `npm run user:create`. 2FA is required on every page and API.
- Postgres listens on 127.0.0.1 only. The app is meant for localhost (or a private VPN), not the open internet.
- Secrets live in `.env` (git-ignored). Login is rate limited.
- **Website auditor:** every connection, including redirects, refuses private, loopback, link-local and cloud-metadata
  addresses, so a listing can't point us at our own network. Pages are capped at 3 MB and 25 s. Only HTML is read, nothing is executed.
  The User-Agent identifies the tool honestly, and bot protection is respected, not bypassed.
- Speed tests run headless Chrome in a separate process with a 2-minute kill switch.
- Scraped text is shown as plain text (React escapes it). External links use `rel="noopener noreferrer nofollow"`.
- CSV export neutralises spreadsheet formulas.
- Outbound requests go only to OSM (Nominatim, Overpass), Overture's public Azure container, DuckDB's extension server,
  and the business websites being audited.

## Layout

```
src/app/            pages (dashboard, search results, lead detail, login, 2FA) + API routes + server actions
src/lib/            db, auth, queue, niches, scoring, lead filters, formatting
worker/             background jobs
  search.ts         geocode -> OSM -> Overture -> merge -> save
  audit/            net (safe fetch), html (parse), tech (fingerprints), lighthouse, run, schedule
db/migrations/      SQL schema
scripts/            setup, migrate, create user, run a search, re-audit, dev tools
```
