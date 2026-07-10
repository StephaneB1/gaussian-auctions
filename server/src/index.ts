import { createApp } from "./app.js";
import { config } from "./config.js";
import { repo } from "./db/index.js";
import { ensureTable } from "./db/table.js";
import { runRollover } from "./domain/rollover.js";
import { log } from "./log.js";

async function main(): Promise<void> {
  // Locally (DynamoDB Local) create the table if needed. In production the table
  // is provisioned once via the AWS CLI, so we skip this.
  if (config.dynamoEndpoint) {
    await ensureTable().catch((e) => log.error("ensureTable failed", e));
  }

  // Idempotent rollover on boot — covers zero-traffic days after a restart.
  await runRollover(repo).catch((e) => log.error("boot rollover failed", e));

  const app = createApp();
  app.listen(config.port, () => {
    log.info(`${config.brandName} listening on :${config.port} (table ${config.tableName})`);
  });
}

main().catch((e) => {
  log.error("fatal boot error", e);
  process.exit(1);
});
