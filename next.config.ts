import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: "/services",
        destination: "/how-i-work",
        permanent: true,
      },
      {
        source: "/projects/ai-sites",
        destination: "/pm-of-the-future",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/racefinder",
        destination: "https://lineup-race-calendar.vercel.app/racefinder",
      },
      {
        source: "/racefinder/:path*",
        destination: "https://lineup-race-calendar.vercel.app/racefinder/:path*",
      },
    ];
  },
};

export default nextConfig;
