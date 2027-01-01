# Playback Black Box: locked plan

Locked on 30 December 2026. Where this file differs from [BLACKBOX.md](./BLACKBOX.md) or [DESIGN.md](./DESIGN.md), **this
file wins**. The first job of Phase 0 is to bring those two in line with it.

**What we are building:** a small add-on for web video players. It keeps notes about what the player did. When a viewer
reports a problem, the developer gets a link that shows what broke, when, and how to fix it.

**The project has two halves:**

| | npm package | Website |
|---|---|---|
| What it is | `playback-blackbox`, **the product and the reason people come** | Shows what the product does, and opens reports |
| Where it goes | npm | Vercel, deployed by the owner |
| Code | `packages/recorder` | `apps/web` |
| Rule | Must be useful alone. It never needs our website, our server or a certain player | Uses the package the way a customer would, never through a shortcut |

If the two compete for time, the package comes first. Two helpers support them: `packages/diagnose` (the rules that find the
cause) and `apps/server` (stores reports, and each customer runs their own).

**How we work:** one phase at a time. Build it, test it, commit, push, then stop until the owner has tried it.

| Phase | You get | You can try it by |
|---|---|---|
| 0. Foundations | Empty but working project, updated docs | Running one command and seeing the site shell |
| 1. Recorder | The npm package, working with Shaka and `<video>` | Breaking a video on a test page and saving a report file |
| 2. Report page | A page that opens a report file | Dropping that file onto the page |
| 3. Diagnosis | "What went wrong" and "how to fix it" | Breaking a video five ways and reading the answers |
| 4. Server | Sending reports, share links, inbox | Reporting on your phone, opening the link on your laptop |
| 5. Website and Bug Zoo | The 3D website, live demo, accuracy numbers | Opening the public site |
| 6. Launch | hls.js, MyFAST, TV tests, npm release | Installing it in a new project |

---

## 1. Locked decisions

### Product
| Topic | Decision |
|---|---|
| Name | Playback Black Box, npm package `playback-blackbox` (not taken on npm on 30 Dec 2026) |
| Players | Shaka Player 5.3 and later first, then plain `<video>`, then hls.js. YouTube and Vimeo embeds, and native apps, are not supported |
| The user's player | They keep their own. We never bundle, import or replace it. They pass it in with `box.attach(player)` |
| When notes are sent | Only when the viewer taps "Report a problem" (default). See the modes below |
| Video storage | Never. A report is a small text file about what the player did |
| Whose database | Each project runs its own small server on its own Cloudflare account. The package has **no default address**, so nobody can send data to ours by accident |
| How long reports are kept | 14 days, then deleted automatically. Each project can change it |
| Bug Zoo reports | Open by link only. No public list |
| MyFAST | Records only when a viewer presses report, with a line of consent text |
| Cost | ₹0. Free plans only, no card, no paid AI |

### Modes
| Mode | What happens | Good for |
|---|---|---|
| `on-demand` (default) | Notes stay on the device until the viewer reports | Most apps, any number of viewers |
| `one viewer` | A link such as `?blackbox=K7P2`, or a short code typed on a TV, turns on automatic sending for that viewer. It ends after 48 hours | One person who keeps having trouble |
| `automatic` | Errors and long freezes are sent by themselves, with a limit per device | Test teams and new releases |
| `off` | Nothing is recorded | Viewers who haven't agreed |

### The code a developer writes
This shape is fixed. Changing it needs the owner's approval.

```js
import { createBlackbox } from "playback-blackbox";

const box = createBlackbox({
  server: "https://blackbox.their-site.com", // optional: without it, reports are saved as files
  key: "THEIR_PROJECT_KEY",
  mode: "on-demand",
});

const detach = box.attach(player);  // a Shaka player, an Hls object or a <video>
box.report({ note: "It froze" });   // from a "Report a problem" button
detach();                           // when the player goes away
```

- `attach` works out which player it was given. It must not import a player library to do that.
- Black Box must never break the player: every handler catches its own errors.

### Technology
| Part | Choice | Why |
|---|---|---|
| Package | TypeScript, no dependencies, ES2017 build plus a modern one | Old TV browsers |
| Website and report page | Next.js 16, React 19, plain JS, CSS Modules | Same as the owner's other projects |
| 3D scene | three.js only, loaded after the text. **No GSAP, React Three Fiber or Tailwind** | The scene is one function of scroll position, so it doesn't need them. The prototype proves it |
| Server | Cloudflare Worker with a D1 database | Free, no card |
| Tests | `node:test`, and Playwright in real Chrome | The Chromium that Playwright bundles can't play our video format |

---

## 2. Website design

**Working prototype:** https://claude.ai/artifact/R5pg8JUcdPVcv1TUovrdAv (private to the owner). It is the reference for look and wording.

### The idea
You scroll through one real failure in 3D. Pieces of a film fly from a server to a viewer's screen. One goes missing, the
picture freezes, and an orange flight recorder takes you back to the cause. The bar at the bottom works like a video
player's timeline.

### What we learned from JavaScript Mastery
| Seen in their projects | How we use it |
|---|---|
| [What happens when you type a URL](https://what-happens-when-you-type-a-url.vercel.app): one scroll tells one technical story, with a live counter | Same principle, our own story. Our counter is "Saved ahead", which explains why a video freezes |
| [GTA VI landing page](https://jsm-gta-vi-landing.vercel.app): the scene stays pinned, and scrolling moves the film | Scrolling moves our film forward, and back again at the end |
| [GSAP MacBook landing page](https://github.com/adrianhajdin/gsap_macbook_landing): one product object is the hero | Our hero object is the orange recorder |

We borrow principles only. No code, artwork, neon city or purple glow.

### Page order
| Section | Job |
|---|---|
| 1. Playing | Say what it does in one sentence. Buttons to the demo and to install |
| 2. Pieces | Explain that video arrives in small pieces |
| 3. Missing | Piece 10 is not on the server, but the picture still plays |
| 4. Frozen | The problem: all you hear is "it froze" |
| 5. Notes | The product: the recorder was taking notes |
| 6. Cause | The result: what broke and the fix |
| 7. Live demo | Break a real video, report it, read the report |
| 8. Product | Modes, privacy, supported players |
| 9. Install | Code for Shaka, hls.js, `<video>` and React |
| 10. Questions, footer | Short answers and the GitHub link |

### Look
| Thing | Value |
|---|---|
| Background | Deep sea green `#05191d`, panels `#0e2d33` |
| Main colour | Flight-recorder orange `#ff5a1c`, for the recorder, main buttons, the answer and the footer. Dark text on it, never white |
| Healthy | Ice `#a5ecf2` |
| Broken | Pink `#ff5486`, only for faults, always with words or a shape as well |
| Letters | Archivo, one family. Wide and heavy for headings, normal for text. 16 px or larger for body text |
| Words | Simple English. "Piece", not "segment". "Saved ahead", not "buffer". Technical words appear only in the full notes and the docs |

### Rules for the 3D scene
1. All text is real HTML and readable before the scene loads. The scene never holds information that the text doesn't.
2. No WebGL: show the still picture. Reduced motion: nothing moves by itself.
3. Draw only when something moves. Stop when the scene is off screen, the tab is hidden, or 20 seconds after the last scroll.
4. No blur or glow passes. Limit sharpness to 1.75× on desktop and 1.5× on phones.
5. A visitor can always skip to the demo in one click.

### Measured on the prototype (30 Dec 2026, local copy)
| Check | Result | Target |
|---|---|---|
| Scrolling, laptop with Intel UHD graphics | 60 frames per second | 60 |
| Lighthouse mobile, performance | **69** | 90 or more |
| Lighthouse accessibility, best practices | 100, 100 | 100 |
| Lighthouse SEO | 90 (the missing description has since been added, not re-measured) | 100 |
| First load | 1.2 MB | 1 MB or less |
| Demo faults diagnosed correctly | 4 of 4 test runs | All |

The performance score is held back by 4.6 seconds of blocked main thread while the 3D scene starts. Lighthouse slows the
processor on purpose, and it may have drawn the 3D without a graphics card. Phase 5 fixes this in this order: start the
scene in small steps, load the large film sheet only when it is needed, and start 3D on the first touch or scroll. If the
score is still under 90 on phones, phones get the still pictures and desktop keeps the 3D.

---

## 3. How it works

```
 Your app                                  Your Cloudflare account        Browser of the developer
 ┌───────────────────────────┐             ┌──────────────────────┐       ┌───────────────────────┐
 │ player ─► Black Box notes │  report()   │ Worker: checks key    │ link  │ Report page            │
 │          last 5 minutes,  │ ──────────► │ and size, stores file │ ────► │ unpacks, checks, finds │
 │          on the device    │  small file │ in D1 for 14 days     │       │ the cause, draws it    │
 └───────────────────────────┘             └──────────────────────┘       └───────────────────────┘
```

For a frontend engineer: the server is only a guarded shelf. It stores a file and gives it back. All the clever work is
JavaScript in the browser.

### Changes to DESIGN.md
| DESIGN.md says | Locked change | Why |
|---|---|---|
| Sample every second while playing | Every 500 ms, **and keep sampling while frozen** | The freeze is the part we need to see |
| Upload when something breaks | Save at once, then add about 10 seconds of what follows | Shows whether it recovered |
| Drop the oldest notes | Also write a summary of the current state at the start of what is kept | Otherwise a report can begin without knowing the quality or state |
| Use Shaka response filters for requests | Use `downloadcompleted` and `downloadfailed` | Filters never see failed requests |
| Every failed request is a failure | "Gave up retrying" (1010) and cancelled requests (7001) are not counted as extra failures. Requests that timed out are failures, although Shaka calls them "aborted" | Avoids wrong evidence |
| Store the text of playlists | Store a short fingerprint and the size | Playlists are full of signed addresses, and none of the five rules needs the text |
| Any buffering is a freeze | Loading after a jump is not a freeze | Avoids false alarms |
| Send back with `Content-Encoding: gzip` | Send as a plain binary file, and unpack in the page | The browser would otherwise unpack it before our size guard |
| Confidence from 0 to 1 | "4 of 4 checks agree", with the checks listed | A made-up decimal can't be explained |
| About 20,000 uploads a day | Plan for about 10,000 until measured | Index writes and deletes also count |
| `adapter-*` packages | One package, `playback-blackbox`, with adapters inside | One install and one import |

---

## 4. Phases

Every phase ends the same way: lint, unit tests, tests in real Chrome, screenshots at 390, 760 and 1280 px, README updated,
commit, push, a short report to the owner, a request for a screen recording for the launch video, then **stop and wait**.

### Phase 0: Foundations
**Build**
- [x] Update BLACKBOX.md and DESIGN.md to match this file, and link it from AGENTS.md
- [x] Copy the prototype into `prototype/`, as a reference that is never deployed
- [x] npm workspaces: `packages/recorder`, `packages/diagnose`, `apps/web`, `apps/server`
- [x] ESLint, unit tests, one Playwright test, and GitHub Actions to run them on each push

**Look up first, and write the answers in DESIGN.md**
- [x] Is Cloudflare's rate limiting available on the free Workers plan? **Still open:** its docs don't say. We find out on the first deploy in Phase 4. If not, we count requests in D1
- [x] The size limit for requests sent while a page closes: 64 KiB, confirmed in the Fetch standard
- [x] The recommended way to test Workers locally: Wrangler's test harness. It needs Node 22.19 or later, or 24
- [x] Shaka event names: all the ones we need are in 5.3.8. Check again on 5.4 when the adapter is built

**Done when** `npm install` and `npm run dev` open the site shell, and GitHub shows a green check.

### Phase 1: Recorder
**Build**
- [x] Report format version 1, with a checker
- [x] The five-minute memory with a 2 MB limit
- [x] `createBlackbox`, `attach`, `report`, detach, and all four modes. Turning on by code arrives with the server in Phase 4
- [x] Shaka and `<video>` adapters
- [x] Remove secrets: cut the query from web addresses, mask parts that look like tokens, never store licence contents
- [x] Keep notes through a crash or reload, using the browser's IndexedDB
- [x] Without a server, `report()` saves a `.blackbox` file

**Tests:** old notes dropped in the right order, secrets removed, notes survive a reload, detach leaves nothing behind, an
error inside Black Box never reaches the player.

**Measure:** package size (8 KB or less, compressed), time per sample (1 ms or less on a slowed processor), memory (4 MB
or less), report size per minute.

**Done when** the owner breaks a video on a test page and gets a valid file, with both Shaka and a plain `<video>`.

**Measured on 30 Dec 2026** (laptop with Intel UHD graphics, `packages/recorder/measure.mjs`)
| What | Result | Target |
|---|---|---|
| Package size, compressed | 5.1 KB | 8 KB or less |
| Memory when completely full | 3.1 MB | 4 MB or less |
| Report file | about 4 to 5 KB per minute of playback | none set |
| One reading, normal speed | 0.2 ms | none set |
| One reading, 4× slower processor | 0.8 to 0.9 ms | 1 ms or less |

The first target was 0.2 ms, which we missed. The owner approved 1 ms: a reading happens twice a second, so it costs under
0.2% of a slowed processor, and what is left is mostly the browser answering simple questions about the video.

### Phase 2: Report page
**Build**
- [x] Open a `.blackbox` file by dropping it on the page. No server needed
- [x] Treat the file as untrusted: check the format, limit the unpacked size, show everything as plain text
- [x] Three layers: the answer, then what happened (timeline), then the full notes
- [x] "What the viewer saw": a drawn screen that shows playing, loading, frozen or error at the chosen moment
- [x] Copy as a bug ticket, and copy the full notes
- [x] Works with keyboard, screen reader and phone

**Done when** someone who doesn't know video can say what broke after reading a report. Test it with one real person.

**Built on 30 Dec 2026.** Lighthouse on a local copy: 100 in all four categories for the empty page. With a report open: performance 93,
the others 100. **Still to do:** the test with one real person, by the owner. The page states facts only ("piece 11 wasn't found").
Naming the cause and the fix is Phase 3.

### Phase 3: Diagnosis
**Build** five rules, each with its evidence and with what was ruled out:
1. A piece is missing or the server failed
2. The internet was too slow
3. The connection dropped
4. The copy protection (DRM) licence failed
5. The live playlist stopped updating

- [x] "We don't know" is a proper answer, with the facts we do have
- [x] Explain Shaka error codes, reusing StreamDoctor's guide
- [x] Healthy recordings as tests, so that we don't invent problems

**Done when** each rule passes its tests, including healthy recordings and look-alike cases.

**Built on 30 Dec 2026.** Tested with ten real recordings (seven broken, three healthy) and 17 made-up cases, most of them look-alikes. All give the
right answer, or "we don't know" where that is right. These were also used while writing the rules, so they prove that the rules work,
**not how accurate they are**. The accuracy test on other films is in Phase 5.

**Open:** measure Lighthouse performance of an open report again, with the laptop plugged in. On battery it gave 61 to 86, but the Phase 2 page,
which had scored 93, gave only 60 to 70 in the same test. So the laptop was slow, not the new code. The other three categories are 100.

### Phase 4: Server
**Build**
- [x] The Worker: receive, fetch by link, list, delete, delete after 14 days
- [x] A public key that can only add reports, and a secret admin key that is stored hashed
- [x] Limits on size and number of requests, and no storing of IP addresses
- [x] Sending with retries, and no duplicates
- [x] Inbox: similar reports grouped together, newest first
- [x] One-viewer mode: create a link or code that expires after 48 hours
- [x] Setup guide written for a frontend engineer, with every command

**Owner's part:** create a free Cloudflare account and run the deploy commands from the guide.

**Done when** the owner reports a freeze on a phone and opens the link on a laptop. Load test results are in the README.

**Built on 31 Dec 2026** and tested on a laptop with Cloudflare's own local engine. **Not done yet:** the owner's deploy, the test with a real phone, and the
load numbers of the real server. We also learn then whether the free plan includes the rate limiter. If not, delete one line; our daily limits stay.

### Phase 5: Website and Bug Zoo
**Build**
- [x] Rebuild the prototype in Next.js, following section 2
- [x] Bring performance from 69 to 90 or more, using the steps in section 2
- [x] Bug Zoo: a page of faults that anyone can trigger, each making a real report
- [x] Accuracy test: run each fault many times, on films not used while writing the rules. Publish right and wrong answers per rule
- [x] Docs: install, modes, privacy, running your own server

**Owner's part:** deploy to Vercel.

**Done when** the Lighthouse targets are met on the deployed site and the accuracy table is in the README.

**Built on 1 Jan 2027.** The owner deploys on Vercel at the very end, so the check of the deployed site and the test with a real phone move there.

**Accuracy test:** `npm run accuracy`, in `packages/diagnose/accuracy`. A real server breaks real films in Chrome, and each report is compared with what was
really broken. The practice films found these weaknesses, which are fixed: a lost connection and slow internet in a plain `<video>`, damaged pieces that the
server sends as a success, a film that ends far too early, and a long wait after a jump. The published numbers come from two other films. Both that test and
Lighthouse run on GitHub's machines (Actions, Measure), because a laptop on battery slows down and goes to sleep.

| Check, on GitHub's machine | Result | Target |
|---|---|---|
| Right answers on two unseen films | 129 of 130, one "we don't know", none wrong | none set |
| The same, with hls.js added in Phase 6 | 230 of 230 | none set |
| Lighthouse performance: home, Bug Zoo, docs | 100 | 90 or more |
| Lighthouse performance: open report, inbox | 95, 97 | 90 or more |
| Lighthouse accessibility, best practices, SEO | 100 (the inbox has SEO 60, because it is hidden from search engines on purpose) | 100 |
| First load of the home page, before the 3D | 310 KB | 1 MB or less |

The performance numbers are the middle one of three. The first visit to the home page and to a report gave 79, each time. The deployed site has to show whether
that is only this machine warming up.

### Phase 6: Launch
**Build**
- [x] hls.js adapter (1 Jan 2027). The script-tag build is now 7.99 KB, so the 8 KB limit leaves no room
- [ ] Add Black Box to MyFAST, with the consent line
- [ ] Test in Safari, on a real iPhone and Android phone, and on Samsung and LG TV emulators
- [ ] Release on npm, record a 30-second demo, write the portfolio text and a draft launch post

**Owner's part:** npm account, real phones, and posting. No LinkedIn post before this point.

**Done when** a new project can install it from npm and get its first report by following only the README.

---

## 5. Not in version 1
Accounts and teams, billing, a hosted service, dashboards across many viewers, screen or video recording, native mobile apps,
AI-written answers, and comparing two reports. New ideas go in this list, not into the current phase.

## 6. Risks
| Risk | What we do |
|---|---|
| The 3D is slow on cheap phones | Still pictures are always there, and phones fall back to them if we miss the target |
| It slows down someone's video | Limits are measured in Phase 1, before anything else is built on top |
| A wrong answer costs trust | Show the evidence, allow "we don't know", publish the accuracy |
| Private data in web addresses | Removed on the device, before anything is saved |
| The free database fills up | Size limits, 14-day deletion, and each project has its own |
| The plan keeps growing | Section 5 |

## 7. Changing this plan
Only the owner can change a locked decision. Write the change here.

| Date | Change | Reason |
|---|---|---|
| 30 Dec 2026 | Plan locked | First version |
| 30 Dec 2026 | Added the two halves: package and website | Owner's reminder that the package is the USP |
| 30 Dec 2026 | Time per reading on a slowed processor: 0.2 ms became 1 ms | Measured 0.8 to 0.9 ms. Approved by the owner |
| 1 Jan 2027 | Vercel, the phone test and the final Lighthouse check come at the very end | Owner's decision |
| 1 Jan 2027 | **Waiting for the owner's approval:** Bug Zoo reports stay in the visitor's browser, and can't be shared by link | Strangers' reports would otherwise fill the owner's database |
