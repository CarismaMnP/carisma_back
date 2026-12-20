const R2_ORIGIN = 'https://pub-bc3786b523da4133a78648b83b419424.r2.dev';
const key = /^\/carparts\/9032\/[A-F0-9-]{36}\/[a-f0-9]{64}\.jpg$/;
function isCatalogUrl(url) {
  return (
    typeof url === 'string' &&
    url.startsWith(R2_ORIGIN + '/') &&
    key.test(url.slice(R2_ORIGIN.length))
  );
}

// Only check metadata. An isolated missing key must not reroute the catalog.
// Never wait for Cloudflare on a page or serialization request.
function availability() {
  let denied = false;
  async function check(url) {
    if (!isCatalogUrl(url)) return;
    const r = await fetch(url, {
      method: 'HEAD',
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
    if (r.status !== 403 && !r.ok) return;
    if (denied !== (r.status === 403)) {
      denied = r.status === 403;
      console.log('[photos] Public R2 access', denied ? 'denied' : 'restored');
    }
  }
  return { check, isDenied: () => denied };
}
const storage = availability();
function monitor(sequelize) {
  if (!process.env.CATALOG_PHOTO_ORIGIN) return;
  async function probe() {
    try {
      const [[sample]] = await sequelize.query(`SELECT images->>0 AS url FROM products
        WHERE source='carparts' AND count>0 AND NOT "isDeleted" AND images->>0 IS NOT NULL
        ORDER BY id DESC LIMIT 1`);
      await storage.check(sample?.url);
    } catch {
      /* Keep the last confirmed state on transient network failures. */
    }
  }
  probe();
  setInterval(probe, 60000).unref();
}
module.exports = { R2_ORIGIN, isCatalogUrl, storage, monitor };
