const SH=process.env.SHOTSTACK_MODE==='production'?'https://api.shotstack.io/edit/v1':'https://api.shotstack.io/stage';
function plan(words,counts){
 const T=words.length,S=counts.reduce((a,b)=>a+b,0)||1;
 // Character-level speech alignments can place adjacent words at the same or
 // slightly reversed timestamps. Keep the spoken order before creating clips.
 let previousStart=-0.02;
 const timed=words.map(word=>{
  const rawStart=Number(word.start),rawEnd=Number(word.end);
  const start=Math.max(0,Number.isFinite(rawStart)?rawStart:0,previousStart+0.02);
  previousStart=start;
  return {...word,start,end:Math.max(start+0.02,Number.isFinite(rawEnd)?rawEnd:start+0.02)};
 });
 const total=Math.max(timed[T-1].end,timed[T-1].start+0.3)+0.4;
 let acc=0;
 const idx=counts.map(c=>{const i=Math.min(T-1,Math.round(acc*T/S));acc+=c;return i});
 const b=idx.map((i,k)=>k===0?0:timed[i].start);b.push(total);
 const scenes=b.slice(0,-1).map((s,k)=>({start:s,length:Math.max(1,b[k+1]-s)}));
 const groups=[];let g=0;
 while(g<T){
  let e=g;
  while(e<T-1&&e-g<2&&!/[.!?]["\u201d]?$/.test(timed[e].w))e++;
  groups.push({text:timed.slice(g,e+1).map(w=>w.w).join(' ').toUpperCase(),start:timed[g].start});
  g=e+1;
 }
 // Merge cues too close to show separately. A minimum clip length would make
 // them overlap on the same Shotstack track.
 const merged=[];
 for(const cue of groups){
  const last=merged[merged.length-1];
  if(last&&cue.start-last.start<0.3)last.text+=' '+cue.text;
  else merged.push({...cue});
 }
 const caps=merged.map((cue,i)=>{
  const end=i+1<merged.length?merged[i+1].start-0.02:total;
  return {...cue,length:Math.max(0.02,end-cue.start)};
 });
 return{scenes,caps,total}
}
function captionTrack(caps,total){
 // One HTML5 layer owns every cue. Separate Shotstack HTML clips can briefly
 // show together at their boundary, making words appear doubled.
 const html='<div class="caption-wrap">'+caps.map((cue,i)=>'<p id="cue'+i+'" class="cue">'+escapeHtml(cue.text)+'</p>').join('')+'</div>';
 const css='html,body{margin:0;width:640px;height:260px;overflow:hidden;background:transparent}.caption-wrap{position:relative;width:640px;height:260px}.cue{position:absolute;bottom:0;left:0;right:0;box-sizing:border-box;margin:0 auto;max-width:600px;padding:12px 20px;border-radius:12px;background:rgba(0,0,0,.76);font-family:Arial,sans-serif;font-weight:800;font-size:48px;line-height:1.08;color:#fff;text-align:center;text-transform:uppercase;overflow-wrap:anywhere;opacity:0;visibility:hidden}';
 const js='const tl=gsap.timeline();'+caps.map((cue,i)=>{
  const start=Number(cue.start.toFixed(3)),end=Number((cue.start+cue.length).toFixed(3));
  return 'tl.set("#cue'+i+'",{autoAlpha:1},'+start+');tl.set("#cue'+i+'",{autoAlpha:0},'+end+');'
 }).join('');
 return {clips:[{asset:{type:'html5',html,css,js},start:0,length:total,width:640,height:260,position:'bottom',offset:{y:0.15}}]};
}
function stickClip(scene,visual,character){
 const words=String(visual||'').toLowerCase();
 const action=/run|race|chase|escape|walk|travel/.test(words)?'walk':/celebrat|win|success|happy|joy|cheer/.test(words)?'celebrate':/think|plan|idea|wonder|remember/.test(words)?'think':/point|show|discover|find|look/.test(words)?'point':/fall|drop|fail|trip|slip/.test(words)?'recover':'gesture';
 const color=/blue/.test(String(character||''))?'#4776d0':/green/.test(String(character||''))?'#39815b':/purple/.test(String(character||''))?'#7851a9':'#e45f4d';
 const html='<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280" viewBox="0 0 720 1280"><g id="actor" stroke="#17202a" stroke-width="22" stroke-linecap="round" stroke-linejoin="round" fill="none"><circle cx="360" cy="420" r="76" fill="#fffdf5"/><circle cx="337" cy="410" r="7" fill="#17202a" stroke="none"/><circle cx="383" cy="410" r="7" fill="#17202a" stroke="none"/><path d="M342 447 Q360 462 378 447" stroke-width="8"/><path d="M360 500 L360 710"/><path id="armL" d="M360 555 L265 640"/><path id="armR" d="M360 555 L455 640"/><path id="legL" d="M360 710 L285 900"/><path id="legR" d="M360 710 L435 900"/><path d="M324 505 L396 505 L386 535 L334 535 Z" fill="'+color+'" stroke="none"/></g></svg>';
 const js='const tl=gsap.timeline();'+
  (action==='walk'?'tl.to("#actor",{x:70,duration:3,ease:"power1.inOut"});tl.to("#armL",{rotation:24,transformOrigin:"360px 555px",duration:.35,yoyo:true,repeat:5},0);tl.to("#armR",{rotation:-24,transformOrigin:"360px 555px",duration:.35,yoyo:true,repeat:5},0);tl.to("#legL",{rotation:-22,transformOrigin:"360px 710px",duration:.35,yoyo:true,repeat:5},0);tl.to("#legR",{rotation:22,transformOrigin:"360px 710px",duration:.35,yoyo:true,repeat:5},0);':
  action==='celebrate'?'tl.to("#actor",{y:-70,duration:.45,yoyo:true,repeat:3,ease:"power1.inOut"});tl.to("#armL",{rotation:-80,transformOrigin:"360px 555px",duration:.3,yoyo:true,repeat:3},0);tl.to("#armR",{rotation:80,transformOrigin:"360px 555px",duration:.3,yoyo:true,repeat:3},0);':
  action==='think'?'tl.to("#armR",{rotation:-105,transformOrigin:"360px 555px",duration:.6,ease:"power1.out"});tl.to("#actor",{y:-12,duration:.7,yoyo:true,repeat:2},0);':
  action==='point'?'tl.to("#armR",{rotation:62,transformOrigin:"360px 555px",duration:.4,ease:"back.out(1.5)"});tl.to("#actor",{x:25,duration:1.2,yoyo:true,repeat:1},0);':
  action==='recover'?'tl.to("#actor",{rotation:18,transformOrigin:"360px 710px",duration:.35});tl.to("#actor",{rotation:0,y:-25,duration:.55,ease:"back.out(1.7)"});tl.to("#armL",{rotation:-55,transformOrigin:"360px 555px",duration:.35},.45);':
  'tl.to("#actor",{y:-18,duration:.55,yoyo:true,repeat:3,ease:"sine.inOut"});tl.to("#armR",{rotation:25,transformOrigin:"360px 555px",duration:.5,yoyo:true,repeat:2},0);tl.to("#armL",{rotation:-25,transformOrigin:"360px 555px",duration:.5,yoyo:true,repeat:2},0);');
 return {asset:{type:'html5',html,css:'html,body{margin:0;padding:0;width:720px;height:1280px;overflow:hidden;background:transparent}svg{position:absolute;inset:0}',js},start:scene.start,length:scene.length,width:720,height:1280,position:'center'};
}
async function footage(q,min,key,used){const w=String(q||'').split(/\s+/).filter(Boolean);
 for(const query of [w.slice(0,3).join(' '),w.slice(0,2).join(' '),w[0]||'','nature landscape']){if(!query)continue;try{
  const r=await fetch('https://pixabay.com/api/videos/?key='+key+'&q='+encodeURIComponent(query)+'&per_page=20&safesearch=true');const d=await r.json();
  const h=(d.hits||[]).find(x=>!used.has(x.id)&&x.duration>=min&&x.videos&&(x.videos.medium||x.videos.small||x.videos.large));
  if(h){const v=h.videos.medium||h.videos.small||h.videos.large;if(v.url){used.add(h.id);return v.url}}}catch(e){console.error('footage failed:',e.message)}}return null}

const CAPTION_SCHEMES={
 midnight:{bg:'#101729',fg:'#ffffff',accent:'#80e1ff'},
 warm:{bg:'#f3efe7',fg:'#15223a',accent:'#b9342c'},
 plum:{bg:'#271d37',fg:'#ffffff',accent:'#efd36e'}
};
function colorContrast(a,b){
 const luminance=h=>{const rgb=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4));return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722};
 const x=luminance(a),y=luminance(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)
}
function captionPalette(scheme,colors){
 if(scheme==='custom'){
  if(!colors||!['bg','fg','accent'].every(k=>typeof colors[k]==='string'&&/^#[0-9a-f]{6}$/i.test(colors[k])))return null;
  if(colorContrast(colors.bg,colors.fg)<4.5||colorContrast(colors.bg,colors.accent)<4.5)return null;
  return {bg:colors.bg,fg:colors.fg,accent:colors.accent}
 }
 return CAPTION_SCHEMES[scheme||'midnight']||null
}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function captionClips(lines,duration,palette=CAPTION_SCHEMES.midnight){
 const length=duration/lines.length;
 return lines.map((line,i)=>{
  const p=palette;
  const parts=line.trim().split(/\s+/);
  const stagger=Math.min(.1,Math.max(.04,(length-.8)/parts.length));
  const words=parts.map((word,n)=>'<span class="word" style="animation-delay:'+(0.1+n*stagger).toFixed(2)+'s">'+escapeHtml(word)+'</span>').join(' ');
  const html='<main><div class="lines"></div><div class="mark"></div><header>REELHOUSEGENS / CAPTION EDIT</header><section><small>'+String(i+1).padStart(2,'0')+' / '+String(lines.length).padStart(2,'0')+'</small><h1>'+words+'</h1><div class="rule"></div></section><footer>YOUR STORY, IN MOTION.</footer></main>';
  const css='html,body{margin:0;padding:0;width:720px;height:1280px;overflow:hidden;background:'+p.bg+';color:'+p.fg+';font-family:Arial,sans-serif}*{box-sizing:border-box}main{position:relative;width:720px;height:1280px;overflow:hidden;background:'+p.bg+'}.lines{position:absolute;inset:0;opacity:.11;background:repeating-linear-gradient(155deg,transparent 0,transparent 72px,'+p.accent+' 73px,'+p.accent+' 74px);animation:shift 5s linear both}.mark{position:absolute;left:52px;top:52px;bottom:52px;width:9px;background:'+p.accent+'}header,footer{position:absolute;left:92px;letter-spacing:3px;font-weight:800;font-size:18px}header{top:72px;color:'+p.accent+'}footer{bottom:75px}section{position:absolute;top:280px;bottom:260px;left:92px;right:65px;display:flex;flex-direction:column;justify-content:center}small{color:'+p.accent+';font-size:28px;font-weight:900;letter-spacing:3px;margin-bottom:28px}h1{font-size:66px;line-height:1.1;letter-spacing:-2px;font-weight:900;text-transform:uppercase;overflow-wrap:anywhere;margin:0}.word{display:inline-block;opacity:0;animation:rise .5s ease-out forwards}.rule{width:310px;height:13px;background:'+p.accent+';margin-top:42px;transform-origin:left;animation:grow .65s .25s both}@keyframes rise{from{opacity:0;transform:translateY(36px)}to{opacity:1;transform:translateY(0)}}@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}@keyframes shift{from{transform:translateX(-16px)}to{transform:translateX(16px)}}';
  return {asset:{type:'html5',html,css},start:i*length,length,width:720,height:1280,position:'center'};
 });
}
function presenterClips(lines,duration){
 const length=duration/lines.length;
 return lines.map((line,i)=>{
  const caption=escapeHtml(String(line).trim().toUpperCase());
  const pts=Array.from({length:14},(_,n)=>{const angle=(n/14)*Math.PI*2;const rad=n%2?220:255;return {x:360+Math.cos(angle)*rad,y:600+Math.sin(angle)*rad}});
  const links=pts.map((p,n)=>'<line class="link" x1="'+p.x.toFixed(1)+'" y1="'+p.y.toFixed(1)+'" x2="'+pts[(n+3+i*2)%14].x.toFixed(1)+'" y2="'+pts[(n+3+i*2)%14].y.toFixed(1)+'"/>').join('');
  const nodes=pts.map((p,n)=>'<circle class="node" cx="'+p.x.toFixed(1)+'" cy="'+p.y.toFixed(1)+'" r="'+(n%3===0?10:6)+'"/>').join('');
  const html='<main><div class="noise"></div><svg viewBox="0 0 720 1280" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="halo"><stop offset="0" stop-color="#0b96c7" stop-opacity=".28"/><stop offset="1" stop-color="#090f25" stop-opacity="0"/></radialGradient><linearGradient id="beam"><stop stop-color="#19d1fc"/><stop offset=".55" stop-color="#d495ff"/><stop offset="1" stop-color="#19d1fc"/></linearGradient><filter id="glow"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><ellipse cx="360" cy="600" rx="300" ry="350" fill="url(#halo)"/><g class="grid">'+Array.from({length:11},(_,k)=>'<path d="M0 '+(850+k*35)+' L720 '+(850+k*35)+'"/><path d="M'+(k*72)+' 850 L'+(360+(k-5)*150)+' 1280"/>').join('')+'</g><g class="core"><circle class="ring ring1" cx="360" cy="600" r="155"/><circle class="ring ring2" cx="360" cy="600" r="185"/><circle class="ring ring3" cx="360" cy="600" r="115"/><circle class="center" cx="360" cy="600" r="38"/><circle class="inner" cx="360" cy="600" r="12"/></g><g class="network">'+links+nodes+'</g><g class="comets"><circle class="comet" cx="360" cy="600" r="9"/><circle class="comet" cx="360" cy="600" r="6"/><circle class="comet" cx="360" cy="600" r="4"/></g></svg><div class="caption"><span>0'+(i+1)+' / 03</span><h1>'+caption+'</h1><div class="underline"></div></div></main>';
  const css='html,body{margin:0;width:720px;height:1280px;overflow:hidden;background:#070b18;color:#fff;font-family:Arial,sans-serif}*{box-sizing:border-box}main{position:relative;width:720px;height:1280px;overflow:hidden;background:radial-gradient(circle at 50% 45%,#152644 0,#070b18 58%,#030612 100%)}.noise{position:absolute;inset:0;opacity:.12;background:repeating-linear-gradient(0deg,transparent 0,transparent 3px,#8ccce7 4px,transparent 5px)}.top,.bottom{position:absolute;z-index:3;left:55px;font-size:16px;font-weight:700;letter-spacing:3px;color:#82cae9}.top{top:62px}.bottom{bottom:67px;color:#6788a7}svg{position:absolute;inset:0;width:720px;height:1280px}.grid path{fill:none;stroke:#4289b4;stroke-width:1;opacity:.18}.ring{fill:none;stroke:url(#beam);filter:url(#glow)}.ring1{stroke-width:3}.ring2{stroke-width:1;stroke-dasharray:9 19;opacity:.8}.ring3{stroke-width:5;stroke-dasharray:100 24;opacity:.8}.center{fill:#13334a;stroke:#72e5ff;stroke-width:5;filter:url(#glow)}.inner{fill:#f1c2ff;filter:url(#glow)}.link{stroke:url(#beam);stroke-width:2;stroke-dasharray:600;stroke-dashoffset:600;opacity:.7}.node{fill:#7de8ff;filter:url(#glow);opacity:0}.comet{fill:#e9c8ff;filter:url(#glow)}.caption{position:absolute;z-index:4;left:70px;right:55px;top:890px}.caption span{display:block;color:#8aeaff;font-size:22px;letter-spacing:4px;font-weight:800}.caption h1{font-size:55px;line-height:1.05;margin:24px 0 25px;text-transform:uppercase;letter-spacing:-2px;text-shadow:0 4px 18px #000}.underline{height:8px;width:240px;background:#7de8ff;box-shadow:0 0 20px #19d1fc}';
  const js="const t=gsap.timeline();t.from('.core',{scale:0.7,opacity:0,duration:0.5,transformOrigin:'50% 50%'}).to('.ring1',{rotation:75,duration:3.4,transformOrigin:'50% 50%'},0).to('.ring2',{rotation:-110,duration:3.4,transformOrigin:'50% 50%'},0).to('.ring3',{rotation:130,duration:3.4,transformOrigin:'50% 50%'},0).to('.link',{strokeDashoffset:0,duration:1.7,stagger:0.05},0.35).to('.node',{opacity:1,scale:1.4,transformOrigin:'50% 50%',duration:0.25,stagger:0.1},0.6).to('.node',{scale:0.75,duration:0.8,stagger:0.07},1.6).to('.comet',{x:(i+1)*95-190,y:(i+1)*110-240,duration:2.5,stagger:0.15,ease:'sine.inOut'},0.3).from('.caption',{y:90,opacity:0,duration:0.6},0.5).from('.underline',{scaleX:0,transformOrigin:'left',duration:0.5},0.9).to('.network',{rotation:(i%2?8:-8),duration:3,transformOrigin:'50% 50%'},0.7);";
  return {asset:{type:'html5',html,css,js:js.replaceAll('(i+1)',String(i+1)).replaceAll('i%2',String(i%2)).replace('const t=gsap.timeline();','const t=gsap.timeline();t.timeScale('+String(4/length)+');')},start:i*length,length,width:720,height:1280,position:'center'};
 })
}
module.exports=async(req,res)=>{
 if(req.method!=='POST')return res.status(405).json({error:'POST only'});
 const U=process.env.SUPABASE_URL,K=process.env.SUPABASE_ANON_KEY,SK=process.env.SHOTSTACK_MODE==='production'?process.env.SHOTSTACK_PRODUCTION_API_KEY:process.env.SHOTSTACK_API_KEY,PK=process.env.PIXABAY_API_KEY;
 const SR=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!U||!K||!SK||!SR)return res.status(500).json({error:'Video rendering is not configured yet'});
 const token=(req.headers.authorization||'').replace('Bearer ','');
 const ur=await fetch(U+'/auth/v1/user',{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!ur.ok)return res.status(401).json({error:'Please log in again'});
 const uid=(await ur.json()).id;
 const {path,words,counts,images,assets,style,character,motions,request_key,lines,durationSeconds,colorScheme,customColors}=req.body||{};
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(request_key||'')))return res.status(400).json({error:'Invalid render request key'});
 let body;
 if(style==='presenter'){
  if(!Array.isArray(lines)||lines.length<2||lines.length>11||!lines.every(x=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=75))return res.status(400).json({error:'Use 2–11 presentation cards, up to 75 characters each'});
  const duration=Math.max(15,Math.min(90,Math.round(Number(durationSeconds)||15)));
  if(duration/lines.length<2)return res.status(400).json({error:'Give each presentation card at least 2 seconds'});
  const site=process.env.SITE_URL||'https://reelhousegen.com';
  body={callback:site+'/api/render-callback',timeline:{background:'#070b18',tracks:[{clips:presenterClips(lines,duration)}]},output:{format:'mp4',size:{width:720,height:1280}}};
 }else if(style==='caption'){
  if(!Array.isArray(lines)||lines.length<2||lines.length>11||!lines.every(x=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=120))return res.status(400).json({error:'Invalid caption cards'});
  const duration=Math.max(15,Math.min(90,Math.round(Number(durationSeconds)||15)));
  const palette=captionPalette(colorScheme,customColors);if(!palette)return res.status(400).json({error:'Choose readable caption colors'});
  const site=process.env.SITE_URL||'https://reelhousegen.com';
  body={callback:site+'/api/render-callback',timeline:{background:palette.bg,tracks:[{clips:captionClips(lines,duration,palette)}]},output:{format:'mp4',size:{width:720,height:1280}}};
 }else{
let {visuals}=req.body||{};const useImg=Array.isArray(images),useMixed=Array.isArray(assets);if(useImg)visuals=images;
 if(useImg&&!images.every(q=>typeof q==='string'&&q.startsWith(uid+'/')))return res.status(400).json({error:'Invalid request'});

 if(useMixed&&(!assets.every(a=>a&&((a.type==='image'&&typeof a.path==='string'&&a.path.startsWith(uid+'/')&&!a.path.includes('..'))||(a.type==='stock'&&typeof a.query==='string'&&a.query.trim())))))return res.status(400).json({error:'Invalid scene visual'});
 if(typeof path!=='string'||!path.startsWith(uid+'/')||!Array.isArray(words)||words.length<5||words.length>400||!Array.isArray(counts)||(!useMixed&&!Array.isArray(visuals))||(!useMixed&&counts.length!==visuals.length)||(useMixed&&counts.length!==assets.length)||counts.length>10)return res.status(400).json({error:'Invalid request'});
 const sg=await fetch(U+'/storage/v1/object/sign/audio/'+path,{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({expiresIn:3600})});
 const sj=await sg.json();if(!sg.ok||!sj.signedURL)return res.status(400).json({error:'Voiceover file not found'});
 const audio=U+'/storage/v1'+sj.signedURL;
 const p=plan(words,counts.map(c=>Math.max(1,+c||1)));
 const signed=async q=>{const r=await fetch(U+'/storage/v1/object/sign/audio/'+q,{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({expiresIn:3600})});const j=await r.json();return r.ok&&j.signedURL?U+'/storage/v1'+j.signedURL:null};
 const used=new Set();let srcs=[];
 if(useMixed)srcs=await Promise.all(assets.map((a,i)=>a.type==='image'?signed(a.path):footage(a.query,Math.ceil(p.scenes[i].length),PK,used)));else if(useImg)srcs=await Promise.all(images.map(signed));else for(let i=0;i<p.scenes.length;i++)srcs.push(await footage(String(visuals[i]||''),Math.ceil(p.scenes[i].length),PK,used));
 if(srcs.some(x=>!x))return res.status(502).json({error:'Could not load visuals for every scene. Please try again.'});
 const site=process.env.SITE_URL||'https://reelhousegen.com';
 const sceneIsImage=i=>useImg||(useMixed&&assets[i].type==='image');
 const sceneClips=p.scenes.map((s,i)=>sceneIsImage(i)?{asset:{type:'image',src:srcs[i]},start:s.start,length:s.length,fit:'cover',effect:i%2?'zoomOut':'zoomIn'}:{asset:{type:'video',src:srcs[i],volume:0},start:s.start,length:s.length,fit:'cover'});
 // Scene images already contain the recurring stick figure. Do not composite a second actor over them.
 const figures=[];
 const tracks=[
  captionTrack(p.caps,p.total),
  ...(figures.length?[{clips:figures}]:[]),
  {clips:sceneClips},
  {clips:[{asset:{type:'audio',src:audio},start:0,length:p.total}]}
 ];
 body={callback:site+'/api/render-callback',timeline:{background:'#000000',tracks},output:{format:'mp4',size:{width:720,height:1280}}};

 }
 const reserve=await fetch(U+'/rest/v1/rpc/reserve_render',{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({p_request_key:request_key})});
 if(!reserve.ok)return res.status(500).json({error:'Could not reserve a video credit safely. Please try again.'});
 const reservationRows=await reserve.json(),ticket=Array.isArray(reservationRows)&&reservationRows[0];
 if(!ticket)return res.status(500).json({error:'Could not reserve a video credit safely. Please try again.'});
 if(ticket.outcome==='no_credits')return res.status(402).json({error:'No credits left. Failed renders are refunded automatically.'});
 if(ticket.outcome==='retry_limit_reached')return res.status(409).json({error:'This video already used its one automatic retry. Its credit was returned.'});
 const renderRowId=ticket.render_id;
 if(ticket.outcome==='already_started')return res.status(200).json({id:String(renderRowId),status:ticket.render_status||'queued'});
 const failReservation=async()=>fetch(U+'/rest/v1/renders?id=eq.'+encodeURIComponent(renderRowId),{method:'PATCH',headers:{apikey:SR,Authorization:'Bearer '+SR,'content-type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({status:'failed'})});
 let id=null;
 try{
  const r=await fetch(SH+'/render',{method:'POST',headers:{'x-api-key':SK,'content-type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json();
  if(r.ok&&d.response&&d.response.id)id=d.response.id;
  else{
   console.error('render submit failed: status '+r.status+' '+JSON.stringify(d).slice(0,300));
   if(r.status<500){
    const refunded=await failReservation();
    if(!refunded.ok){console.error('render refund update failed:',refunded.status);return res.status(502).json({error:'Render did not start, but the credit return could not be confirmed. Contact support.'})}
    return res.status(502).json({error:'Render could not start; your credit was returned.',credit_returned:true});
   }
   return res.status(202).json({id:String(renderRowId),status:'submitting',message:'The render service did not confirm the request. Your credit is temporarily held; contact support if it does not resolve.'});
  }
 }catch(e){
  console.error('render submit failed:',e.message);
  return res.status(202).json({id:String(renderRowId),status:'submitting',message:'The render service did not confirm the request. Your credit is temporarily held while we check.'});
 }
 const saved=await fetch(U+'/rest/v1/renders?id=eq.'+encodeURIComponent(renderRowId),{method:'PATCH',headers:{apikey:SR,Authorization:'Bearer '+SR,'content-type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({shotstack_id:id,status:'queued'})});
 if(!saved.ok){
  console.error('render record update failed:',saved.status);
  return res.status(502).json({error:'The render started, but its status could not be saved. Contact support with render reference '+id+'.'});
 }
 res.status(200).json({id:String(renderRowId)});
};
module.exports.plan=plan;
module.exports.captionTrack=captionTrack;
module.exports.captionClips=captionClips;
module.exports.captionPalette=captionPalette;
module.exports.presenterClips=presenterClips;

