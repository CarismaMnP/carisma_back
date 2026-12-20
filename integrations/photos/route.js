const { PHOTO_ID, UPLOAD_ID, uploads } = require('./urls');
const { isCatalogUrl, storage } = require('./availability');
const { lookup, originalPhotos } = require('./source');
const { sequelize } = require('../../db');

// Deduplicate simultaneous requests and group nearby gallery/cover misses.
// Keep SSH capacity for stock checks and paid orders. Don't queue stale work.
function queue(load, { lanes = 2, size = 8, delay = 80 } = {}) {
  const pending = new Map(),
    waiting = [];
  let active = 0,
    timer;
  function schedule() {
    if (timer || active >= lanes || !waiting.length) return;
    timer = setTimeout(() => {
      timer = null;
      const batch = waiting.splice(0, size);
      active++;
      schedule();
      Promise.resolve()
        .then(() => load(batch.map(t => t.row)))
        .catch(() => new Map())
        .then(result => {
          for (const task of batch) {
            pending.delete(task.row.id);
            task.resolve(result.get(task.row.id));
          }
          active--;
          schedule();
        });
    }, delay);
  }
  return row => {
    if (pending.has(row.id)) return pending.get(row.id);
    if (waiting.length >= 96) return Promise.resolve(null);
    const promise = new Promise(resolve => waiting.push({ row, resolve }));
    pending.set(row.id, promise);
    schedule();
    return promise;
  };
}

function photoRoute({ find = lookup, request = queue(originalPhotos) } = {}) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { id } = req.params;
    if (!PHOTO_ID.test(id)) return res.status(404).end();
    try {
      const [row] = await find([id]);
      if (!row) return res.status(404).end();
      // Existing tabs and saved carts can still contain the emergency URL.
      if (!storage.isDenied() && isCatalogUrl(row.url)) return res.redirect(302, row.url);
      const bytes = await request(row);
      if (res.destroyed) return;
      if (bytes) return res.set('X-Content-Type-Options', 'nosniff').type('image/jpeg').send(bytes);
    } catch (e) {
      console.warn('[photos] Catalog read failed', e.name);
    }
    res.set('Retry-After', '5').status(503).end();
  };
}

// Preserve both formats of manual photo links for previously loaded pages.
async function manualPhoto(req, res) {
  const { product, id } = req.params;
  res.set('Cache-Control', 'no-store');
  let url;
  if (product !== undefined && /^\d{1,9}$/.test(product) && PHOTO_ID.test(id)) {
    url = uploads + 'migrated-manual/' + product + '/' + id + '.jpg';
  } else if (product === undefined && UPLOAD_ID.test(id)) {
    url = uploads + id;
  } else return res.status(404).end();
  try {
    const [rows] = await sequelize.query(
      `SELECT 1 FROM products WHERE source='manual' AND NOT "isDeleted"
        AND ($1::integer IS NULL OR id=$1) AND images::jsonb @> jsonb_build_array($2::text) LIMIT 1`,
      { bind: [product || null, url] },
    );
    if (!rows.length) return res.status(404).end();
    return res.redirect(302, url);
  } catch {
    return res.status(503).end();
  }
}
module.exports = { queue, photoRoute, manualPhoto };
