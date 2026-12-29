# Playback Black Box: project plan and agent handoff

> **For the next agent: read the [Handoff](#handoff-start-here) section first, then [DESIGN.md](./DESIGN.md).**
> Owner: Bhawuk Pahuja (@Bhawukp). Last updated 29 Dec 2026: repo created, plan and design draft written, no code yet.

---

## Handoff: start here

### What this is
A flight recorder for web video players. A small SDK keeps the last few minutes of what the player did (state, buffer,
quality switches, network, DRM, errors, remote presses), uploads it when playback breaks, and a viewer replays it as an
explained timeline. Full technical design: [DESIGN.md](./DESIGN.md).

### Ground rules the owner set (same as MyFAST)
- **Budget is ₹0 / $0.** Free tiers only (Vercel Hobby, Cloudflare Workers Free + D1 Free, npm). No card-required
  services, no paid AI APIs.
- **World-class UI, no "AI slop" or vibe-coded look.** Own identity: "cockpit instrument" (see DESIGN.md §11). It must not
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
  `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`.

### Environment notes
- The owner now works on **Windows** (Git Bash). `.gitattributes` forces LF line endings; edit files with an editor.
- Needs Node LTS, Google Chrome (Playwright uses `channel: "chrome"`, because bundled Chromium has no H.264/AAC),
  `gh` (logged in as Bhawukp), and a free Cloudflare account for `wrangler` (Phase 2).
- The owner's other projects use **Next.js 16 (App Router), React 19, plain JS + `jsconfig.json`, CSS Modules, no UI
  libraries, `node:test` + Playwright**. Follow that for `apps/viewer`. This Next version differs from training data:
  read `node_modules/next/dist/docs/` before using an API (see `AGENTS.md`).
- Related repos to reuse ideas or code from (all MIT, all the owner's):
  - **StreamDoctor** (github.com/Bhawukp/streamdoctor): `src/lib/rules/` (41 HLS/DASH rules), `src/lib/errors/shakaErrors.js`
    (Shaka error explanations), `src/lib/player/shaper.js` (in-engine bandwidth shaping), `src/lib/glossary.js`.
  - **MyFAST** (github.com/Bhawukp/myfast): `src/components/Player.js` (Shaka integration), `src/lib/qoe.js` (QoE
    session metrics), `src/lib/playerErrors.js`. MyFAST is the first real app to integrate the recorder (Phase 6).

### Status
- ✅ Repo created, plan (below) and [DESIGN.md](./DESIGN.md) **draft v0** written.
- ⏭️ **Next: Phase 0.** Start with the [verify] items in DESIGN.md, get the owner's answers to DESIGN.md §17, then
  scaffold. Do not start Phase 1 before the owner has reviewed the design.

### Decisions already made
- Shaka Player is the reference adapter; hls.js and `<video>` follow.
- SDK packages in **TypeScript**, zero runtime dependencies, ES2017 build for old TV browsers.
- Viewer in Next.js (plain JS), Worker + D1 for ingest; the Worker never parses recording bodies (10 ms CPU limit).
- No DOM/screen recording. No licence bodies recorded. Query strings redacted by default.
- Upload when the trigger fires; unload only flushes to IndexedDB (keepalive/sendBeacon cap ~64 KiB).
- Diagnosis = deterministic detectors with evidence; AI (Chrome built-in Prompt API) may only write prose, optional.
- Free-tier limits checked 29 Dec 2026: D1 Free = **500 MB per database**, 2 MB max BLOB, 100k rows written/day,
  5M rows read/day; Workers Free = 100k requests/day, 10 ms CPU, 5 Cron Triggers.

### Open questions (ask the owner in Phase 0)
See DESIGN.md §17: final name, public Bug Zoo listing, retention default, MyFAST production recordings + consent.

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

### Phases (about 6–7 weeks)

#### Phase 0: Design and foundations (week 1)
- Resolve DESIGN.md [verify] items (Fetch keepalive limit, Workers rate limiting on Free, Shaka 5 event names, Worker
  test tooling, npm name availability, Chrome Prompt API status). Update DESIGN.md to **v1** with the owner's answers.
- Scaffold npm workspaces per DESIGN.md §4: TypeScript build for packages (ES2017 + ESM), Next.js viewer shell,
  Worker shell with D1 migration, ESLint, `node:test`, Playwright (real Chrome), GitHub Actions CI (lint + unit + build).
- **Done when:** owner approves DESIGN.md v1; all packages build and test in CI; README has dev commands.

#### Phase 1: Recorder SDK (weeks 1–2)
- Ring buffer (time + byte cap, pinned events), 1 s sampler, schema validation in dev builds, redaction.
- Shaka adapter first, then hls.js and `<video>`.
- Triggers (error, long stall, `report()`, healthy sampling), IndexedDB persistence, upload with retry, gzip with
  identity fallback.
- **Measure:** bundle size, per-sample CPU cost on a throttled CPU, bytes per minute (VOD and live).
- **Done when:** a demo page records Shaka playback, a forced error produces a valid recording; unit tests cover
  eviction, redaction, triggers, persistence and the uploader.

#### Phase 2: Ingest backend (weeks 2–3)
- Worker endpoints, keys, size limits, rate limits, CORS, Cron retention (DESIGN.md §8).
- **Measure:** k6 load test (p50/p95 latency, throughput before limits), written up in the README.
- **Done when:** SDK uploads to `wrangler dev` and to the deployed Worker; tests cover validation, limits, idempotency, TTL.

#### Phase 3: Replay viewer (weeks 3–4)
- Recording page with aligned lanes, scrubbing, raw event inspector, accessible event list, device card.
- Project list (admin key), share links, JSON + Markdown ticket export.
- **Done when:** the owner can open a share link and understand a failure without logs; Lighthouse targets met.

#### Phase 4: Diagnosis engine (weeks 4–5)
- Detectors from DESIGN.md §12 with evidence links and fixture tests; StreamDoctor rules on captured manifests; Shaka error
  explanations; verdict bar in the viewer.
- **Done when:** every detector has unit tests and the viewer shows a verdict with "jump to evidence".

#### Phase 5: Bug Zoo and accuracy (weeks 5–6)
- Fault-injection page (service worker + bandwidth shaping) that creates labelled recordings.
- Eval script → precision/recall per detector and top-1 accuracy, published in the README.
- Optional plain-English summary with Chrome's built-in AI, with a non-AI fallback.
- **Done when:** accuracy table published; Bug Zoo works on desktop and phones.

#### Phase 6: Dogfood, TV and launch (weeks 6–7)
- Integrate into MyFAST and StreamDoctor's player lab ("Record this session").
- Test on Tizen and webOS emulators (ES2017 build) and Safari/iOS.
- Publish packages to npm with provenance; docs; README with a 30-second demo GIF; portfolio entry text (paste-ready,
  the owner adds it himself); launch post draft for the owner to post.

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
