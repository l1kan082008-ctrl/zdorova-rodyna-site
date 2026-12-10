import type { AppDatabase } from "../../../lib/database";
import type { PriceItem } from "../../prices/priceData";

const migration = "removal-prices-2026-12-10";
const removalIds = ["011", "010", "004", "006", "021", "022", "023"];

// Only upgrade the previous radio-wave tariff pair. New catalogues already
// contain these prices. A later admin edit or deletion must stay authoritative.
export async function migrateRemovalPrices(db: AppDatabase, catalog: PriceItem[]) {
  if (await db.prepare("SELECT value FROM price_catalog_meta WHERE key = ?").bind(migration).first()) return;

  const rows = removalIds.map(suffix => catalog.find(item => item.id === `official-256-${suffix}`))
    .filter((item): item is PriceItem => item?.category === "medical" && !!item.code);
  if (rows.length !== removalIds.length) return;

  // The unique marker and the seven changes share a transaction. Concurrent
  // cold starts can only write rows if they won the same marker.
  const token = crypto.randomUUID();
  const claim = db.prepare(`
    INSERT INTO price_catalog_meta (key, value)
    SELECT ?, ?
    WHERE (SELECT COUNT(*) FROM price_items WHERE category = 'medical' AND is_active = 1 AND (
      (id = 'official-256-010' AND code = '1174' AND amount = 500) OR
      (id = 'official-256-011' AND code = '1296' AND amount = 300)
    )) = 2
    AND NOT EXISTS (
      SELECT 1 FROM price_items WHERE
        id IN ('official-256-021', 'official-256-022', 'official-256-023')
        OR (id = 'official-256-004' AND (category <> 'medical' OR code <> '2011' OR is_active = 1))
        OR (id = 'official-256-006' AND (category <> 'medical' OR code <> '2013' OR is_active = 1))
        OR (id = 'official-256-005' AND is_active = 1)
        OR (is_active = 1 AND code IN ('2011','2013','2045','2046','1174','1296','4062')
            AND id NOT IN ('official-256-010','official-256-011'))
    )
    ON CONFLICT(key) DO NOTHING
  `).bind(migration, token);

  const updates = rows.map(item =>
    db.prepare(`
      INSERT INTO price_items (id, code, name, category, category_label, amount, aliases, sort_order, is_active)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, 1
      WHERE EXISTS (SELECT 1 FROM price_catalog_meta WHERE key = ? AND value = ?)
      ON CONFLICT(id) DO UPDATE SET
        code = excluded.code, name = excluded.name, amount = excluded.amount,
        aliases = excluded.aliases, is_active = 1, updated_at = CURRENT_TIMESTAMP
    `).bind(item.id, item.code, item.name, item.category, item.categoryLabel, item.amount,
      JSON.stringify(item.aliases ?? []), item.sortOrder, migration, token),
  );
  await db.batch([claim, ...updates]);
}
