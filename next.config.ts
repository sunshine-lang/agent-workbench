import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // A running workbench creates its workspace locally, including README.md.
  outputFileTracingExcludes: { "/*": ["workspace/**/*", ".agent-workbench/**/*"] },
  experimental: {
    turbopackPluginRuntimeStrategy: "workerThreads",
  },
  turbopack: {
    resolveAlias: {
      clsx: "cn",
    },
  },
}

export default nextConfig
