const SH='https://api.shotstack.io/stage';
const CSS="p{margin:0;font-family:'Open Sans',sans-serif;font-weight:800;font-size:64px;line-height:1.15;color:#ffffff;text-align:center;text-transform:uppercase;text-shadow:3px 3px 0 #000,-3px -3px 0 #000,3px -3px 0 #000,-3px 3px 0 #000,0 4px 10px #000}";
function plan(words,counts){const T=words.length,S=counts.reduce((a,b)=>a+b,0)||1;let acc=0;const idx=counts.map(c=>{const i=Math.min(T-1,Math.round(acc*T/S));acc+=c;return i});
 const b=idx.map((i,k)=>k===0?0:words[i].start);b.push(words[T-1].end+0.4);
 const scenes=b.slice(0,-1).map((s,k)=>({start:s,length:Math.max(1,b[k+1]-s)}));
 const caps=[];let g=0;while(g<T){let e=g;while(e<T-1&&e-g<2&&!/[.!?]["\u201d]?$/.test(words[e].w))e++;
  const st=words[g].start,en=e+1<T?words[e+1].start:words[T-1].end+0.3;
  caps.push({text:words.slice(g,e+1).map(w=>w.w).join(' ').toUpperCase(),start:st,length:Math.max(0.3,en-st)});g=e+1}
 return{scenes,caps,total:b[b.length-1]}}
async function footage(q,min,key,used){const w=String(q||'').split(/\s+/).filter(Boolean);
 for(const query of [w.slice(0,3).join(' '),w.slice(0,2).join(' '),w[0]||'','nature landscape']){if(!query)continue;try{
  const r=await fetch('https://pixabay.com/api/videos/?key='+key+'&q='+encodeURIComponent(query)+'&per_page=20&safesearch=true');const d=await r.json();
  const h=(d.hits||[]).find(x=>!used.has(x.id)&&x.duration>=min&&x.videos&&(x.videos.medium||x.videos.small||x.videos.large));
  if(h){const v=h.videos.medium||h.videos.small||h.videos.large;if(v.url){used.add(h.id);return v.url}}}catch(e){console.error('footage failed:',e.message)}}return null}
module.exports=async(req,res)=>{
 if(req.method!=='POST')return res.status(405).json({error:'POST only'});
 const U=process.env.SUPABASE_URL,K=process.env.SUPABASE_ANON_KEY,SK=process.env.SHOTSTACK_API_KEY,PK=process.env.PIXABAY_API_KEY;
 if(!U||!K||!SK||!PK)return res.status(500).json({error:'Video rendering is not configured yet'});
 const token=(req.headers.authorization||'').replace('Bearer ','');
 const ur=await fetch(U+'/auth/v1/user',{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!ur.ok)return res.status(401).json({error:'Please log in again'});
 const uid=(await ur.json()).id;
 const {path,words,counts,images}=req.body||{};let {visuals}=req.body||{};const useImg=Array.isArray(images);if(useImg)visuals=images;
 if(useImg&&!images.every(q=>typeof q==='string'&&q.startsWith(uid+'/')))return res.status(400).json({error:'Invalid request'});
 if(typeof path!=='string'||!path.startsWith(uid+'/')||!Array.isArray(words)||words.length<5||words.length>400||!Array.isArray(counts)||!Array.isArray(visuals)||counts.length!==visuals.length||counts.length>10)return res.status(400).json({error:'Invalid request'});
 const cr=await fetch(U+'/rest/v1/rpc/my_credits',{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json'},body:'{}'});
 const bal=await cr.json();
 if(typeof bal!=='number')return res.status(500).json({error:'Could not check credits'});
 if(bal<=0)return res.status(402).json({error:'No credits left. Buy more credits to make another video. Failed renders are never charged.'});
 const sg=await fetch(U+'/storage/v1/object/sign/audio/'+path,{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({expiresIn:3600})});
 const sj=await sg.json();if(!sg.ok||!sj.signedURL)return res.status(400).json({error:'Voiceover file not found'});
 const audio=U+'/storage/v1'+sj.signedURL;
 const p=plan(words,counts.map(c=>Math.max(1,+c||1)));
 const signed=async q=>{const r=await fetch(U+'/storage/v1/object/sign/audio/'+q,{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({expiresIn:3600})});const j=await r.json();return r.ok&&j.signedURL?U+'/storage/v1'+j.signedURL:null};
 const used=new Set();let srcs=[];
 if(useImg)srcs=await Promise.all(images.map(signed));else for(let i=0;i<p.scenes.length;i++)srcs.push(await footage(String(visuals[i]||''),Math.ceil(p.scenes[i].length),PK,used));
 if(srcs.some(x=>!x))return res.status(502).json({error:'Could not load visuals for every scene. Please try again.'});
 const body={timeline:{background:'#000000',tracks:[
  {clips:p.caps.map(c=>({asset:{type:'html',html:'<p>'+c.text.replace(/[<>&]/g,'')+'</p>',css:CSS,width:640,height:260},start:c.start,length:c.length,position:'bottom',offset:{y:0.18}}))},
  {clips:p.scenes.map((s,i)=>useImg?{asset:{type:'image',src:srcs[i]},start:s.start,length:s.length,fit:'cover',effect:i%2?'zoomOut':'zoomIn'}:{asset:{type:'video',src:srcs[i],volume:0},start:s.start,length:s.length,fit:'cover'})},
  {clips:[{asset:{type:'audio',src:audio},start:0,length:p.total}]}]},
  output:{format:'mp4',size:{width:720,height:1280}}};
 let id=null,why='';
 for(let i=0;i<2&&!id;i++){try{const r=await fetch(SH+'/render',{method:'POST',headers:{'x-api-key':SK,'content-type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json();if(r.ok&&d.response&&d.response.id)id=d.response.id;else{why='status '+r.status+' '+JSON.stringify(d).slice(0,300);console.error('render submit failed:',why);if(r.status>=400&&r.status<500)break}}catch(e){why=e.message;console.error('render submit failed:',why)}}
 if(!id)return res.status(502).json({error:'Could not start the render. Please try again.'});
 await fetch(U+'/rest/v1/renders',{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({shotstack_id:id,status:'queued'})});
 res.status(200).json({id});
};
module.exports.plan=plan;

