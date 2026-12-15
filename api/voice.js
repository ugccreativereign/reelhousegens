function words(al){const c=al.characters,s=al.character_start_times_seconds,e=al.character_end_times_seconds,out=[];let w='',ws=0,we=0;
 for(let i=0;i<c.length;i++){if(/\s/.test(c[i])){if(w){out.push({w,start:ws,end:we});w=''}}else{if(!w)ws=s[i];w+=c[i];we=e[i]}}
 if(w)out.push({w,start:ws,end:we});return out}
module.exports=async(req,res)=>{
 if(req.method!=='POST')return res.status(405).json({error:'POST only'});
 const U=process.env.SUPABASE_URL,K=process.env.SUPABASE_ANON_KEY,E=process.env.ELEVENLABS_API_KEY;
 if(!U||!K||!E)return res.status(500).json({error:'Voice is not configured yet'});
 const token=(req.headers.authorization||'').replace('Bearer ','');
 const ur=await fetch(U+'/auth/v1/user',{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!ur.ok)return res.status(401).json({error:'Please log in again'});
 const text=String((req.body||{}).text||'').replace(/\s+/g,' ').trim();
 if(text.length<20)return res.status(400).json({error:'Script is too short'});
 if(text.length>2200)return res.status(400).json({error:'Script is too long for one voiceover (2,200 characters). Shorten it before recording.'});
 const voice=String((req.body||{}).voice_id||process.env.ELEVENLABS_VOICE_ID||'21m00Tcm4TlvDq8ikWAM').trim();
 if(!/^[A-Za-z0-9_-]{5,64}$/.test(voice))return res.status(400).json({error:'Choose a valid voice'});
 const since=new Date(Date.now()-864e5).toISOString();
 const cr=await fetch(U+'/rest/v1/voice_log?select=id&created_at=gte.'+since,{headers:{apikey:K,Authorization:'Bearer '+token,Prefer:'count=exact',Range:'0-0'}});
 const n=parseInt((cr.headers.get('content-range')||'0/0').split('/')[1])||0;
 if(n>=(+process.env.VOICE_LIMIT||6))return res.status(429).json({error:'Daily free voiceover limit reached (6).'});
 let out=null,why='';
 for(let i=0;i<2&&!out;i++){
  try{const r=await fetch('https://api.elevenlabs.io/v1/text-to-speech/'+voice+'/with-timestamps?output_format=mp3_44100_64',{method:'POST',headers:{'xi-api-key':E,'content-type':'application/json'},body:JSON.stringify({text,model_id:'eleven_multilingual_v2'})});
   if(r.ok){const d=await r.json();if(d.audio_base64&&d.alignment)out={audio:d.audio_base64,words:words(d.alignment)}}
   else{why='status '+r.status+' '+(await r.text()).slice(0,200);console.error('voice failed:',why);if([400,401,402,403,404,422].includes(r.status))break}
  }catch(e){why='network '+e.message;console.error('voice failed:',why)}
 }
 if(!out)return res.status(502).json({error:'Voiceover failed. Please try again in a moment.'});
 await fetch(U+'/rest/v1/voice_log',{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({chars:text.length})});
 res.status(200).json(out);
};

