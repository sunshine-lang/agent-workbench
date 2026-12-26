import {
  PROVIDER_IDS,
  PROVIDER_NAMES,
  type ProviderStatus,
} from "../lib/provider-types"

export const providerFixture: ProviderStatus[] = PROVIDER_IDS.map((id) => ({
  id,
  name: PROVIDER_NAMES[id],
  baseURL: "https://" + id + ".example.test/v1",
  defaultBaseURL: "https://" + id + ".example.test/v1",
  hasKey: id === "siliconflow",
  configured: id === "siliconflow",
  overridden: false,
  keyHint: id === "siliconflow" ? "••••demo" : "",
  source: id === "siliconflow" ? "env" : "unconfigured",
  thinkingStyle:
    id === "siliconflow"
      ? "siliconflow_budget"
      : id === "openai"
        ? "openai_effort"
        : "none",
}))
export const connected = {
  providers: providerFixture,
  configured: true,
  connected: true,
  locked: false,
}
