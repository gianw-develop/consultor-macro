import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";

// Caché del radar (ISR y unstable_cache) en Workers KV.
export default defineCloudflareConfig({ incrementalCache: kvIncrementalCache });
