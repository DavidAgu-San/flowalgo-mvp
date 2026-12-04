import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const base: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    // `npm run dev`: forward /api calls to the deployed stack, so the local UI
    // talks to the real Lambda backend. Set API_PROXY_URL in .env.local to the
    // `site_url` Terraform output, e.g. https://d1234abcd.cloudfront.net
    const target = process.env.API_PROXY_URL;
    return {
      ...base,
      async rewrites() {
        return target ? [{ source: "/api/:path*", destination: `${target}/api/:path*` }] : [];
      },
    };
  }

  // `npm run build`: a fully static site in out/, uploaded to S3 and served by CloudFront.
  return { ...base, output: "export" };
}
