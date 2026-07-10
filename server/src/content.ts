import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Item } from "@nga/shared";
import type { Repo } from "./db/repo.js";
import { log } from "./log.js";

const here = dirname(fileURLToPath(import.meta.url));
// content/ lives at the repo root, gitignored — read only by locally-run
// seed/sync scripts (and the dev server). It never ships in the image.
const LOTS_PATH = resolve(here, "../../content/lots.json");

interface LotFile {
  id: string;
  title: string;
  description: string;
  /** Image filename inside content/lots/, served at /lots/<file>. */
  image?: string | null;
  /** Optional legacy emoji, shown only when a lot has no image. */
  emoji?: string;
}

export interface LotContent {
  id: string;
  title: string;
  description: string;
  imageUrl?: string;
  emoji?: string;
}

/** Read the declarative lot manifest (content/lots.json). Source of truth. */
export function loadLots(): LotContent[] {
  const raw = JSON.parse(readFileSync(LOTS_PATH, "utf8")) as LotFile[];
  const seen = new Set<string>();
  return raw.map((l) => {
    if (!l.id) throw new Error(`content/lots.json: every lot needs a stable "id"`);
    if (seen.has(l.id)) throw new Error(`content/lots.json: duplicate id "${l.id}"`);
    seen.add(l.id);
    return {
      id: l.id,
      title: l.title,
      description: l.description,
      emoji: l.emoji,
      imageUrl: l.image ? `/lots/${l.image}` : undefined,
    };
  });
}

/**
 * Idempotently upsert lots into the queue from content/lots.json. A lot already
 * in the table (by id) is left untouched — including ones already used/active —
 * so re-running never duplicates or resurrects a lot. New lots are appended to
 * the end of the queue.
 */
export async function syncLots(repo: Repo): Promise<{ added: number; skipped: number }> {
  const lots = loadLots();
  const base = Date.now(); // new lots sort after any existing (4-digit) seed keys
  let added = 0;
  let skipped = 0;
  let n = 0;
  for (const lot of lots) {
    if (await repo.getItem(lot.id)) {
      skipped++;
      continue;
    }
    const item: Item = {
      id: lot.id,
      title: lot.title,
      description: lot.description,
      emoji: lot.emoji,
      imageUrl: lot.imageUrl,
      status: "QUEUED",
      sortKey: `${base}-${String(n++).padStart(4, "0")}`,
    };
    await repo.putItem(item);
    added++;
  }
  log.info(`lots sync: ${added} added, ${skipped} already present (${lots.length} in manifest)`);
  return { added, skipped };
}
