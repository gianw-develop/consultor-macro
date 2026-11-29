import type { NextConfig } from "next";

// Cabeceras de protección para todas las páginas.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() { return [{ source: "/:path*", headers: securityHeaders }]; },
  outputFileTracingIncludes: { "/api/learning/*": ["./private/learning-published/**/*"], "/annienexus/regimen": ["./data/macro/latest.json"], "/annienexus/cerebro": ["./data/macro/latest.json"] },
};

export default nextConfig;
