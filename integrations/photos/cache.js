const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { PHOTO_ID } = require('./urls');

const GiB = 1024 ** 3;
const reserve = 14 * GiB;
function photoCache(root = path.join(os.homedir(), '.cache', 'carisma-photos-v1')) {
  function filename(id) {
    if (!PHOTO_ID.test(id)) throw Error('Invalid photo id');
    return path.join(root, id.slice(0, 2), id + '.jpg');
  }
  async function room() {
    await fs.mkdir(root, { recursive: true, mode: 0o700 });
    const stats = await fs.statfs(root);
    return stats.bavail * stats.bsize - reserve;
  }
  async function has(id) {
    try {
      await fs.access(filename(id));
      return true;
    } catch (e) {
      if (e.code === 'ENOENT') return false;
      throw e;
    }
  }
  async function save(id, bytes) {
    const file = filename(id);
    if ((await room()) < bytes.length) return false;
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const temp = file + '.' + randomUUID() + '.tmp';
    try {
      await fs.writeFile(temp, bytes, { mode: 0o600, flag: 'wx' });
      await fs.rename(temp, file);
    } finally {
      await fs.unlink(temp).catch(() => {});
    }
    return true;
  }
  async function prune(covers, max = 14 * GiB) {
    const available = await room();
    const entries = [];
    let total = 0;
    for (const dir of await fs.readdir(root)) {
      if (!/^[a-f0-9]{2}$/.test(dir)) continue;
      for (const name of await fs.readdir(path.join(root, dir))) {
        const id = name.slice(0, 64);
        if (!PHOTO_ID.test(id) || id.slice(0, 2) !== dir || name !== id + '.jpg') continue;
        const stat = await fs.stat(filename(id)).catch(() => null);
        if (!stat) continue;
        total += stat.size;
        entries.push({ id, size: stat.size, time: stat.atimeMs, cover: covers.has(id) });
      }
    }
    let excess = Math.max(total - max, GiB - available);
    if (excess > 0) {
      entries.sort((a, b) => Number(a.cover) - Number(b.cover) || a.time - b.time);
      for (const entry of entries) {
        if (excess <= 0) break;
        await fs.unlink(filename(entry.id)).catch(e => {
          if (e.code !== 'ENOENT') throw e;
        });
        excess -= entry.size;
      }
    }
  }
  return { filename, has, save, room, prune };
}
module.exports = { photoCache, cache: photoCache() };
