const { sequelize } = require('../../db');
const { lookup, loadBatch } = require('./source');
const { cache } = require('./cache');
const { PHOTO_ID } = require('./urls');
const { warmUploads } = require('./uploads');
const { setTimeout: sleep } = require('node:timers/promises');

// One background lane for public covers only. Gallery images are read on demand.
let stopping = false;
let nextPrune = 0;
const cooldown = new Map();
async function warm() {
  await warmUploads(() => stopping).catch(() => console.warn('[photos] Manual warmup failed'));
  const [rows] = await sequelize.query(`
    SELECT "carpartsData"->'photos'->0->>'id' AS id
    FROM products WHERE source='carparts' AND count>0 AND NOT "isDeleted"
      AND ("carpartsData"->>'reason') IS DISTINCT FROM 'private'
    ORDER BY ("createdAt" > NOW() - INTERVAL '2 days') DESC, "ebayCategory", name, products.id`);
  const covers = new Set(rows.map(r => r.id).filter(id => PHOTO_ID.test(id)));
  if (Date.now() >= nextPrune) {
    await cache.prune(covers);
    nextPrune = Date.now() + 30 * 60000;
    for (const [id, until] of cooldown) if (until < Date.now()) cooldown.delete(id);
  }
  const end = Date.now() + 240000;
  let batch = [],
    saved = 0,
    failed = 0;
  for (const id of covers) {
    if (stopping || Date.now() > end) break;
    if (cooldown.get(id) > Date.now() || (await cache.has(id))) continue;
    batch.push(id);
    if (batch.length < 12) continue;
    if ((await cache.room()) < 256 * 1024 * 1024) break;
    const result = await loadBatch(await lookup(batch));
    for (const key of batch) {
      if (result.has(key)) saved++;
      else {
        failed++;
        cooldown.set(key, Date.now() + 60 * 60000);
      }
    }
    if (!result.size) break;
    batch = [];
    await sleep(250);
  }
  if (batch.length && batch.length < 12 && !stopping && (await cache.room()) > 256 * 1024 * 1024)
    saved += (await loadBatch(await lookup(batch))).size;
  if (saved || failed) console.log('[photos] Cover cache', { saved, failed });
  return saved;
}
async function run() {
  while (!stopping) {
    const n = await warm().catch(e => {
      console.warn('[photos] Warmup failed', e.name);
      return 0;
    });
    if (!stopping) await sleep(n ? 1500 : 60000, null, { signal: stop.signal }).catch(() => {});
  }
  await sequelize.close();
}
const stop = new AbortController();
function shutdown() {
  stopping = true;
  stop.abort();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
run().catch(() => {
  process.exitCode = 1;
});
