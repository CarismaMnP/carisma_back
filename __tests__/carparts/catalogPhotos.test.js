const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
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
const { productImages, r2 } = require('../../integrations/photos/urls');
const { photoCache } = require('../../integrations/photos/cache');
const { queue, photoRoute, manualPhoto } = require('../../integrations/photos/route');
const { originalPhotos, storedPhoto } = require('../../integrations/photos/source');
const { s3, sequelize } = require('../../db');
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
test('retains unrelated manual uploads and handles only exact migrated keys', async () => {
  const p = { source: 'manual', images: ['https://example.test/a.jpg', r2 + '1/' + a + '.jpg'] };
  expect(images(p)).toEqual([p.images[0], origin + '/api/public/manual-photo/1/' + a]);
  const app = express().get('/:product/:id', manualPhoto);
  await request(app).get('/123/invalid').expect(404);
  expect(sequelize.query).not.toHaveBeenCalled();
  sequelize.query.mockResolvedValueOnce([[]]);
  await request(app)
    .get('/123/' + a)
    .expect(404);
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
test('uses only published object keys and rejects mismatched object bytes', async () => {
  const guid = 'A49995C3-0A5F-473F-816F-12DE3D12F571';
  const data = Buffer.from([255, 216, 1, 2]);
  const row = {
    bytes: data.length,
    sha256: hash(data),
    guid,
    url: 'https://example.org/private/file',
  };
  expect(await storedPhoto(row)).toBeNull();
  expect(s3.send).not.toHaveBeenCalled();
  row.url = 'https://example.org/carparts/9032/' + guid + '/' + a + '.jpg';
  s3.send.mockResolvedValue({
    Body: { transformToByteArray: async () => data },
    ContentLength: data.length,
  });
  expect(await storedPhoto(row)).toEqual(data);
  expect(await storedPhoto({ ...row, sha256: b })).toBeNull();
  s3.send.mockRejectedValueOnce(Object.assign(Error(), { $metadata: { httpStatusCode: 403 } }));
  expect(await storedPhoto(row)).toBeNull();
  expect(await storedPhoto(row)).toBeNull();
  expect(s3.send).toHaveBeenCalledTimes(3);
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
test('rejects unknown keys before disk access; keeps covers and respects free space', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'photos-'));
  const disk = photoCache(dir);
  try {
    jest.spyOn(fs, 'statfs').mockResolvedValue({ bavail: 40, bsize: 1024 ** 3 });
    const data = Buffer.from([255, 216, 3, 4]);
    expect(() => disk.filename('../secret')).toThrow();
    for (const id of [a, b]) await disk.save(id, data);
    await disk.prune(new Set([a]), 4);
    expect(await disk.has(b)).toBe(false);
    fs.statfs.mockResolvedValue({ bavail: 5, bsize: 1024 ** 3 });
    expect(await disk.save(b, data)).toBe(false);
    const find = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: a }])
      .mockResolvedValue([{ id: b }]);
    const load = jest.fn().mockResolvedValueOnce(data).mockResolvedValueOnce(null);
    const app = express().get('/:id', photoRoute({ find, disk, request: load }));
    await request(app).get('/invalid').expect(404);
    expect(find).not.toHaveBeenCalled();
    await request(app)
      .get('/' + a)
      .expect(404);
    const hit = await request(app)
      .get('/' + a)
      .expect(200)
      .expect('Content-Type', 'image/jpeg');
    expect(hit.body).toEqual(data);
    expect(load).not.toHaveBeenCalled();
    const cold = await request(app)
      .get('/' + b)
      .expect(200);
    expect(cold.body).toEqual(data);
    await request(app)
      .get('/' + b)
      .expect(503)
      .expect('Cache-Control', 'no-store');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('manual UUID uploads require an active reference, return a non-cacheable notice and recover', async () => {
  const { uploads } = require('../../integrations/photos/urls');
  const { uploadPhoto } = require('../../integrations/photos/uploads');
  const { cache } = require('../../integrations/photos/cache');
  const id = '00000000-1111-2222-3333-444444444444';
  expect(images({ source: 'manual', images: [uploads + id] })).toEqual([
    origin + '/api/public/upload-photo/' + id,
  ]);
  const app = express().get('/:id', uploadPhoto);
  jest.spyOn(cache, 'has').mockResolvedValue(false);
  jest.spyOn(cache, 'save').mockResolvedValue(true);
  sequelize.query.mockResolvedValueOnce([[]]).mockResolvedValue([[{ ok: 1 }]]);
  await request(app)
    .get('/' + id)
    .expect(404);
  expect(s3.send).not.toHaveBeenCalled();
  s3.send.mockRejectedValueOnce(Object.assign(Error(), { $metadata: { httpStatusCode: 403 } }));
  await request(app)
    .get('/' + id)
    .expect('Cache-Control', 'no-store')
    .expect('X-Photo-Status', 'temporarily-unavailable');
  const bytes = await sharp({ create: { width: 10, height: 20, channels: 3, background: 'blue' } })
    .png()
    .toBuffer();
  s3.send.mockResolvedValueOnce({
    Body: { transformToByteArray: async () => bytes },
    ContentLength: bytes.length,
  });
  jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 61000);
  const response = await request(app)
    .get('/' + id)
    .expect(200)
    .expect('Content-Type', 'image/jpeg');
  expect((await sharp(response.body).metadata()).format).toBe('jpeg');
  expect(cache.save).toHaveBeenCalledTimes(1);
});
