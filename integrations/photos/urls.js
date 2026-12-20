const PHOTO_ID = /^[a-f0-9]{64}$/;

// The DB continues to hold the original upload receipts. Only change the
// storefront representation, including photos queued for their first upload.
const uploads = 'https://pub-bc3786b523da4133a78648b83b419424.r2.dev/products/';
const r2 = uploads + 'migrated-manual/';
const UPLOAD_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
function productImages() {
  const stored = this.getDataValue('images');
  const origin = process.env.CATALOG_PHOTO_ORIGIN;
  if (!origin) return stored;
  if (this.getDataValue('source') === 'manual' && Array.isArray(stored)) {
    return stored.map(url => {
      if (typeof url !== 'string' || !url.startsWith(uploads)) return url;
      const key = url.slice(uploads.length);
      if (UPLOAD_ID.test(key)) return origin + '/api/public/upload-photo/' + key;
      if (!url.startsWith(r2)) return url;
      const match = /^(\d{1,9})\/([a-f0-9]{64})\.jpg$/.exec(url.slice(r2.length));
      return match ? origin + '/api/public/manual-photo/' + match[1] + '/' + match[2] : url;
    });
  }
  if (this.getDataValue('source') !== 'carparts') return stored;
  const data = this.getDataValue('carpartsData');
  if (data?.reason === 'private') return [];
  if (!Array.isArray(data?.photos)) return stored;
  return data.photos
    .filter(p => PHOTO_ID.test(p?.id))
    .map(p => origin + '/api/public/catalog-photo/' + p.id);
}

module.exports = { PHOTO_ID, productImages, r2, UPLOAD_ID, uploads };
