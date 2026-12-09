const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig = {
  output: "standalone",
  poweredByHeader: false,

  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/.prisma/client/**/*",
      "./node_modules/@prisma/client/**/*",
    ],
  },

  // Expose only non-secret values to the browser (the shared validation needs the OTP length).
  env: {
    NEXT_PUBLIC_EMAIL_OTP_LENGTH: process.env.EMAIL_OTP_LENGTH || "6",
    NEXT_PUBLIC_OTP_RESEND_COOLDOWN: process.env.EMAIL_OTP_RESEND_COOLDOWN || "30",
  },

  images: {
    formats: ["image/avif", "image/webp"],
    // Product images are served from /public/uploads; no remote hosts are allowed.
    remotePatterns: [],
    deviceSizes: [360, 480, 640, 768, 1024, 1280, 1536, 1920],
    imageSizes: [64, 96, 128, 200, 256, 320, 400],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },

  // Images uploaded after the server started are not in the static public-file table; serve them
  // from disk (afterFiles = only when no static file matched). Also lets next/image optimise them.
  async rewrites() {
    return { beforeFiles: [], afterFiles: [{ source: "/uploads/:path*", destination: "/api/media/:path*" }], fallback: [] };
  },

  // The catalogue moved from /shop to /jewellery; keep old links, bookmarks and saved banner URLs working.
  async redirects() {
    return [{ source: "/shop", destination: "/jewellery", permanent: true }];
  },

  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
