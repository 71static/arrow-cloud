/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The engine is pure ESM and safe to run server-side; keep it external so it
  // isn't bundled into client chunks.
  serverExternalPackages: ['@arrow71/core', '@prisma/client'],
  eslint: {
    // The OSS line uses Prettier + tsc, not ESLint. `npm run typecheck` + `npm test` gate CI.
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
