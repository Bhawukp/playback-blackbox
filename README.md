# Playback Black Box

A flight recorder for web video players. It keeps the last few minutes of what the player did and uploads them when
playback breaks. A viewer then replays that recording as a timeline and explains the most likely cause.

- **Recorder SDK** for Shaka Player, hls.js and plain `<video>`, small enough for production.
- **Crash-safe:** recordings survive a reload and upload on the next start.
- **Replay viewer** with aligned lanes for buffer, bitrate, network, DRM, errors and remote presses.
- **Diagnosis** that points to evidence on the timeline, with its accuracy measured in a public Bug Zoo.
- **Runs at ₹0:** Vercel, Cloudflare Workers and D1 free tiers.

> **Status:** design phase. No code yet. See [BLACKBOX.md](./BLACKBOX.md) for the plan and [DESIGN.md](./DESIGN.md)
> for the technical design.

## License
Open source under the [MIT](./LICENSE) license © 2026 Bhawuk Pahuja. Issues and ideas are welcome.
