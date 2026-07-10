import { config } from "./config.js";
import { syncLots } from "./content.js";
import { repo } from "./db/index.js";
import { ensureTable } from "./db/table.js";
import { log } from "./log.js";

// `npm run sync` — load any new lots from content/lots.json into the queue.
// Idempotent: safe to run against production whenever you add lots.
async function main(): Promise<void> {
  if (config.dynamoEndpoint) {
    await ensureTable();
  }
  const { added, skipped } = await syncLots(repo);
  log.info(
    added > 0 ? `✅ queued ${added} new lot(s)` : `✅ nothing new (${skipped} already present)`,
  );
}

main().catch((e) => {
  log.error("sync failed", e);
  process.exit(1);
});
