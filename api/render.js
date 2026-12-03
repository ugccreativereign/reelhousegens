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
  for (let start = 0; start < totalWords; start += 3) {
    const end = start + 3 < totalWords ? words[start + 3].start : words[totalWords - 1].end + 0.3;
    captions.push({ text: words.slice(start, start + 3).map(word => word.w).join(' ').toUpperCase(), start: words[start].start, length: Math.max(0.3, end - words[start].start) });
  }
  return { scenes, captions, total: boundaries[boundaries.length - 1] };
}




async function footage(query, minimumDuration, key) {
  const stopWords = new Set(['a','an','and','at','by','for','from','in','into','of','on','or','the','to','with','then','that','this','one','person','showing','close','up','shot','soft','light','dark','empty','before','after','faint','cutting','through','wide','aerial','no','other','blue','warm','glow','starting','edges','calm','steady','slow','fade','out','lens','flare','view','as','scene']);
  const terms = String(query || '').toLowerCase().match(/[a-z0-9]+/g)?.filter(word => word.length > 2 && !stopWords.has(word)) || [];
  if (!terms.length) return null;

  const searches = [...new Set([
    terms.slice(0, 5).join(' '),
    terms.slice(0, 3).join(' '),
    terms.filter(term => ['road','roads','mountain','sunrise','sunset','car','headlights','steering','wheel','switchback','windshield','horizon'].includes(term)).slice(0, 4).join(' ')
  ].filter(Boolean))];
  const queryWords = String(query || '').toLowerCase().split(/[^a-z0-9]+/);
  const hasRoadIntent = ['road','roads','highway','street','drive','driving','switchback'].some(term => queryWords.includes(term));
  const roadTerms = ['road','roads','highway','street','drive','driving','switchback','motorway'];
  for (const search of searches) {
    try {
      const url = 'https://pixabay.com/api/videos/?key=' + encodeURIComponent(key) + '&q=' + encodeURIComponent(search.slice(0, 90)) + '&per_page=40&safesearch=true';
      const response = await fetch(url);
      if (!response.ok) continue;
      const data = await response.json();
      const ranked = (data.hits || [])
        .filter(hit => hit.duration >= minimumDuration && hit.videos && (hit.videos.medium || hit.videos.small || hit.videos.large))
        .map(hit => {
          const tags = String(hit.tags || '').toLowerCase().split(',').map(tag => tag.trim());
          const matchingTerms = terms.filter(term => tags.some(tag => tag === term || tag.includes(term) || term.includes(tag)));
          const hasRoadMatch = tags.some(tag => roadTerms.some(term => tag === term || tag.includes(term)));
          return { hit, score: matchingTerms.length, hasRoadMatch };
        })
        .filter(item => item.score >= 2 && (!hasRoadIntent || item.hasRoadMatch))
        .sort((a, b) => b.score - a.score);
      const best = ranked[0];
      if (best) {
        const video = best.hit.videos.medium || best.hit.videos.small || best.hit.videos.large;
        if (video.url) return video.url;
      }
    } catch (error) {
      console.error('footage failed:', error.message);
    }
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
  const sources = await Promise.all(renderPlan.scenes.map((scene, index) => footage(String(visuals[index] || ''), Math.ceil(scene.length), pixabayKey)));
  if (sources.some(source => !source)) return res.status(502).json({ error: 'Could not find footage for every scene. Please try again.' });
  const body = { timeline: { background: '#000000', tracks: [
    { clips: renderPlan.captions.map(caption => ({ asset: { type: 'html', html: '<p>' + caption.text.replace(/[<>&]/g, '') + '</p>', css: captionCss(caption.text), width: 700, height: 140 }, start: caption.start, length: caption.length, position: 'bottom', offset: { y: 0.14 } })) },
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



