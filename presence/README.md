# Presence by Wellnox Studio

**Be Presence. Be Present. Be There.**

Faceless motion-graphics videos for executives. Pick a palette and a template, answer five questions, hit **Generate**, and get the launch film rendered to two real MP4s: 16:9 (1920×1080) and 9:16 (1080×1920).

The full spec is in [`docs/`](docs). Project rules for Claude Code are in [`CLAUDE.md`](CLAUDE.md).

## Run it

```bash
npm install
cp .env.example .env.local   # optional; see the comments in that file
npm run dev                  # web app → http://localhost:3000
npm run worker               # render worker, in a second terminal
```

Generate only finishes while the worker is running. Without it, jobs wait in the queue.

| Script | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js web app |
| `npm run worker` | Render worker: picks up queued jobs and renders both MP4s with Remotion + FFmpeg |
| `npm run remotion:studio` | Opens the composition in Remotion Studio |
| `npm run lint` / `typecheck` | ESLint / `tsc --noEmit` |

## How it fits together

```
components/Stage.tsx            ← THE scene renderer. Shared by the web player and the MP4.
components/Player.tsx           ← 12-scene web player (play/pause, dots, segments, 16:9 ↔ 9:16 preview)
components/StudioForm.tsx       ← palette, template, questionnaire, media tiles, Generate
components/PresenceApp.tsx      ← landing page + Generate flow (POST job → poll → download)
remotion/PresenceComposition.tsx← renders <Stage> frame by frame (PresenceWide, PresenceVertical)
worker/render-worker.ts         ← job loop: claim → render 16:9 → render 9:16 → done
app/api/renders/…               ← POST /api/renders, GET /api/renders/[id], GET …/download
app/(app)/library               ← list of past renders with players + downloads
lib/script.ts                   ← the 12 scenes, word for word (03-LAUNCH-FILM-SCRIPT)
lib/palettes.ts, lib/tokens.ts  ← exact design tokens (02-DESIGN-SYSTEM)
lib/plans.ts                    ← plans + Founding Member prices (edit prices here)
components/Pricing.tsx          ← pricing section; paid plans join a waitlist (POST /api/waitlist)
lib/jobs.ts                     ← render-job store (local JSON + files in ./.data for now)
```

`Stage` is a pure function of (scene, ms since the scene started, palette, template, format). It lays out at a fixed logical size (960×540 or 540×960). The web player scales it to fit, and Remotion scales it ×2. So the preview and the MP4 are the same pixels.

The render worker self-hosts the fonts (`@fontsource`) and does not fetch Google Fonts at render time.

## Status against `docs/05-BUILD-TASKS.md`

- [x] **Task 1:** scaffold, tokens, palettes, script
- [x] **Task 2:** landing page and 12-scene player
- [x] **Task 3:** studio. Palette, template and questionnaire restyle the film live. Media tiles pick files but don't upload them yet.
- [x] **Task 4:** Generate creates a real render job, shows progress, then offers 16:9 and 9:16 downloads
- [ ] **Task 5:** auth and saved brand. Needs an auth provider (Supabase or Clerk) and a database. Every request is currently one local dev user.
- [x] **Task 6:** real Remotion render, 1920×1080, H.264, 30fps, 48s, silent AAC track
- [~] **Task 7:** the 9:16 export is done, and both MP4s come from one job. Mode B (uploaded clip, framed) is not built.
- [~] **Task 8:** reduced motion, failed-render state with Retry, and no console errors are done. A full polish pass is still to do.

## Swapping in production infrastructure

`lib/jobs.ts` stores jobs as JSON files and MP4s on local disk. It keeps the `RenderJob` shape from `docs/06-DATA-MODEL.md`. Replace it with Postgres + S3/R2 (signed URLs) and run `worker/` on a CPU host or Remotion Lambda. The API and UI do not change.
