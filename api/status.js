module.exports = async (req, res) => {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY;
  const shotstackKey = process.env.SHOTSTACK_API_KEY;
  if (!supabaseUrl || !supabaseKey || !shotstackKey) return res.status(500).json({ error: 'Not configured' });
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  const userResponse = await fetch(supabaseUrl + '/auth/v1/user', { headers: { apikey: supabaseKey, Authorization: 'Bearer ' + token } });
  if (!userResponse.ok) return res.status(401).json({ error: 'Please log in again' });
  const id = String((req.query || {}).id || '');
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(id)) return res.status(400).json({ error: 'Invalid id' });
  const ownershipResponse = await fetch(supabaseUrl + '/rest/v1/renders?select=id&shotstack_id=eq.' + encodeURIComponent(id), { headers: { apikey: supabaseKey, Authorization: 'Bearer ' + token } });
  if (!ownershipResponse.ok) return res.status(502).json({ error: 'Could not check render ownership' });
  const rows = await ownershipResponse.json();
  if (!Array.isArray(rows) || !rows.length) return res.status(404).json({ error: 'Render not found' });
  try {
    const response = await fetch('https://api.shotstack.io/stage/render/' + encodeURIComponent(id), { headers: { 'x-api-key': shotstackKey } });
    const data = await response.json();
    if (!response.ok) { console.error('status failed:', 'status ' + response.status); return res.status(502).json({ error: 'Could not check render status' }); }
    const result = data.response || {};
    if (result.status === 'done' || result.status === 'failed') {
      await fetch(supabaseUrl + '/rest/v1/renders?shotstack_id=eq.' + encodeURIComponent(id), { method: 'PATCH', headers: { apikey: supabaseKey, Authorization: 'Bearer ' + token, 'content-type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ status: result.status }) });
      if (result.status === 'failed') console.error('render failed:', JSON.stringify(result.error || '').slice(0, 300));
    }
    return res.status(200).json({ status: result.status || 'queued', url: result.url || null });
  } catch (error) { console.error('status failed:', error.message); return res.status(502).json({ error: 'Could not check render status' }); }
};
