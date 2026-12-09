/** @type {import('next').NextConfig} */
const TRUSS_SUPABASE_URL = "https://cxrgdjvkmvnuztubxldh.supabase.co";
const TRUSS_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Fs_dTxYT2nBFYVjLLG6vpg_n5b_NSa1";

const onVercel = Boolean(process.env.VERCEL);

const nextConfig = {
  // Self-host (GoDaddy / Docker / Hostinger) needs the standalone server. Vercel builds its own
  // output — `output: "standalone"` there skips the platform adapter.
  ...(onVercel ? {} : { output: "standalone" }),
  serverExternalPackages: [
    "@azure/identity",
    "@azure/storage-blob",
    "@grpc/grpc-js",
    "@spectrum-ts/core",
    "@spectrum-ts/imessage",
    "nice-grpc",
    "@photon-ai/advanced-imessage",
    "pg",
  ],
  // Cloud Agent / Cursor preview proxies rewrite the browser host away from localhost.
  // Use ** so multi-label hosts like p-3847-pod-....agent.cvm.dev are allowed.
  // "null" covers sandboxed preview iframes that send Origin: null (opaque origin).
  allowedDevOrigins: [
    "127.0.0.1",
    "localhost",
    "null",
    "**.agent.cvm.dev",
    "**.cvm.dev",
    "*.agent.cvm.dev",
    "*.cvm.dev",
  ],
  // Card unfurl images read these faces from disk at request time.
  outputFileTracingIncludes: {
    "/c/\\[short\\]/opengraph-image": ["./assets/card-preview/**/*"],
    "/\\[company\\]/card/\\[person\\]/opengraph-image": ["./assets/card-preview/**/*"],
  },
  experimental: {
    proxyClientMaxBodySize: "26mb",
    // Dynamic pages are not reused by the client router unless this is set.
    // Sidebar clicks then serve the prefetched segment instead of waiting on
    // the proxy and a fresh RSC request.
    staleTimes: {
      dynamic: 60,
      static: 300,
    },
    optimizePackageImports: ["lucide-react", "@base-ui/react"],
  },
  async redirects() {
    return [
      { source: "/pipeline", destination: "/jobs", permanent: false },
      { source: "/storm", destination: "/map", permanent: false },
      { source: "/jobs/:id", destination: "/jobs?job=:id", permanent: false },
      { source: "/settings/eagleview", destination: "/settings/integrations/eagleview", permanent: false },
      { source: "/settings/companycam", destination: "/settings/integrations/companycam", permanent: false },
      { source: "/settings/quickbooks", destination: "/settings/integrations/quickbooks", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/share/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }],
      },
      {
        source: "/q/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }],
      },
      {
        source: "/:company/card/:person",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }],
      },
      {
        source: "/api/share/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }],
      },
      {
        source: "/:path*",
        headers: [{ key: "Permissions-Policy", value: "geolocation=(self), microphone=(self)" }],
      },
    ];
  },
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || TRUSS_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      TRUSS_SUPABASE_PUBLISHABLE_KEY,
  },
};

export default nextConfig;
