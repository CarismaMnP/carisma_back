const sharp = require('sharp');
const { GetObjectCommand } = require('@aws-sdk/client-s3');
const { s3, bucketName, sequelize } = require('../../db');
const { hash } = require('../carparts/normalize');
const { bridge } = require('../carparts/transport');
const { cache } = require('./cache');

// Recheck the public manifest even on disk hits. Never use a request parameter
// as an object key, file path, remote URL, or Checkmate command.
async function lookup(ids) {
  const [rows] = await sequelize.query(
    `
    SELECT i.id, i.guid, i.url, i.sha256, i.bytes, i.source
    FROM carparts_images i JOIN products p ON p."carpartsGuid" = i.guid
    WHERE i.id = ANY($1::varchar[]) AND NOT p."isDeleted" AND p.source='carparts'
      AND (p."carpartsData"->>'reason') IS DISTINCT FROM 'private'
      AND p."carpartsData"->'photos' @> jsonb_build_array(jsonb_build_object('id',i.id))`,
    { bind: [ids] },
  );
  return rows;
}

let storageRetryAt = 0;
async function storedPhoto(row) {
  if (!row.url || !row.sha256 || Date.now() < storageRetryAt) return null;
  try {
    const key = new URL(row.url).pathname.slice(1);
    if (
      !key.startsWith('carparts/9032/' + row.guid + '/') ||
      !/^carparts\/9032\/[A-F0-9-]{36}\/[a-f0-9]{64}\.jpg$/.test(key)
    )
      return null;
    const r = await s3.send(new GetObjectCommand({ Bucket: bucketName, Key: key }), {
      abortSignal: AbortSignal.timeout(4500),
    });
    if (r.ContentLength !== row.bytes || r.ContentLength > 20 * 1024 * 1024) {
      r.Body.destroy();
      return null;
    }
    const data = Buffer.from(await r.Body.transformToByteArray());
    if (hash(data) === row.sha256 && data[0] === 255 && data[1] === 216) return data;
  } catch (e) {
    if (e.$metadata?.httpStatusCode !== 404) storageRetryAt = Date.now() + 60000;
  }
  return null;
}

async function originalPhotos(rows) {
  if (!rows.length) return new Map();
  const result = await bridge(
    { action: 'images', images: rows.map(r => r.source) },
    { timeout: 30000, maxBytes: 64 * 1024 * 1024 },
  );
  if (!result?.ok || !Array.isArray(result.images)) throw Error('Photo source unavailable');
  const data = new Map();
  for (const photo of result.images) {
    if (!photo.data || !rows.some(r => r.id === photo.id)) continue;
    const bytes = Buffer.from(photo.data, 'base64');
    if (hash(bytes) !== photo.sha256) continue;
    try {
      const jpeg = await sharp(bytes, { limitInputPixels: 80000000 })
        .rotate()
        .resize(1440, 1440, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toBuffer();
      data.set(photo.id, jpeg);
    } catch {
      /* An unreadable image must not abort the other items. */
    }
  }
  return data;
}

async function loadBatch(rows) {
  const images = new Map();
  await Promise.all(
    rows.map(async row => {
      const bytes = await storedPhoto(row);
      if (bytes) images.set(row.id, bytes);
    }),
  );
  const missing = rows.filter(row => !images.has(row.id));
  if (missing.length) {
    try {
      for (const [id, bytes] of await originalPhotos(missing)) images.set(id, bytes);
    } catch {
      console.warn('[photos] Checkmate batch unavailable', missing.length);
    }
  }
  for (const [id, bytes] of images) {
    await cache.save(id, bytes).catch(() => console.warn('[photos] Cache write failed'));
  }
  return images;
}
module.exports = { lookup, loadBatch, originalPhotos, storedPhoto };
