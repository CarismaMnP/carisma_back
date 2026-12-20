const sharp = require('sharp');
const { sequelize } = require('../../db');
const { hash } = require('../carparts/normalize');
const { bridge } = require('../carparts/transport');

// Only the current public album may use the fallback. The customer never
// supplies the Checkmate or object storage path.
async function lookup(ids) {
  const [rows] = await sequelize.query(
    `
    SELECT i.id, i.url, i.source
    FROM carparts_images i JOIN products p ON p."carpartsGuid" = i.guid
    WHERE i.id = ANY($1::varchar[]) AND NOT p."isDeleted" AND p.source='carparts'
      AND (p."carpartsData"->>'reason') IS DISTINCT FROM 'private'
      AND p."carpartsData"->'photos' @> jsonb_build_array(jsonb_build_object('id',i.id))`,
    { bind: [ids] },
  );
  return rows;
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

module.exports = { lookup, originalPhotos };
