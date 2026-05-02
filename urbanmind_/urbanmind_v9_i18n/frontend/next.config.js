/** @type {import('next').NextConfig} */
const nextConfig = {
  /**
   * Allow <Image> (and regular <img>) from any backend host.
   * remotePatterns covers Next.js Image component; regular <img> tags
   * are unrestricted and only need CORS to be set correctly on the backend.
   */
  images: {
    remotePatterns: [
      // Local development backend
      { protocol: "http",  hostname: "localhost", port: "8000" },
      // Any HTTPS host — covers Railway, Render, Fly.io, etc.
      { protocol: "https", hostname: "**" },
    ],
  },

  /**
   * Vercel deployment:
   * Set NEXT_PUBLIC_API_URL in the Vercel dashboard (Project → Settings → Environment Variables).
   * No rewrites are needed when NEXT_PUBLIC_API_URL points directly to the backend.
   *
   * Local development fallback:
   * If .env.local is missing or NEXT_PUBLIC_API_URL is unset, rewrite /api/* to
   * localhost:8000 so the app still works without the env var.
   */
  async rewrites() {
    if (process.env.NEXT_PUBLIC_API_URL) {
      return []; // env var is set — axios talks directly to the backend, no proxy needed
    }
    return [
      {
        source: "/api/:path*",
        destination: "http://localhost:8000/api/:path*",
      },
    ];
  },
};

module.exports = nextConfig;
