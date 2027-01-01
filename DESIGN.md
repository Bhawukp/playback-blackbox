# Playback Black Box: design

> Status: **v1** (30 Dec 2026). [PLAN.md](./PLAN.md) holds the locked decisions and wins where the two differ.
> Items marked **[verify]** are checked in the phase that needs them.

## 1. Context

Playback bugs on the web and on Smart TVs are reported as symptoms ("it buffered", "black screen", "error 6007"),
usually with a partial log or a phone video. Engineers spend most of the fix time **reconstructing what the player was
doing**: which rendition was playing, how much buffer was left, which request failed, which licence call returned what,
what the user pressed. On TV browsers (Tizen, webOS) even getting logs needs special tooling.

Existing tools cover the neighbours of this problem, not the problem itself:

| Tool type | Examples | Gap |
|---|---|---|
| QoE analytics | Mux Data, Conviva, NPAW | Aggregates and averages; not one viewer's story; paid |
| Session replay | Sentry Replay, LogRocket, rrweb | Records the DOM, not player internals (ABR, buffer, DRM, manifests) |
| Player debug overlays | Shaka stats, hls.js debug | Only on the developer's machine, lost on reload, no sharing |

**Playback Black Box** records the *player* itself, keeps a rolling window on the device, uploads it when something goes
wrong, and replays it as an explained timeline.

## 2. Goals and non-goals

### Goals
1. A drop-in recorder for Shaka Player (reference), hls.js and plain `<video>`, small enough to ship in production.
2. Recordings survive a crash or reload and are uploaded later.
3. A shareable replay that a QA or support person can read without logs.
4. A rule-based diagnosis that points at evidence on the timeline, with **measured** accuracy.
5. Runs at ₹0: Vercel Hobby + Cloudflare Workers Free + D1 Free.
6. Works on Smart TV browsers (Tizen and webOS emulators) and Safari.

### Non-goals (v1)
- Aggregate dashboards across many sessions (possible later from the same data).
- DOM or screen capture, video frames, audio.
- Native mobile SDKs (a React Native adapter is a later option).
- Real-time live streaming of a session to a laptop (TVBridge idea, later).
- Accounts, teams, billing.

## 3. Architecture

```
 Player (Shaka / hls.js / <video>)
   └─ adapter ─► recorder core
                   ├─ ring buffer (memory, time + byte capped)
                   ├─ IndexedDB mirror (crash-safe, debounced)
                   └─ triggers: report() | in automatic mode also fatal error, long freeze
                          │
                          ▼ gzip via CompressionStream (identity fallback), normal fetch
                 Ingest Worker (Cloudflare Workers Free)
                   ├─ validates small metadata envelope only (10 ms CPU budget)
                   └─ stores body as an opaque blob in D1
                          │
                          ▼
                 Viewer (Next.js on Vercel)
                   ├─ downloads blob, decompresses in the browser (DecompressionStream)
                   ├─ validates the schema (blob is untrusted input)
                   ├─ runs diagnosis in the browser (same package as the eval)
                   └─ renders timeline, findings, device card, exports
```

Key decision: **all heavy work happens in browsers** (compression on the device, decompression, validation and diagnosis
in the viewer). The Worker never parses the recording body, so it fits the free plan's 10 ms CPU per request.

## 4. Repository layout (npm workspaces)

| Path | Contents | Language |
|---|---|---|
| `packages/recorder` | The npm package `playback-blackbox`: memory, sampler, modes, redaction, persistence, sending, and all player adapters | TypeScript |
| `packages/diagnose` | Pure rules: notes → findings | TypeScript |
| `apps/server` | Cloudflare Worker, and D1 migrations from Phase 4 | JS |
| `apps/web` | Next.js: website, demo, report page, Bug Zoo, docs | JS + `jsconfig.json` |

SDK packages compile to **ES2017** (old TV Chromium) plus a modern ESM build. The npm name `playback-blackbox` was free on 30 Dec 2026.

## 5. Recording format (schema v1)

A recording is **NDJSON** (one JSON object per line), gzip-compressed for transport.

Line 1 is the header:
```json
{"v":1,"id":"<client uuid>","startedAt":"2026-12-29T14:00:00.000Z","sdk":"0.1.0",
 "player":{"name":"shaka","version":"5.3.1"},
 "device":{"ua":"...","class":"desktop|mobile|tv","screen":[1920,1080],"dpr":1,"memoryGb":8,
           "mse":true,"mms":false,"codecs":{"avc1.640028":true,"hvc1.1.6.L120.90":false},
           "drm":{"com.widevine.alpha":true,"com.microsoft.playready":false}},
 "app":{"name":"myfast","version":"1.4.0"},"trigger":{"type":"error","t":281340}}
```

Every following line is an event `{ "t": <ms since startedAt, monotonic>, "k": "<kind>", ...data }`:

| Kind | When | Main fields |
|---|---|---|
| `start` | First line, if older notes were dropped | `s`, `res`, `br`: what the player was doing at that moment |
| `state` | The state changes | `s`: loading, playing, paused, buffering, ended, error. Waiting before the first picture is `loading` |
| `sample` | Every 500 ms, including while frozen. Skipped while paused and unchanged | `pos`, `buf` (seconds saved ahead), `paused`, `res`, `dropped`, `decoded` |
| `stats` | Every 5 s while playing (Shaka only, because asking is slow) | `bw` (network speed), `live` (delay behind live) |
| `abr` | The quality changes | `from`, `res`, `br` |
| `net` | A request finished or failed | `type` (playlist, video, audio, segment, licence, key, certificate, file), `url` (cleaned), `status`, `bytes`, `ms`, `err`, `cached`, `hash` (playlists) |
| `gaveup` | The player stopped retrying | `type`, `url` |
| `source`, `loaded` | A film was opened, and was ready | `url`; `live`, `ks` (key system), `dur` (length in seconds, not for live) |
| `drm` | Licence accepted, key status | `licence`, `keys` |
| `error` | Player or browser error | `code`, `from`, `category`, `severity`, `msg` (cleaned) |
| `seek` | A jump | `to` |
| `stalled`, `gap` | The browser gets no data; Shaka skipped a hole | |
| `page` | Tab hidden or visible, online or offline, page reloaded | `a` |
| `report` | The viewer reported | |

Rules:
- Times use `performance.now()` offsets (monotonic); the header has one wall-clock anchor.
- Unknown kinds must be ignored by the viewer (forward-compatible). Breaking changes bump `v`.
- `playback-blackbox/format` reads and checks a file. It is a separate import, so viewers never download it.
- One box follows one player at a time. A page with two players needs two boxes.

## 6. Ring buffer and size budget

Defaults: keep the **last 5 minutes**, capped at **2 MB raw**. Oldest events are evicted first, except the header, the
first `manifest` body and any `error`, which are pinned. What is kept starts with a summary of the state at that moment.

Estimate for 5 minutes of VOD/live at 2 samples a second (to be measured in Phase 1):

| Source | Count | Raw size |
|---|---|---|
| `sample` (~180 B) | 600 | ~108 KB |
| `net` segments (video + audio, 4 s segments, ~250 B) | ~150 | ~38 KB |
| `manifest` live refreshes | ~100 refreshes, most unchanged → hash only | 1 full body + changed bodies, capped at 512 KB |
| others | small | < 20 KB |

Expected **~170–650 KB raw**, **~20–120 KB gzipped**. Live manifests dominate, which is why unchanged refreshes store only a
hash and bodies have a cap.

## 7. Triggers, persistence and upload

- **Triggers:** `box.report({ note })` in every mode except `off`. In `automatic` mode, also a fatal player error or a
  freeze longer than 8 s, with a limit per device. The notes are saved at once, then about 10 s more are added.
- **Persistence:** new notes are saved to IndexedDB every two seconds, after an error, and on `visibilitychange: hidden` /
  `pagehide`. While a page closes, the database may drop
  a write, so the newest notes also go to `sessionStorage`. After a reload or a crash, the same tab carries on with the same
  recording. A crash can lose the last two seconds.
  On the next start, pending recordings are uploaded and deleted after a successful 2xx.
- **Why not upload on unload:** `fetch(..., { keepalive: true })` and `navigator.sendBeacon` cap in-flight bodies at about
  **64 KiB**, smaller than a recording. Unload only flushes to IndexedDB. Confirmed in the Fetch
  standard on 30 Dec 2026.
- **Upload:** normal `fetch` POST when the trigger fires, gzip via `CompressionStream("gzip")`; if unavailable (older TVs),
  send identity encoding. Retry with exponential backoff and jitter; give up after N attempts and keep it for the next start.
- **De-duplication:** the client-generated `id` makes retries idempotent (`INSERT ... ON CONFLICT DO NOTHING`).

## 8. Server (Cloudflare Worker and D1)

Built in Phase 4 in `apps/server`. **One server is one project.** The first design had a table of projects, but each customer runs their
own server, so it was never needed.

| Method | Path | Who | Notes |
|---|---|---|---|
| `POST` | `/v1/reports` | `X-Blackbox-Key`: public key | Body: the report file. `X-Blackbox-Id`: made by the browser, so sending twice stores it once. Returns `{ share }` |
| `GET` | `/v1/reports/:share` | anyone who has the link | Plain binary. The page unpacks it, with a size guard |
| `GET` | `/v1/reports?before=` | `Authorization: Bearer` admin key | `{ reports: [{ share, at, size }], more, keepDays }`, newest first, 100 at a time |
| `DELETE` | `/v1/reports/:share` | admin key | |
| `POST` | `/v1/codes` | admin key | A one-viewer code: 6 letters and digits, valid for 48 hours |
| `GET` | `/v1/codes/:code` | public key | `{ left }` in milliseconds, because the clock of a TV is often wrong |
| `GET` | `/health` | anyone | |

- **The server never opens a report.** The inbox downloads the newest ones and runs the five rules in the browser. So nothing in a request
  has to be trusted as a summary, and better rules also improve old reports.
- **Keys:** the public key is a Worker secret only for convenience. Of the admin key, only the SHA-256 hash is stored. That is enough,
  because the key is 256 random bits and can't be guessed. Keys are compared in constant time.
- **Limits:** 1 MB per report, 1,000 reports and 20 MB in 24 hours (counted from an index, no extra writes), and 30 a minute for one IP address
  with Cloudflare's rate limiter, which the owner's free account accepted. The IP address is never stored.
- **Storage:** as base64 text. In a local test it was up to three times as fast as a BLOB for a whole request (1 MB: 58 against 172 ms to write), which
  matters with 10 ms of CPU. It takes a third more space: 20 MB a day for 14 days is about 375 MB of the free 500.
- **CORS:** any origin, no cookies. The admin key is typed by the developer and travels in a header.
- **Links:** `/r#from=<address of the report>`. What follows `#` isn't sent to the host of the website, so Vercel never learns which report is read.
- **Retention:** a cron job every night at 03:00 UTC, 14 days by default.
- **Measured:** 4 rows written for each stored report (a row, two automatic indexes and one of ours), and 1 reported for a delete.

### Sending, in the package
1. The report is written to IndexedDB. `report()` resolves now.
2. It is compressed and sent. 2xx: done. 5xx, 408, 429 or no answer: try again after about 5, 10, 20 seconds and so on, up to 5 minutes, 12 times. Other
   answers are final, and the console says why.
3. It also tries at once when the internet returns, and on the next visit. Unsent reports are kept for a week, and go only to the server they were made for.
4. Automatic reports go after ten seconds, or as the page closes if they are under 60 KB uncompressed. An empty record stays behind to count the five a day.

### Free-tier capacity (checked 29 Dec 2026 on developers.cloudflare.com)
| Limit (Free) | Value | Effect |
|---|---|---|
| D1 database size | **500 MB** per database (5 GB per account, 10 databases) | ~4,000–25,000 recordings at 20–120 KB; TTL keeps it bounded |
| D1 BLOB / row size | 2 MB | Hard cap on one recording |
| D1 rows written | 100,000 / day, and queries fail after that | A stored report costs 4. Our own limit of 1,000 a day stays far below |
| D1 rows read | 5 M / day | Listing must use the indexes, never full scans |
| Workers requests | 100,000 / day | Plenty for a portfolio project |
| Workers CPU | 10 ms / request | Never parse or decompress bodies in the Worker |
| Cron Triggers | 5 per account | One needed |

## 9. Adapters

Each adapter maps a player's own API to the schema. **[verify]** every event and method against the installed version.

- **Shaka 5.x (reference):** `downloadcompleted` and `downloadfailed` for `net` (filters never see failures; ignore
  7001, and treat 1010 as "gave up", not as another failure), response filters only for manifest bodies; events `buffering`, `adaptation`, `variantchanged`, `trackschanged`, `error`, `loaded`,
  `manifestparsed`, `stalldetected`, `gapjumped`, `keystatuschanged`, `drmsessionupdate`; `getStats()` for `sample`.
- **hls.js 1.7:** `MANIFEST_LOADING`, `MANIFEST_LOADED`, `LEVEL_LOADED`, `AUDIO_TRACK_LOADED`, `LEVEL_SWITCHED`, `FRAG_LOADING`, `FRAG_LOADED`, `KEY_LOADED`, `ERROR`. Failures
  get Shaka's numbers (1001, 1002, 1003, 3014), so one set of rules reads both. Errors keep their own names, and `playerCode` in `errors.ts` translates them.
- **`<video>`:** media events (`waiting`, `stalled`, `playing`, `error`, `ratechange`, `seeking`), `getVideoPlaybackQuality()`,
  `PerformanceObserver` for `resource` entries. Cross-origin entries without `Timing-Allow-Origin` give only partial
  timings; the viewer must show "timing hidden by server" rather than zero.
- Adapters must **never throw into the player** and must detach cleanly on `destroy()`.

## 10. Privacy and security

- **Redaction by default:** URL query strings and fragments are dropped unless the key is in `allowQuery`; path segments
  that look like tokens (long base64/hex) are masked. Licence request/response **bodies are never recorded**, only status
  and size. Custom `redact(event)` hook.
- **No PII:** no IP stored, no DOM, no cookies, no headers except an allow-list (e.g. `content-type`, `cache-control`).
- **Consent:** docs include sample "Report issue" consent text; `enabled` can be bound to the app's consent state.
- **Viewer treats recordings as untrusted input:** schema validation, all strings rendered as text (never HTML),
  size limits on decompression (decompression-bomb guard), manifest bodies shown in a code view only.
- Admin keys hashed (SHA-256 with a per-project salt) in D1; compared in constant time.

## 11. Viewer

- Pages: `/` website, `/r` open a file or a shared report, `/inbox` (admin key kept in local storage), `/zoo`, `/docs`.
- **Built in Phase 2:** lanes for picture, saved ahead, downloads and quality, drawn with SVG and HTML; a slider for the keyboard; a list of
  events in plain words. The rest of the next point is a later option.
- **Timeline:** aligned lanes for state, buffer (area), bitrate/resolution (steps), network waterfall, DRM, errors,
  inputs, marks. Dense lanes drawn on `<canvas>`; an accessible, virtualised event list mirrors the timeline for keyboard
  and screen-reader users. Brushing a range filters the list; selecting an event shows its raw JSON.
- **Answer first:** the top finding, the checks behind it, and "jump to evidence".
- **Device card** from the header. **Exports:** share link, JSON, Markdown ticket summary.
- Identity: PLAN.md section 2. Must not look like StreamDoctor or MyFAST, and no generic AI-template look. Lighthouse ≥ 90 performance, 100 accessibility/BP/SEO.

## 12. Diagnosis

Built in Phase 3, in `packages/diagnose`. Each rule answers `found` (with checks and a fix), `no` (why it isn't this) or `unsure` (the notes can't
tell). `diagnose(notes)` returns the cause, other possible causes, what was ruled out, what is unknown, and the error codes explained.
No text from a report is used inside a sentence. Addresses are returned separately, and shown as plain text.

The five rules: connection lost, licence failed, file missing or server failed, live playlist stopped, too slow.

Later ideas: stall after segment 4xx/5xx; ABR oscillation; underrun after bandwidth drop / start bitrate too high;
DRM licence failure and `output-restricted` keys; live manifest not advancing / live-edge drift; `QuotaExceededError` and
memory pressure; decode errors and dropped-frame spikes per codec. Captured manifest bodies are also run through
StreamDoctor's rules (port `src/lib/rules` from github.com/Bhawukp/streamdoctor) and Shaka errors are explained with
StreamDoctor's error guide.

Optional prose summary via Chrome's built-in Prompt API **[verify]** availability; detectors stay the source of truth.

## 13. Evaluation (Bug Zoo)

- **Bug Zoo** (`/zoo`): a service worker breaks the film in the visitor's own browser. It also plays the part of a Black Box server, so a visitor sees the
  whole way from freeze to report. Those reports stay in that browser, and only the last 20 are kept.
- **Accuracy test** (`packages/diagnose/accuracy`): a real HTTP server breaks the films, without any website code. The moment of the fault, the strength of
  the fault, the saved seconds and the moment of the report are drawn by lot, the same way each time. The page checks by itself whether the picture really stopped.
- The expected answer of each case is written in the script. Films used to improve the rules are never used for the published numbers.
- Healthy films, and a download that works on the second try, count too: inventing a problem is a wrong answer.

## 14. Performance budgets

| Metric | Budget |
|---|---|
| Recorder + Shaka adapter | ≤ 8 KB gzip |
| Main-thread cost per `sample` | ≤ 1 ms on a 4× throttled CPU |
| Recorder memory | ≤ 4 MB |
| Upload compression | Off the critical path (stream compression, no long tasks > 50 ms) |
| Ingest p95 latency | Measured with k6 and published |

## 15. Testing

- Unit (`node:test`): ring buffer eviction and pinning, redaction, schema, triggers, uploader retry, every detector on
  fixture timelines.
- Worker: `createTestHarness` from Wrangler with `node:test`; migrations applied in tests.
- e2e (Playwright on **real Google Chrome**, `channel: "chrome"`; bundled Chromium lacks H.264/AAC): record → upload →
  open share link → verdict shown, using Bug Zoo faults.
- Device checks: Tizen and webOS emulators with the ES2017 build; Safari for native HLS.

## 16. Alternatives considered

| Option | Decision | Why |
|---|---|---|
| rrweb-style DOM recording | Rejected | Large, privacy-heavy, and says nothing about ABR, buffer or DRM |
| Supabase (Postgres + storage) | Rejected for v1 | Free projects pause after inactivity; Workers + D1 are already used by StreamDoctor's proxy |
| R2 for blobs | Rejected for v1 | Can require a payment method; D1 BLOBs fit the size budget |
| Compress in the Worker | Rejected | 10 ms CPU budget on Free |
| Upload on `pagehide` with `sendBeacon` | Rejected | ~64 KiB body cap; IndexedDB + upload on next start instead |
| Protobuf / binary format | Deferred | NDJSON + gzip is debuggable and close in size; revisit if budgets are missed |

## 17. Open questions

All answered. See PLAN.md section 1.
