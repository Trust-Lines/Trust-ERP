import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    // Pin the workspace root: an empty package-lock.json in the parent
    // Trust-ERP folder otherwise makes Turbopack treat that as the root,
    // which breaks client-manifest resolution (e.g. sonner's Toaster).
    root: path.resolve(__dirname),
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      {
        // No other site may put the ERP in a frame (clickjacking). The public pages people open from
        // a link or a QR code (surveys, videos, item labels, review / quote / contract links) may
        // still be embedded, e.g. on the website.
        source: '/((?!survey|install/|video-upload|item/|review|quote|contract|unsubscribe|api/public).*)',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
