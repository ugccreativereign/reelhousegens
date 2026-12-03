 const SHOTSTACK_BASE = 'https://api.shotstack.io/stage';
const captionCss = text => {
  const length = String(text || '').length;
  const fontSize = length > 24 ? 34 : length > 18 ? 38 : 42;
  return `p{margin:0;padding:8px 16px;font-family:Arial,sans-serif;font-weight:700;font-size:${fontSize}px;line-height:1.1;color:#fff;text-align:center;text-transform:uppercase;white-space:nowrap;background-color:rgba(0,0,0,0.72);border-radius:8px}`;
};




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
  let start = 0;
  while (start < totalWords) {
    let end = start;
    while (end < totalWords - 1 && end - start < 2 && !/[.!?]["\u201d]?$/.test(String(words[end].w || ''))) end++;
    const nextStart = end + 1 < totalWords ? words[end + 1].start : words[totalWords - 1].end + 0.3;
    captions.push({ text: words.slice(start, end + 1).map(word => word.w).join(' ').toUpperCase(), start: words[start].start, length: Math.max(0.3, nextStart - words[start].start) });
    start = end + 1;
  }
  return { scenes, captions, total: boundaries[boundaries.length - 1] };
}




async function footage(query, minimumDuration, key, used) {
  const terms = String(query || '').toLowerCase().match(/[a-z0-9]+/g) || [];
  const searches = [...new Set([terms.slice(0, 3).join(' '), terms.slice(0, 2).join(' '), terms[0] || '', 'nature landscape'].filter(Boolean))];
  for (const search of searches) {
    try {
      const url = 'https://pixabay.com/api/videos/?key=' + encodeURIComponent(key) + '&q=' + encodeURIComponent(search) + '&per_page=20&safesearch=true';
      const response = await fetch(url);
      if (!response.ok) continue;
      const data = await response.json();
      const hit = (data.hits || []).find(item => !used.has(item.id) && item.duration >= minimumDuration && item.videos && (item.videos.medium || item.videos.small || item.videos.large));
      if (hit) {
        const video = hit.videos.medium || hit.videos.small || hit.videos.large;
        if (video.url) { used.add(hit.id); return video.url; }
      }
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
  if (!supabaseUrl || !supabaseKey || !shotstackKey) return res.status(500).json({ error: 'Video rendering is not configured yet' });
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  const userResponse = await fetch(supabaseUrl + '/auth/v1/user', { headers: { apikey: supabaseKey, Authorization: 'Bearer ' + token } });
  if (!userResponse.ok) return res.status(401).json({ error: 'Please log in again' });
  const userId = (await userResponse.json()).id;
  const { path, words, counts, images } = req.body || {};
  const imageMode = Array.isArray(images);
  const visuals = imageMode ? images : (req.body || {}).visuals;
  if (typeof path !== 'string' || !path.startsWith(userId + '/') || path.includes('..') || !Array.isArray(words) || words.length < 5 || words.length > 400 || !Array.isArray(counts) || !Array.isArray(visuals) || counts.length < 1 || counts.length !== visuals.length || counts.length > 10 || (imageMode && (!images.every(item => typeof item === 'string' && item.startsWith(userId + '/') && !item.includes('..')) || images.length !== counts.length))) return res.status(400).json({ error: 'Invalid request' });
  const since = new Date(Date.now() - 864e5).toISOString();
  const countResponse = await fetch(supabaseUrl + '/rest/v1/renders?select=id&status=neq.failed&created_at=gte.' + since, { headers: { apikey: supabaseKey, Authorization: 'Bearer ' + token, Prefer: 'count=exact', Range: '0-0' } });
  const count = parseInt((countResponse.headers.get('content-range') || '0/0').split('/')[1], 10) || 0;
  if (count >= 3) return res.status(429).json({ error: 'Daily free video limit reached (3). Failed renders do not count.' });
  const signedResponse = await fetch(supabaseUrl + '/storage/v1/object/sign/audio/' + path, { method: 'POST', headers: { apikey: supabaseKey, Authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ expiresIn: 3600 }) });
  const signedData = await signedResponse.json();
  if (!signedResponse.ok || !signedData.signedURL) return res.status(400).json({ error: 'Voiceover file not found' });
  const audioUrl = supabaseUrl + '/storage/v1' + signedData.signedURL;
  const renderPlan = plan(words, counts.map(value => Math.max(1, Number(value) || 1)));
  const signObject = async objectPath => {
    const response = await fetch(supabaseUrl + '/storage/v1/object/sign/audio/' + objectPath, { method: 'POST', headers: { apikey: supabaseKey, Authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ expiresIn: 3600 }) });
    const data = await response.json();
    return response.ok && data.signedURL ? supabaseUrl + '/storage/v1' + data.signedURL : null;
  };
  const used = new Set();
  const sources = imageMode ? await Promise.all(images.map(signObject)) : [];
  if (!imageMode) {
    if (!pixabayKey) return res.status(500).json({ error: 'Video rendering is not configured yet' });
    for (let index = 0; index < renderPlan.scenes.length; index++) sources.push(await footage(String(visuals[index] || ''), Math.ceil(renderPlan.scenes[index].length), pixabayKey, used));
  }
  if (sources.length !== renderPlan.scenes.length || sources.some(source => !source)) return res.status(502).json({ error: 'Could not load visuals for every scene. Please try again.' });
  const body = { timeline: { background: '#000000', tracks: [
    { clips: renderPlan.captions.map(caption => ({ asset: { type: 'html', html: '<p>' + caption.text.replace(/[<>&]/g, '') + '</p>', css: captionCss(caption.text), width: 700, height: 140 }, start: caption.start, length: caption.length, position: 'bottom', offset: { y: 0.14 } })) },
    { clips: renderPlan.scenes.map((scene, index) => imageMode ? ({ asset: { type: 'image', src: sources[index] }, start: scene.start, length: scene.length, fit: 'cover', effect: index % 2 ? 'zoomOutSlow' : 'zoomInSlow' }) : ({ asset: { type: 'video', src: sources[index], volume: 0 }, start: scene.start, length: scene.length, fit: 'cover' })) },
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



