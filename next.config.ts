import type { NextConfig } from "next"

const nextConfig: NextConfig = {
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
