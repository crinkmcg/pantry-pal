// Shared pantry data — synced between both phones via Vercel KV
// Falls back gracefully if KV is not configured

let kv = null;

async function getKV() {
  if (kv) return kv;
  try {
    const kvModule = await import('@vercel/kv');
    kv = kvModule.kv;
    return kv;
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  const { code } = req.query;

  if (!code) {
    return res.status(400).json({ error: 'Household code required' });
  }

  const key = `pantrypal:${code.toUpperCase()}`;
  const emptyData = { ingredients: [], shoppingList: [], lastUpdated: null };

  // ── GET ──────────────────────────────────────────────────
  if (req.method === 'GET') {
    try {
      const store = await getKV();
      if (!store) {
        // KV not configured — tell client to use localStorage only
        return res.status(200).json({ ...emptyData, kvAvailable: false });
      }
      const data = await store.get(key);
      return res.status(200).json({ ...(data || emptyData), kvAvailable: true });
    } catch (err) {
      console.error('KV get error:', err.message);
      return res.status(200).json({ ...emptyData, kvAvailable: false });
    }
  }

  // ── POST ─────────────────────────────────────────────────
  if (req.method === 'POST') {
    try {
      const store = await getKV();
      if (!store) {
        return res.status(200).json({ success: true, kvAvailable: false });
      }
      await store.set(key, req.body, { ex: 60 * 60 * 24 * 90 }); // 90 days TTL
      return res.status(200).json({ success: true, kvAvailable: true });
    } catch (err) {
      console.error('KV set error:', err.message);
      return res.status(200).json({ success: false, kvAvailable: false });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
