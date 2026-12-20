const sharp = require('sharp');
const request = require('supertest');
const express = require('express');
jest.mock('../../integrations/carparts/transport', () => ({ bridge: jest.fn() }));
jest.mock('../../db', () => ({
  s3: { send: jest.fn() },
  bucketName: 'test-only',
  sequelize: { query: jest.fn() },
}));
const { bridge } = require('../../integrations/carparts/transport');
const { hash } = require('../../integrations/carparts/normalize');
const { productImages, uploads } = require('../../integrations/photos/urls');
const { storage, R2_ORIGIN } = require('../../integrations/photos/availability');
const { queue, photoRoute, manualPhoto } = require('../../integrations/photos/route');
const { originalPhotos } = require('../../integrations/photos/source');
const { sequelize } = require('../../db');
const a = 'a'.repeat(64),
  b = 'b'.repeat(64);
const origin = 'https://api.example.org';
const previous = process.env.CATALOG_PHOTO_ORIGIN;
beforeEach(() => {
  process.env.CATALOG_PHOTO_ORIGIN = origin;
});
afterEach(() => {
  if (previous === undefined) delete process.env.CATALOG_PHOTO_ORIGIN;
  else process.env.CATALOG_PHOTO_ORIGIN = previous;
  jest.restoreAllMocks();
});
function images(values) {
  return productImages.call({ getDataValue: k => values[k] });
}
test('uses current ordered public photos even when R2 is pending; leaves receipts untouched', () => {
  const p = {
    source: 'carparts',
    images: [],
    carpartsData: { photos: [{ id: b }, { id: 'invalid' }, { id: a }] },
  };
  expect(images(p)).toEqual([b, a].map(id => origin + '/api/public/catalog-photo/' + id));
  expect(p.images).toEqual([]);
  p.carpartsData.reason = 'private';
  expect(images(p)).toEqual([]);
  delete process.env.CATALOG_PHOTO_ORIGIN;
  p.images = ['https://original.test/1.jpg'];
  expect(images(p)).toEqual(p.images);
});
const photo = id =>
  R2_ORIGIN + '/carparts/9032/A49995C3-0A5F-473F-816F-12DE3D12F571/' + id + '.jpg';
test('uses published R2 links without reconstructing legacy keys or routing through the API', () => {
  const p = {
    source: 'carparts',
    images: [photo(a), photo('c'.repeat(64))],
    imagesHash: hash([a, b]),
    carpartsData: { photos: [{ id: a }, { id: b }] },
  };
  expect(images(p)).toEqual(p.images);
  p.imagesHash = hash([a, 'c'.repeat(64)]);
  expect(images(p)).toEqual([photo(a), origin + '/api/public/catalog-photo/' + b]);
  p.images = [photo(a)];
  expect(images(p)).toEqual([photo(a), origin + '/api/public/catalog-photo/' + b]);
});
test('a confirmed outage and recovery switch only Checkmate traffic; probe never downloads an image', async () => {
  const p = { source: 'carparts', images: [photo(a)], carpartsData: { photos: [{ id: a }] } };
  const manual = { source: 'manual', images: [uploads + 'abc'] };
  const probe = jest
    .spyOn(global, 'fetch')
    .mockResolvedValueOnce({ status: 404, ok: false })
    .mockResolvedValueOnce({ status: 403, ok: false })
    .mockResolvedValueOnce({ status: 200, ok: true });
  await storage.check('https://example.org/arbitrary');
  expect(probe).not.toHaveBeenCalled();
  await storage.check(photo(a));
  expect(images(p)).toEqual(p.images);
  expect(probe).toHaveBeenCalledWith(
    photo(a),
    expect.objectContaining({ method: 'HEAD', redirect: 'error' }),
  );
  await storage.check(photo(a));
  expect(images(p)).toEqual([origin + '/api/public/catalog-photo/' + a]);
  expect(images(manual)).toEqual(manual.images);
  await storage.check(photo(a));
  expect(images(p)).toEqual(p.images);
});
test('manual listings keep their direct originals; old paths redirect only for matching records', async () => {
  const id = '00000000-1111-2222-3333-444444444444';
  const p = {
    source: 'manual',
    images: [uploads + 'migrated-manual/1/' + a + '.jpg', uploads + id],
  };
  expect(images(p)).toEqual(p.images);
  const app = express().get('/manual/:product/:id', manualPhoto).get('/upload/:id', manualPhoto);
  await request(app).get('/manual/1/invalid').expect(404);
  await request(app)
    .get('/upload/' + a)
    .expect(404);
  expect(sequelize.query).not.toHaveBeenCalled();
  sequelize.query.mockResolvedValueOnce([[]]).mockResolvedValue([[{ ok: 1 }]]);
  await request(app)
    .get('/manual/1/' + a)
    .expect(404);
  await request(app)
    .get('/manual/1/' + a)
    .expect('location', p.images[0])
    .expect(302);
  await request(app)
    .get('/upload/' + id)
    .expect('location', p.images[1])
    .expect(302);
});
test('validates original photo ids and bytes; only uses the read-only bridge', async () => {
  const bytes = await sharp({ create: { width: 10, height: 20, channels: 3, background: 'red' } })
    .png()
    .toBuffer();
  const data = bytes.toString('base64');
  bridge.mockResolvedValueOnce({
    ok: true,
    images: [
      { id: a, data, sha256: hash(bytes) },
      { id: b, data, sha256: a },
    ],
  });
  const result = await originalPhotos([
    { id: a, source: { id: a } },
    { id: b, source: { id: b } },
  ]);
  expect(bridge.mock.calls[0][0]).toEqual({ action: 'images', images: [{ id: a }, { id: b }] });
  expect([...result.keys()]).toEqual([a]);
  expect((await sharp(result.get(a)).metadata()).format).toBe('jpeg');
});
test('coalesces overlapping requests and recovers after a failed batch', async () => {
  const f = jest
    .fn()
    .mockRejectedValueOnce(Error())
    .mockResolvedValue(new Map([[a, 'ok']]));
  const get = queue(f, { delay: 1 });
  expect(await Promise.all([get({ id: a }), get({ id: a }), get({ id: b })])).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
  expect(f).toHaveBeenCalledTimes(1);
  expect(await get({ id: a })).toBe('ok');
});
test('old catalog paths redirect to R2 and read only pending public originals without caching', async () => {
  const find = jest
    .fn()
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ id: a, url: photo(a) }])
    .mockResolvedValueOnce([{ id: b, url: null }])
    .mockResolvedValueOnce([{ id: b, url: 'https://example.org/file.jpg' }]);
  const jpeg = Buffer.from([255, 216, 3, 4]);
  const load = jest.fn().mockResolvedValueOnce(jpeg).mockResolvedValueOnce(null);
  const app = express().get('/:id', photoRoute({ find, request: load }));
  await request(app).get('/invalid').expect(404);
  expect(find).not.toHaveBeenCalled();
  await request(app)
    .get('/' + a)
    .expect(404);
  await request(app)
    .get('/' + a)
    .expect('Location', photo(a))
    .expect('Cache-Control', 'no-store')
    .expect(302);
  expect(load).not.toHaveBeenCalled();
  const response = await request(app)
    .get('/' + b)
    .expect('Content-Type', 'image/jpeg')
    .expect('Cache-Control', 'no-store')
    .expect(200);
  expect(response.body).toEqual(jpeg);
  await request(app)
    .get('/' + b)
    .expect(503)
    .expect('Cache-Control', 'no-store');
});
