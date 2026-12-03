 const SHOTSTACK_BASE = 'https://api.shotstack.io/stage';
const CSS="p{margin:0;font-family:'Open Sans',sans-serif;font-weight:800;font-size:64px;line-height:1.15;color:#ffffff;text-align:center;text-transform:uppercase;text-shadow:3px 3px 0 #000,-3px -3px 0 #000,3px -3px 0 #000,-3px 3px 0 #000,0 4px 10px #000}";




function plan(words, counts) {
  const totalWords = words.length;
  const totalCount = counts.reduce((sum, count) => sum + count, 0) || 1;
  let accumulated = 0;
  const indexes = counts.map(count => {
    const index = Math.min(totalWords - 1, Math.round(accumulated * totalWords / totalCount));
    accumulated += count;
    return index;
  });
  const boundaries = indexes.map((index, position) => position === 0 ? 0 : words[index].start);
  boundaries.push(words[totalWords - 1].end + 0.4);
  const scenes = boundaries.slice(0, -1).map((start, index) => ({ start, length: Math.max(1, boundaries[index + 1] - start) }));
  const captions = [];
  for (let start = 0; start < totalWords; start += 3) {
    const end = start + 3 < totalWords ? words[start + 3].start : words[totalWords - 1].end + 0.3;
    captions.push({ text: words.slice(start, start + 3).map(word => word.w).join(' ').toUpperCase(), start: words[start].start, length: Math.max(0.3, end - words[start].start) });
  }
  return { scenes, captions, total: boundaries[boundaries.length - 1] };
}




async function footage(query, minimumDuration, key) {
  for (const search of [query, 'nature landscape', 'city skyline']) {
    try {
      const url = 'https://pixabay.com/api/videos/?key=' + encodeURIComponent(key) + '&q=' + encodeURIComponent(search.slice(0, 90)) + '&per_page=12&safesearch=true';
      const response = await fetch(url);
      const data = await response.json();
      const hit = (data.hits || []).find(item => item.duration >= minimumDuration && item.videos && (item.videos.medium || item.videos.small || item.videos.large));
      if (hit) { const video = hit.videos.medium || hit.videos.small || hit.videos.large; if (video.url) return video.url; }
    } catch (error) { console.error('footage failed:', error.message); }
  }
  return null;
}




module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY;
  const shotstackKey = process.env.SHOTSTACK_API_KEY;
  const pixabayKey = process.env.PIXABAY_API_KEY;
  if (!supabaseUrl || !supabaseKey || !shotstackKey || !pixabayKey) return res.status(500).json({ error: 'Video rendering is not configured yet' });
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  const userResponse = await fetch(supabaseUrl + '/auth/v1/user', { headers: { apikey: supabaseKey, Authorization: 'Bearer ' + token } });
  if (!userResponse.ok) return res.status(401).json({ error: 'Please log in again' });
  const userId = (await userResponse.json()).id;
  const { path, words, counts, visuals } = req.body || {};
  if (typeof path !== 'string' || !path.startsWith(userId + '/') || path.includes('..') || !Array.isArray(words) || words.length < 5 || words.length > 400 || !Array.isArray(counts) || !Array.isArray(visuals) || counts.length < 1 || counts.length !== visuals.length || counts.length > 10) return res.status(400).json({ error: 'Invalid request' });
  const since = new Date(Date.now() - 864e5).toISOString();
  const countResponse = await fetch(supabaseUrl + '/rest/v1/renders?select=id&status=neq.failed&created_at=gte.' + since, { headers: { apikey: supabaseKey, Authorization: 'Bearer ' + token, Prefer: 'count=exact', Range: '0-0' } });
  const count = parseInt((countResponse.headers.get('content-range') || '0/0').split('/')[1], 10) || 0;
  if (count >= 3) return res.status(429).json({ error: 'Daily free video limit reached (3). Failed renders do not count.' });
  const signedResponse = await fetch(supabaseUrl + '/storage/v1/object/sign/audio/' + path, { method: 'POST', headers: { apikey: supabaseKey, Authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ expiresIn: 3600 }) });
  const signedData = await signedResponse.json();
  if (!signedResponse.ok || !signedData.signedURL) return res.status(400).json({ error: 'Voiceover file not found' });
  const audioUrl = supabaseUrl + '/storage/v1' + signedData.signedURL;
  const renderPlan = plan(words, counts.map(value => Math.max(1, Number(value) || 1)));
  const sources = await Promise.all(renderPlan.scenes.map((scene, index) => footage(String(visuals[index] || '').split(/\s+/).slice(0, 6).join(' '), Math.ceil(scene.length), pixabayKey)));
  if (sources.some(source => !source)) return res.status(502).json({ error: 'Could not find footage for every scene. Please try again.' });
  const body = { timeline: { background: '#000000', tracks: [
    { clips: renderPlan.captions.map(caption => ({ asset: { type: 'html', html: '<p>' + caption.text.replace(/[<>&]/g, '') + '</p>', css: CSS, width: 640, height: 260 }, start: caption.start, length: caption.length, position: 'bottom', offset: { y: 0.18 } })) },
    { clips: renderPlan.scenes.map((scene, index) => ({ asset: { type: 'video', src: sources[index], volume: 0 }, start: scene.start, length: scene.length, fit: 'cover' })) },
    { clips: [{ asset: { type: 'audio', src: audioUrl }, start: 0, length: renderPlan.total }] }
  ] }, output: { format: 'mp4', size: { width: 720, height: 1280 } } };
  let renderId = null;
  let reason = '';
  for (let attempt = 0; attempt < 2 && !renderId; attempt++) {
    try {
      const response = await fetch(SHOTSTACK_BASE + '/render', { method: 'POST', headers: { 'x-api-key': shotstackKey, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json();
      if (response.ok && data.response && data.response.id) renderId = data.response.id;
      else { reason = 'status ' + response.status + ' ' + JSON.stringify(data).slice(0, 300); console.error('render submit failed:', reason); if (response.status >= 400 && response.status < 500) break; }
    } catch (error) { reason = error.message; console.error('render submit failed:', reason); }
  }
  if (!renderId) return res.status(502).json({ error: 'Could not start the render. Please try again.' });
  await fetch(supabaseUrl + '/rest/v1/renders', { method: 'POST', headers: { apikey: supabaseKey, Authorization: 'Bearer ' + token, 'content-type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ shotstack_id: renderId, status: 'queued' }) });
  return res.status(200).json({ id: renderId });
};
module.exports.plan = plan;



