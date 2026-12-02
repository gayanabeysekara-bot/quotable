# Presence by Wellnox Studio

**Be Presence. Be Present. Be There.**

Faceless motion-graphics videos for executives. Sign up, pick a palette and a template, answer five questions, optionally add photos or a phone clip, and hit **Generate**. The launch film is rendered in the cloud as two MP4s: 16:9 (1920×1080) and 9:16 (1080×1920).

The full spec is in [`docs/`](docs). Project rules for Claude Code are in [`CLAUDE.md`](CLAUDE.md).

## Run it locally

You need Node 22 and Postgres 16.

```bash
npm install
cp .env.example .env.local     # set DATABASE_URL, APP_URL, STORAGE_SIGNING_SECRET
npm run db:migrate             # creates the tables
npm run dev                    # web app → http://localhost:3000
npm run worker                 # render worker, in a second terminal
```

Generate only finishes while the worker is running. Without it, jobs wait in the queue.

| Script | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js web app |
| `npm run worker` | Render worker. Claims jobs, renders both MP4s with Remotion + FFmpeg, uploads them, and expires old free videos. You can run several workers at once. |
| `npm run db:migrate` | Applies `db/migrations/*.sql`, each once |
| `npm run remotion:studio` | Opens the composition in Remotion Studio |
| `npm run lint` / `typecheck` | ESLint / `tsc --noEmit` |

## Deploy

`docker compose up -d --build` runs Postgres, the web app and the worker on one machine (see `docker-compose.yml`). For production:

- **Web:** Vercel or any Node host (`Dockerfile`). The web container runs migrations on start.
- **Worker:** a CPU machine (`Dockerfile.worker`, which includes FFmpeg and Remotion's headless Chrome). It needs no public port. A 48-second film in both formats takes about 2½ minutes on 2–4 vCPUs.
- **Database:** managed Postgres (Neon, Supabase, RDS…). Set `DATABASE_URL`.
- **Storage:** set `STORAGE_DRIVER=s3` plus the `S3_*` settings for AWS S3 or Cloudflare R2. Browsers upload straight to the bucket and download through short-lived signed links. The bucket needs a CORS rule allowing `PUT` and `GET` from your site.
- **Payments:** set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Point a Stripe webhook at `/api/billing/webhook` with these events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` and `customer.subscription.deleted`. Turn on the customer portal in Stripe. Prices come from `lib/plans.ts`, so you don't create prices in Stripe. Without these keys, paid plans show a waitlist instead.

## How it fits together

```
components/Stage.tsx             ← THE scene renderer. Shared by the web preview and the MP4.
components/stage-looks.tsx       ← the 6 video styles: ground, lettering, motion, decor
components/Player.tsx            ← 12-scene web player (16:9 ↔ 9:16 preview, photos, clip, logo, font)
components/PresenceApp.tsx       ← landing page + studio + Generate flow
components/Pricing.tsx           ← plans; Stripe checkout or waitlist
components/AccountView.tsx       ← plan, allowance, billing portal, saved brand, logo + font uploads
components/LibraryView.tsx       ← past renders, players, downloads
remotion/PresenceComposition.tsx ← renders <Stage> frame by frame (PresenceWide, PresenceVertical)
worker/render-worker.ts          ← claim job → resolve media → render 16:9 + 9:16 → upload → done
lib/plans.ts                     ← prices, Founding Member offer, per-plan limits (edit here)
lib/jobs.ts  lib/media.ts        ← render jobs and uploads (Postgres); plan rules enforced here
lib/auth.ts                      ← email + password accounts, database sessions
lib/billing.ts                   ← Stripe checkout, plan switches, portal, webhook handling
lib/storage.ts                   ← S3/R2 or local disk, both with signed expiring URLs
db/migrations/                   ← schema (docs/06-DATA-MODEL.md)
```

`Stage` is a pure function of the scene, the time since the scene started, the palette, the template and the format. It lays out at a fixed logical size and gets scaled to fit, so the preview and the MP4 are the same pixels. Photos and the Mode B clip are passed in as elements (`<img>`/`<video>` in the browser, `<Img>`/`<OffthreadVideo>` in Remotion); the layout around them is shared.

## Plans (enforced on the server)

| | Free | Pro | Executive |
|---|---|---|---|
| Styles | all 6 | all 6 | all 6 |
| Videos / month | 3 | 20 | 60 |
| Watermark on end card | yes | — | — |
| Library | 7 days | kept | kept |
| Saved brand (name, role, look) | ✓ | ✓ | ✓ |
| Photos in scenes, logo | — | ✓ | ✓ |
| Mode B clip, brand font | — | — | ✓ |
| Render queue | normal | before Free | first |

Every plan is limited to one video rendering at a time. The Founding Member offer covers the first 100 paying members or the first 90 days (from `PRESENCE_LAUNCH_DATE`, or from the first sign-up), whichever ends first. The price stays locked while the subscription stays active.

## Status against `docs/05-BUILD-TASKS.md`

- [x] **Tasks 1–3:** scaffold, landing page, 12-scene player, live studio
- [x] **Task 4:** Generate creates a real job, shows progress, and offers 16:9 and 9:16 downloads
- [x] **Task 5:** email login, saved brand that reloads on login, per-user library
- [x] **Task 6:** real Remotion render, H.264, 30fps, 48s, AAC audio (silent, or the clip's own sound)
- [x] **Task 7:** both MP4s come from one job. Mode B frames the clip with a name/role lower-third. A missing upload falls back to motion graphics with a note, and never fails the render.
- [~] **Task 8:** reduced motion, error states with Retry or an upgrade link, mobile layouts and no console errors are done. Password reset email is not built (it needs an email provider).

## Not built yet

- **Password reset and email verification:** these need an email provider (e.g. Resend or Postmark).
- **Brute-force protection works per web process:** with several web instances, use Redis or another shared store for it.
- **Stripe has only been tested offline:** signed webhook events go through the real handler code. Checkout and plan switching still need a run in Stripe test mode with your keys.
