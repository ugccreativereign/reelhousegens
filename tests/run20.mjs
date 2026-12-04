// Usage: node run20.mjs --n 20   (Node 18+). Env: SITE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, TEST_EMAIL, TEST_PASSWORD
import fs from 'node:fs';
const E=process.env,n=+(process.argv[process.argv.indexOf('--n')+1]||20),SITE=E.SITE_URL||'https://reelhousegen.com';
const U=E.SUPABASE_URL,K=E.SUPABASE_ANON_KEY;if(!U||!K||!E.TEST_EMAIL||!E.TEST_PASSWORD){console.error('Set SUPABASE_URL, SUPABASE_ANON_KEY, TEST_EMAIL, TEST_PASSWORD');process.exit(1)}
const NICHES=['Motivation','Fun facts','Scary stories','Finance tips','History','Fitness'],STYLES=['stick','cartoon','minimal','stock'];
const li=await(await fetch(U+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:K,'content-type':'application/json'},body:JSON.stringify({email:E.TEST_EMAIL,password:E.TEST_PASSWORD})})).json();
if(!li.access_token){console.error('Login failed');process.exit(1)}
const T=li.access_token,uid=li.user.id,H={'content-type':'application/json',Authorization:'Bearer '+T};
const post=async(p,b)=>{const r=await fetch(SITE+p,{method:'POST',headers:H,body:JSON.stringify(b)});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(p+' '+r.status+': '+(j.error||''));return j};
const out=[];
for(let i=0;i<n;i++){const niche=NICHES[i%6],style=STYLES[i%4],t0=Date.now();let stage='script';
 try{const d=await post('/api/script',{niche,topic:''});
  const segs=[{t:d.hook,vis:d.scenes[0].visual,kw:d.scenes[0].keywords||d.title}].concat(d.scenes.map(s=>({t:s.voiceover,vis:s.visual,kw:s.keywords||s.visual})));
  stage='voice';const v=await post('/api/voice',{text:segs.map(x=>x.t).join(' ')});
  let images=null;
  if(style!=='stock'){stage='image';images=[];for(const x of segs)images.push((await post('/api/image',{style,visual:x.vis,character:d.character||''})).path)}
  stage='upload';const path=uid+'/test-'+Date.now()+'.mp3';
  const up=await fetch(U+'/storage/v1/object/audio/'+path,{method:'POST',headers:{apikey:K,Authorization:'Bearer '+T,'content-type':'audio/mpeg'},body:Buffer.from(v.audio,'base64')});if(!up.ok)throw new Error('upload '+up.status);
  stage='render';const j=await post('/api/render',{path,words:v.words,images,counts:segs.map(x=>x.t.trim().split(/\s+/).length),visuals:segs.map(x=>x.kw||x.vis)});
  stage='poll';let st=null;for(let k=0;k<75;k++){await new Promise(z=>setTimeout(z,4000));st=await(await fetch(SITE+'/api/status?id='+j.id,{headers:H})).json();if(st.status==='done'||st.status==='failed')break}
  if(!st||st.status!=='done')throw new Error('render '+(st&&st.status));
  out.push({i:i+1,niche,style,ok:true,secs:Math.round((Date.now()-t0)/1000),url:st.url});
 }catch(e){out.push({i:i+1,niche,style,ok:false,stage,error:e.message,secs:Math.round((Date.now()-t0)/1000)})}
 console.log(out[out.length-1].ok?'PASS':'FAIL',i+1,style,niche,out[out.length-1].error||'');
}
const pass=out.filter(x=>x.ok).length;console.log('\n'+pass+'/'+out.length+' passed');
for(const s of STYLES){const a=out.filter(x=>x.style===s);console.log(s.padEnd(8),a.filter(x=>x.ok).length+'/'+a.length)}
fs.writeFileSync('results.json',JSON.stringify(out,null,2));console.log('Saved results.json');

