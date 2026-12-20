const { hash } = require('../carparts/normalize');
const { R2_ORIGIN, storage } = require('./availability');
const PHOTO_ID = /^[a-f0-9]{64}$/;
const uploads = R2_ORIGIN + '/products/';
const UPLOAD_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

// Use the actual, ordered upload receipts (including legacy object names).
// Checkmate can supply originals while a listing is waiting for its photos.
function productImages() {
  const stored = this.getDataValue('images');
  const origin = process.env.CATALOG_PHOTO_ORIGIN;
  if (!origin || this.getDataValue('source') !== 'carparts') return stored;
  const data = this.getDataValue('carpartsData');
  if (data?.reason === 'private') return [];
  if (!Array.isArray(data?.photos)) return stored;
  const denied = storage.isDenied();
  if (
    !denied &&
    stored?.length &&
    stored.length === data.photos.length &&
    this.getDataValue('imagesHash') === hash(data.photos.map(p => p?.id))
  )
    return stored;
  return data.photos
    .filter(p => PHOTO_ID.test(p?.id))
    .map((p, i) => {
      const url = stored?.[i];
      if (!denied && typeof url === 'string' && url.endsWith('/' + p.id + '.jpg')) return url;
      return origin + '/api/public/catalog-photo/' + p.id;
    });
}
module.exports = { PHOTO_ID, productImages, UPLOAD_ID, uploads };
