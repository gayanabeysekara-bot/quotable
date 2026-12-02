# CLAUDE.md — Presence by Wellnox Studio

## What you are building

Presence by Wellnox Studio (a Wellnox Co studio): a cloud web app where an executive picks a colour palette and one of six video styles, answers five questions, optionally uploads a clip or photos, hits Generate, and gets one motion-graphics MP4 at a time — faceless by default, with an optional "record yourself and we dress it up" mode.

Tagline: **Be Presence. Be Present. Be There.**

## Locked — do not change without asking Gayan

- Product name: **Presence**. Full lockup: **Presence by Wellnox Studio**.
- Colours: white background `#ffffff`, ink `#0a0a0a`, signal green `#00c853`, green highlighter `#3dff7a`, hot orange `#ff5c00`, orange highlighter `#ffb03a`. Full tokens in `02-DESIGN-SYSTEM.md` — copy them exactly. These are locked for the site, the studio UI and the launch styles (Kinetic Type, Editorial).
- Fonts: Archivo Expanded 900 for headlines (uppercase), Archivo for body, JetBrains Mono for labels.
- **Video styles (decided by Gayan, Dec 2026):** six styles — Kinetic Type, Editorial, Whiteboard, Data Story, Shape Morph, Particles. Styles *may* bring their own look (background, ink, fonts, motion); each is defined in `components/stage-looks.tsx` and documented in `docs/02-DESIGN-SYSTEM.md` §6. The 3 palettes still apply to every style. New styles: ask Gayan first.
- The 10 reasons in `03-LAUNCH-FILM-SCRIPT.md` — word for word, do not rewrite them.
- The film is 12 scenes × 4 seconds, 48 seconds total, pure motion graphics, no footage of a person.

## Stack

Next.js (App Router) + React + TypeScript + Tailwind CSS. Video engine: Remotion (React → MP4, 30fps, 9:16 and 16:9). Render worker separate from the web server, FFmpeg for encoding, Postgres for data, S3-compatible storage for uploads and finished MP4s.

## How to work

- Work through `05-BUILD-TASKS.md` in order, one task at a time. Check each task in the browser before moving on.
- The `Scene` component used in the web player and the Remotion composition must be the **same code** — if they drift, the preview lies about the final video.
- A render must succeed with zero uploads. Pure motion graphics is the default path.
- Never store secrets in the repo. Use environment variables.
- If a spec in these files conflicts with a guess, the spec wins. If two spec files conflict, ask before choosing.
- After each task, run the app and report what works, what you checked, and what is still missing.

## Files in this pack

Spec files live in `docs/`. The launch script is `docs/03-LAUNCH-FILM-SCRIPT.pdf`; its words are transcribed exactly in `lib/script.ts`.

Also read `AGENTS.md` (Next.js 16 notes).

- `00-README.md` — how to use the pack, definition of done
- `01-PRD.md` — product requirements
- `02-DESIGN-SYSTEM.md` — colours, fonts, spacing, components
- `03-LAUNCH-FILM-SCRIPT.md` — the 12-scene launch film, word for word
- `04-TECH-ARCHITECTURE.md` — stack, render pipeline, video specs
- `05-BUILD-TASKS.md` — ordered build tasks
- `06-DATA-MODEL.md` — schemas and APIs
