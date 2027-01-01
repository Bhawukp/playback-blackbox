# Playback Black Box: project plan and agent handoff

> **For the next agent: read [PLAN.md](./PLAN.md) first (locked, wins where files differ), then the
> [Handoff](#handoff-start-here) section, then [DESIGN.md](./DESIGN.md).**
> Owner: Bhawuk Pahuja (@Bhawukp). Last updated 1 Jan 2027: Phase 5 built.

---

## Handoff: start here

### What this is
A flight recorder for web video players. A small SDK keeps the last few minutes of what the player did (state, buffer,
quality switches, network, DRM, errors, remote presses), sends it when the viewer reports a problem, and a report page
shows the cause. Full technical design: [DESIGN.md](./DESIGN.md).

### Ground rules the owner set (same as MyFAST)
- **Budget is ₹0 / $0.** Free tiers only (Vercel Hobby, Cloudflare Workers Free + D1 Free, npm). No card-required
  services, no paid AI APIs.
- **World-class UI, no "AI slop" or vibe-coded look.** Own identity: dark sea green and flight-recorder orange (PLAN.md section 2). It must not
  look like StreamDoctor (paper patient chart) or MyFAST (broadcast control room). Works on phone, tablet, desktop and TV
  (D-pad). Lighthouse ≥ 90 performance, 100 accessibility / best practices / SEO.
- **Work phase by phase.** Finish a phase, verify it (lint, unit, e2e in real Chrome, Lighthouse, screenshots), commit,
  push, then **report to the owner and wait** for them to test before starting the next phase. The owner watches token
  usage, so keep sessions lean.
- **Production ready.** The owner deploys the viewer on Vercel and the Worker on Cloudflare himself. Keep README deploy
  steps current.
- **Public material only.** Public specs and public test streams. Never use private or proprietary code, tickets, logs,
  stream URLs or internal names from any company. This is an independent open-source project.
- **No LinkedIn posts until the whole project is done.** Ask the owner to record a short screen capture at the end of
  each phase for the launch montage.
- Commits use the owner's personal identity (`Bhawuk Pahuja <bhawukp@gmail.com>`, set per repo, not globally) and end with
  `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>` (or the Claude model that did the work). Changed by the owner on 1 Jan 2027.

### Environment notes
- The owner now works on **Windows** (Git Bash). `.gitattributes` forces LF line endings; edit files with an editor.
- Needs Node 24 (Node 23.5 crashes the server tests), Google Chrome (Playwright uses `channel: "chrome"`, because bundled Chromium has no H.264/AAC),
  `gh` (logged in as Bhawukp), and a free Cloudflare account for `wrangler` (Phase 4).
- The owner's other projects use **Next.js 16 (App Router), React 19, plain JS + `jsconfig.json`, CSS Modules, no UI
  libraries, `node:test` + Playwright**. Follow that for `apps/web`. This Next version differs from training data:
  read `node_modules/next/dist/docs/` before using an API (see `AGENTS.md`).
- Related repos to reuse ideas or code from (all MIT, all the owner's):
  - **StreamDoctor** (github.com/Bhawukp/streamdoctor): `src/lib/rules/` (41 HLS/DASH rules), `src/lib/errors/shakaErrors.js`
    (Shaka error explanations), `src/lib/player/shaper.js` (in-engine bandwidth shaping), `src/lib/glossary.js`.
  - **MyFAST** (github.com/Bhawukp/myfast): `src/components/Player.js` (Shaka integration), `src/lib/qoe.js` (QoE
    session metrics), `src/lib/playerErrors.js`. MyFAST is the first real app to integrate the recorder (Phase 6).

### Status
- ✅ **Phase 0, Foundations** (30 Dec 2026): workspaces, build, lint, unit, server and browser tests, CI, site shell.
- ✅ **Phase 1, Recorder** (30 Dec 2026): Shaka and `<video>`, modes, memory, storage, redaction, report files, test page at `/lab`.
- ✅ **Phase 2, Report page** (30 Dec 2026): `/r` opens a report file: answer, drawn screen, timeline, full notes, bug ticket.
  `packages/diagnose/src/story.ts` turns notes into plain facts. Waiting for the owner's test with one real person.
- ✅ **Phase 3, Diagnosis** (30 Dec 2026): five rules in `packages/diagnose/src/rules.ts`, facts for them in `facts.ts`, error codes in
  `errors.ts`. `/lab` breaks a video in five real ways. Its service worker also plays a live channel and a ClearKey licence server.
  Real recordings are kept as tests in `packages/diagnose/tests/recordings`.
- Two lessons. Shaka's `error` state is often written while saved video still plays. And a player can say "playing" while the picture
  stands still, so the film's position has the last word.
- ✅ **Phase 4, Server** (31 Dec 2026): `apps/server` (guide in its README), sending in `packages/recorder/src/send.ts`, `/inbox`, links as `/r#from=`, one-viewer
  codes. Waiting for the owner: deploy on Cloudflare, report on a phone, and put the real load numbers in the README.
- For tests: Chrome doesn't let a made-up page (`page.route`) call a server on this computer. Use a real page. Playwright doesn't see requests that a page sends
  while it closes, so check those on the server.
- The owner deployed the server and received a report on 31 Dec 2026. The phone test and Vercel come at the very end. The owner never commits
  `apps/server/wrangler.jsonc`, because it holds their database id: add files by name, not with `git add -A`.
- ✅ **Phase 5, Website and Bug Zoo** (1 Jan 2027): product page with the 3D story (`apps/web/src/app/story`), live demo, `/zoo`, `/docs`. Everything that breaks films
  is in `apps/web/src/bench` and `public/lab-sw.js`. `/lab` is the same zoo, connected to the server in `.env.local`. Accuracy test in `packages/diagnose/accuracy`.
- Measure speed and accuracy on GitHub (Actions, Measure). On battery, the owner's laptop runs at a third of its speed and sleeps after a few minutes.
- ⏭️ **Next: Phase 6, Launch**, after the owner has tried Phase 5.

### Decisions already made
- Shaka Player is the reference adapter; `<video>` comes with it in Phase 1, and hls.js in Phase 6.
- SDK packages in **TypeScript**, zero runtime dependencies, ES2017 build for old TV browsers.
- Viewer in Next.js (plain JS), Worker + D1 for ingest; the Worker never parses recording bodies (10 ms CPU limit).
- No DOM/screen recording. No licence bodies recorded. Query strings redacted by default.
- Upload when the viewer reports, or by itself in automatic mode; unload only flushes to IndexedDB (keepalive/sendBeacon cap ~64 KiB).
- Diagnosis = deterministic detectors with evidence; AI (Chrome built-in Prompt API) may only write prose, optional.
- Free-tier limits checked 29 Dec 2026: D1 Free = **500 MB per database**, 2 MB max BLOB, 100k rows written/day,
  5M rows read/day; Workers Free = 100k requests/day, 10 ms CPU, 5 Cron Triggers.

### Open questions
None. The defaults for name, retention, Bug Zoo listing and MyFAST are locked in PLAN.md section 1.

---

## Product plan

### The problem
- Device-specific playback bugs arrive as "it buffered / it crashed" plus a vague log or a phone video.
- Most of the time goes into **reconstructing state**: which rendition, what the buffer was, which request failed,
  what the user pressed. On Smart TVs even getting logs is a project.
- QoE dashboards (Mux Data, Conviva) give averages, not one viewer's story; session replay (Sentry, LogRocket) records
  the DOM, not the player. Nothing open source records **the player**.

### Who it's for
| User | Gain |
|---|---|
| Player / OTT engineers | "Can't reproduce" becomes a replayable timeline with the likely cause |
| QA and support | Attach one link to a ticket instead of logs + video |
| Indie streaming apps, EdTech, creators | Free, self-hostable player debugging |
| Learners | A Bug Zoo that shows real playback failures happening, step by step |

### Phases
The phases are in [PLAN.md](./PLAN.md), section 4.

### Later (optional)
- Aggregate dashboard across recordings (the earlier PlaybackPulse idea, same data).
- React Native adapter (ExoPlayer/AVPlayer events).
- Live remote view of a session from a TV to a laptop (TVBridge idea).

### Numbers to measure for the resume
SDK size (KB gzip) · CPU overhead · bytes per minute recorded · ingest p95 latency · detector precision/recall ·
recordings stored on ₹0 infra · time to root cause on Bug Zoo faults with vs without the viewer.

### Target resume bullets (fill in after measuring)
- Built an open-source flight recorder for HTML5 video players (Shaka, hls.js) with a __ KB SDK, crash-safe IndexedDB
  buffering and an edge ingest API on Cloudflare Workers + D1 at ₹0/month.
- Designed a replay viewer and rule-based diagnosis engine that identifies the root cause of playback failures with
  __% precision across __ injected fault types.

### Risks
| Risk | Mitigation |
|---|---|
| D1 Free is 500 MB per database | Gzip, size caps, 14-day TTL; shard across databases only if ever needed |
| Recording overhead hurts playback on TVs | Budgets measured on a throttled CPU and TV emulators |
| Tokens / PII in URLs | Redact by default, allow-list query params, no licence bodies |
| Malicious recordings attacking the viewer | Schema validation, text-only rendering, decompression size guard |
| Scope creep into a full analytics product | Aggregates are "Later"; v1 is one-session replay + diagnosis |
| Partial network timing for hls.js/native | Show "timing hidden by server"; Shaka adapter is the reference |
