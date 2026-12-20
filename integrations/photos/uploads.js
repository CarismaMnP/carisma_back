const { GetObjectCommand } = require('@aws-sdk/client-s3');
const sharp = require('sharp');
const { s3, bucketName, sequelize } = require('../../db');
const { hash } = require('../carparts/normalize');
const { UPLOAD_ID, uploads } = require('./urls');
const { cache } = require('./cache');

// Older admin uploads have a UUID and no file extension. Only serve decoded
// photos that still belong to a published manual listing.
const cacheId = id => hash('products/' + id);
let retryAt = 0;
async function copy(id) {
  if (!UPLOAD_ID.test(id) || Date.now() < retryAt) return null;
  try {
    const r = await s3.send(new GetObjectCommand({ Bucket: bucketName, Key: 'products/' + id }), {
      abortSignal: AbortSignal.timeout(6000),
    });
    if (!(r.ContentLength > 0) || r.ContentLength > 20 * 1024 * 1024) {
      r.Body.destroy();
      return null;
    }
    const original = Buffer.from(await r.Body.transformToByteArray());
    const jpeg = await sharp(original, { limitInputPixels: 80000000 })
      .rotate()
      .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 88 })
      .toBuffer();
    await cache
      .save(cacheId(id), jpeg)
      .catch(() => console.warn('[photos] Manual cache write failed'));
    return jpeg;
  } catch (e) {
    if (e.$metadata?.httpStatusCode === 403) retryAt = Date.now() + 60000;
    return null;
  }
}
async function warmUploads(stopping) {
  if (Date.now() < retryAt) return;
  const [products] = await sequelize.query(`SELECT images FROM products
    WHERE source='manual' AND NOT "isDeleted" AND count>0`);
  for (const p of products)
    for (const url of p.images || []) {
      if (stopping() || Date.now() < retryAt) return;
      if (typeof url !== 'string' || !url.startsWith(uploads)) continue;
      const id = url.slice(uploads.length);
      if (UPLOAD_ID.test(id) && !(await cache.has(cacheId(id)))) await copy(id);
    }
}
async function uploadPhoto(req, res) {
  const { id } = req.params;
  if (!UPLOAD_ID.test(id)) return res.status(404).end();
  try {
    const [rows] = await sequelize.query(
      `SELECT 1 FROM products WHERE source='manual' AND NOT "isDeleted"
      AND images::jsonb @> jsonb_build_array($1::text) LIMIT 1`,
      { bind: [uploads + id] },
    );
    if (!rows.length) return res.status(404).end();
    const key = cacheId(id);
    res.set('X-Content-Type-Options', 'nosniff');
    if (await cache.has(key))
      return res.sendFile(cache.filename(key), { dotfiles: 'allow', maxAge: '1d' });
    const bytes = await copy(id);
    if (bytes)
      return res.set('Cache-Control', 'public, max-age=86400').type('image/jpeg').send(bytes);
    // Expire the message immediately so a later successful restore wins.
    return res
      .set({
        'Cache-Control': 'no-store',
        'X-Photo-Status': 'temporarily-unavailable',
        'Content-Security-Policy': "default-src 'none'",
      })
      .type('image/svg+xml')
      .send(
        '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">' +
          '<rect width="800" height="600" fill="#f5f5f3"/><g fill="none" stroke="#626763" stroke-width="4">' +
          '<rect x="356" y="214" width="88" height="69" rx="8"/><circle cx="414" cy="235" r="7"/>' +
          '<path d="M357 272l27-26 22 22 15-12 22 19"/></g>' +
          '<text x="400" y="344" text-anchor="middle" fill="#464b47" font-family="sans-serif" font-size="29">Photo temporarily unavailable</text></svg>',
      );
  } catch {
    return res.status(503).end();
  }
}
module.exports = { uploadPhoto, warmUploads };
