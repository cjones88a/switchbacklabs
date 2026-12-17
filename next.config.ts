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
      {
        source: "/race-trackingV2",
        destination: "/4soh",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/4soh",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'self' https://4soh.org https://www.4soh.org",
          },
        ],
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
