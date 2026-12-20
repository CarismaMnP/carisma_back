const { PHOTO_ID, r2 } = require('./urls');
const { cache } = require('./cache');
const { lookup, loadBatch } = require('./source');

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

function photoRoute({ find = lookup, disk = cache, request = queue(loadBatch) } = {}) {
  return async (req, res) => {
    const { id } = req.params;
    const unavailable = () =>
      res.set({ 'Cache-Control': 'no-store', 'Retry-After': '5' }).status(503).end();
    try {
      if (!PHOTO_ID.test(id)) return res.status(404).end();
      const [row] = await find([id]);
      if (!row) return res.status(404).end();
      let bytes;
      if (!(await disk.has(id))) {
        bytes = await request(row);
        if (!bytes) return unavailable();
      }
      if (res.destroyed) return;
      res.set({
        'Content-Type': 'image/jpeg',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=3600',
      });
      if (bytes) return res.send(bytes);
      res.sendFile(disk.filename(id), { dotfiles: 'allow', cacheControl: false }, err => {
        if (err && !res.headersSent && !res.destroyed) unavailable();
      });
    } catch (e) {
      console.warn('[photos] Catalog read failed', e.name);
      if (!res.headersSent && !res.destroyed) unavailable();
    }
  };
}
// The hand-imported albums have no Checkmate identity. Serve the verified
// migration copies only for matching product references.
async function manualPhoto(req, res) {
  const { product, id } = req.params;
  if (!/^\d{1,9}$/.test(product) || !PHOTO_ID.test(id)) return res.status(404).end();
  const url = r2 + product + '/' + id + '.jpg';
  try {
    const [rows] = await require('../../db').sequelize.query(
      `SELECT 1 FROM products WHERE id=$1 AND NOT "isDeleted" AND source='manual'
        AND images::jsonb @> jsonb_build_array($2::text)`,
      { bind: [product, url] },
    );
    if (!rows.length) return res.status(404).end();
    const root = require('node:path').join(
      require('node:os').homedir(),
      '.local',
      'share',
      'carisma-manual-photos',
    );
    res.sendFile(id + '.jpg', { root, maxAge: '1d' }, err => {
      if (err && !res.headersSent && !res.destroyed) res.redirect(302, url);
    });
  } catch {
    res.status(503).end();
  }
}
module.exports = { queue, photoRoute, manualPhoto };
