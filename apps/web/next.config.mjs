/** @type {import('next').NextConfig} */
const nextConfig = {
  // The repo has its own AGENTS.md, so Next.js must not write one.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The browser tests build their own copy, so they never disturb `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
