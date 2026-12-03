const crypto = require('crypto');

const STYLES = {
  stick: 'Simple hand-drawn stick figure illustration, thick black outlines, plain pale background, minimal detail, expressive stick figure characters',
  cartoon: 'Flat 2D cartoon illustration, bold outlines, bright flat colors, simple shapes, clean vector look',
  minimal: 'Minimal flat illustration, limited calm color palette, simple geometric shapes, lots of negative space'
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const U = process.env.SUPABASE_URL, K = process.env.SUPABASE_ANON_KEY, O = process.env.OPENAI_API_KEY;
  if (!U || !K || !O) return res.status(500).json({ error: 'Artwork is not configured yet' });
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/, '');
  const ur = await fetch(U + '/auth/v1/user', { headers: { apikey: K, Authorization: 'Bearer ' + token } });
  if (!ur.ok) return res.status(401).json({ error: 'Please log in again' });
  const uid = (await ur.json()).id;
  const { style, visual, character } = req.body || {};
  if (!STYLES[style] || typeof visual !== 'string' || !visual.trim() || visual.length > 500) return res.status(400).json({ error: 'Invalid scene request' });

  const since = new Date(Date.now() - 864e5).toISOString();
  const cr = await fetch(U + '/rest/v1/image_log?select=id&created_at=gte.' + since, {
    headers: { apikey: K, Authorization: 'Bearer ' + token, Prefer: 'count=exact', Range: '0-0' }
  });
  if (!cr.ok) return res.status(502).json({ error: 'Could not check the artwork limit' });
  const n = parseInt((cr.headers.get('content-range') || '0/0').split('/')[1], 10) || 0;
  if (n >= 24) return res.status(429).json({ error: 'Daily free artwork limit reached (24 images).' });

  const characterText = typeof character === 'string' ? character.slice(0, 160) : '';
  const prompt = STYLES[style] + '. ' + (characterText ? 'Recurring character: ' + characterText + '. ' : '') +
    'Scene: ' + visual.trim() + '. Vertical 9:16 composition. No text, captions, logos, watermark, or real people.';
  const model = process.env.IMAGE_MODEL || 'gpt-image-2.6-flare';
  let b64 = null;
  for (let attempt = 0; attempt < 2 && !b64; attempt++) {
    try {
      const r = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + O },
        body: JSON.stringify({ model, prompt, size: '1024x1536', quality: 'low', output_format: 'jpeg', n: 1, safety_identifier: crypto.createHash('sha256').update(uid).digest('hex') })
      });
      const d = await r.json();
      if (r.ok && d.data && d.data[0] && d.data[0].b64_json) b64 = d.data[0].b64_json;
      else {
        console.error('image failed: status', r.status, (d.error && d.error.message || '').slice(0, 200));
        if (r.status >= 400 && r.status < 500) break;
      }
    } catch (e) { console.error('image failed:', e.message); }
  }
  if (!b64) return res.status(502).json({ error: 'Could not draw this scene. Please try again.' });

  const objectPath = uid + '/img-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
  const upload = await fetch(U + '/storage/v1/object/audio/' + objectPath, {
    method: 'POST',
    headers: { apikey: K, Authorization: 'Bearer ' + token, 'content-type': 'image/jpeg', 'x-upsert': 'false' },
    body: Buffer.from(b64, 'base64')
  });
  if (!upload.ok) {
    console.error('image upload failed:', upload.status);
    return res.status(502).json({ error: 'Could not save the artwork. Please try again.' });
  }
  const logged = await fetch(U + '/rest/v1/image_log', {
    method: 'POST',
    headers: { apikey: K, Authorization: 'Bearer ' + token, 'content-type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ style })
  });
  if (!logged.ok) {
    console.error('image log failed:', logged.status);
    return res.status(502).json({ error: 'Could not record the artwork request.' });
  }
  return res.status(200).json({ path: objectPath });
};
