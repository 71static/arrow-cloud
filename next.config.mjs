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
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          // HSTS is a no-op over http (local dev) and enforced by browsers on https.
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        ],
      },
    ];
  },
};

export default nextConfig;
