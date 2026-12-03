const SH='https://api.shotstack.io/stage';
function plan(words,counts){const T=words.length,S=counts.reduce((a,b)=>a+b,0)||1;let acc=0;const idx=counts.map(c=>{const i=Math.min(T-1,Math.round(acc*T/S));acc+=c;return i});
 const b=idx.map((i,k)=>k===0?0:words[i].start);b.push(words[T-1].end+0.4);
 const scenes=b.slice(0,-1).map((s,k)=>({start:s,length:Math.max(1,b[k+1]-s)}));
 const caps=[];for(let g=0;g<T;g+=3){const st=words[g].start,en=g+3<T?words[g+3].start:words[T-1].end+0.3;
  caps.push({text:words.slice(g,g+3).map(w=>w.w).join(' ').toUpperCase(),start:st,length:Math.max(0.3,en-st)})}
 return{scenes,caps,total:b[b.length-1]}}
async function footage(q,min,key){for(const query of [q,'nature landscape','city skyline']){try{
 const r=await fetch('https://pixabay.com/api/videos/?key='+key+'&q='+encodeURIComponent(query.slice(0,90))+'&per_page=12&safesearch=true');const d=await r.json();
 const h=(d.hits||[]).find(x=>x.duration>=min&&x.videos&&(x.videos.medium||x.videos.small||x.videos.large));
 if(h){const v=h.videos.medium||h.videos.small||h.videos.large;if(v.url)return v.url}}catch(e){console.error('footage failed:',e.message)}}return null}
module.exports=async(req,res)=>{
 if(req.method!=='POST')return res.status(405).json({error:'POST only'});
 const U=process.env.SUPABASE_URL,K=process.env.SUPABASE_ANON_KEY,SK=process.env.SHOTSTACK_API_KEY,PK=process.env.PIXABAY_API_KEY;
 if(!U||!K||!SK||!PK)return res.status(500).json({error:'Video rendering is not configured yet'});
 const token=(req.headers.authorization||'').replace('Bearer ','');
 const ur=await fetch(U+'/auth/v1/user',{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!ur.ok)return res.status(401).json({error:'Please log in again'});
 const uid=(await ur.json()).id;
 const {path,words,counts,visuals}=req.body||{};
 if(typeof path!=='string'||!path.startsWith(uid+'/')||!Array.isArray(words)||words.length<5||words.length>400||!Array.isArray(counts)||!Array.isArray(visuals)||counts.length!==visuals.length||counts.length>10)return res.status(400).json({error:'Invalid request'});
 const since=new Date(Date.now()-864e5).toISOString();
 const cr=await fetch(U+'/rest/v1/renders?select=id&status=neq.failed&created_at=gte.'+since,{headers:{apikey:K,Authorization:'Bearer '+token,Prefer:'count=exact',Range:'0-0'}});
 const n=parseInt((cr.headers.get('content-range')||'0/0').split('/')[1])||0;
 if(n>=3)return res.status(429).json({error:'Daily free video limit reached (3). Failed renders do not count.'});
 const sg=await fetch(U+'/storage/v1/object/sign/audio/'+path,{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({expiresIn:3600})});
 const sj=await sg.json();if(!sg.ok||!sj.signedURL)return res.status(400).json({error:'Voiceover file not found'});
 const audio=U+'/storage/v1'+sj.signedURL;
 const p=plan(words,counts.map(c=>Math.max(1,+c||1)));
 const srcs=await Promise.all(p.scenes.map((s,i)=>footage(String(visuals[i]||'').split(/\s+/).slice(0,6).join(' '),Math.ceil(s.length),PK)));
 if(srcs.some(x=>!x))return res.status(502).json({error:'Could not find footage for every scene. Please try again.'});
 const body={timeline:{background:'#000000',tracks:[
  {clips:p.caps.map(c=>({asset:{type:'title',text:c.text,style:'blockbuster',size:'small'},start:c.start,length:c.length,position:'center'}))},
  {clips:p.scenes.map((s,i)=>({asset:{type:'video',src:srcs[i],volume:0},start:s.start,length:s.length,fit:'cover'}))},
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
