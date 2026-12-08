module.exports=async(req,res)=>{
 if(req.method!=='GET')return res.status(405).json({error:'GET only'});
 const U=process.env.SUPABASE_URL,K=process.env.SUPABASE_ANON_KEY,E=process.env.ELEVENLABS_API_KEY;
 const missing=[];
 if(!U)missing.push('SUPABASE_URL');
 if(!K)missing.push('SUPABASE_ANON_KEY');
 if(!E)missing.push('ELEVENLABS_API_KEY');
 if(missing.length){console.error('voice config missing:',missing.join(', '));return res.status(500).json({error:'Voice choices are not configured yet'})}
 const token=(req.headers.authorization||'').replace('Bearer ','');
 const user=await fetch(U+'/auth/v1/user',{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!user.ok)return res.status(401).json({error:'Please log in again'});
 try{
  const r=await fetch('https://api.elevenlabs.io/v1/voices',{headers:{'xi-api-key':E}});
  const d=await r.json();
  if(!r.ok){console.error('voice list failed:',r.status);return res.status(502).json({error:'Could not load voices. Check that the ElevenLabs key can read voices.'})}
  const voices=(d.voices||[]).map(v=>({voice_id:v.voice_id,name:v.name,category:v.category,labels:v.labels||{},preview_url:typeof v.preview_url==='string'&&v.preview_url.startsWith('https://')?v.preview_url:null})).filter(v=>v.voice_id);
  res.status(200).json({voices});
 }catch(e){console.error('voice list failed:',e.message);res.status(502).json({error:'Could not load voices'})}
};
