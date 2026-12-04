const alertZ=m=>process.env.ZAPIER_WEBHOOK_URL?fetch(process.env.ZAPIER_WEBHOOK_URL,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({text:m,at:new Date().toISOString()})}).catch(()=>{}):null;
module.exports=async(req,res)=>{
 const U=process.env.SUPABASE_URL,K=process.env.SUPABASE_ANON_KEY,SK=process.env.SHOTSTACK_API_KEY;
 if(!U||!K||!SK)return res.status(500).json({error:'Not configured'});
 const token=(req.headers.authorization||'').replace('Bearer ','');
 const ur=await fetch(U+'/auth/v1/user',{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!ur.ok)return res.status(401).json({error:'Please log in again'});
 const id=String(req.query.id||'');if(!/^[a-zA-Z0-9-]{8,64}$/.test(id))return res.status(400).json({error:'Invalid id'});
 const own=await fetch(U+'/rest/v1/renders?select=id&shotstack_id=eq.'+id,{headers:{apikey:K,Authorization:'Bearer '+token}});
 const rows=await own.json();if(!Array.isArray(rows)||!rows.length)return res.status(404).json({error:'Render not found'});
 try{const r=await fetch('https://api.shotstack.io/stage/render/'+id,{headers:{'x-api-key':SK}});const d=await r.json();const x=d.response||{};
  if(x.status==='done'||x.status==='failed'){await fetch(U+'/rest/v1/renders?shotstack_id=eq.'+id,{method:'PATCH',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({status:x.status})});
   if(x.status==='failed')alertZ('Render failed: '+id);if(x.status==='failed')console.error('render failed:',JSON.stringify(x.error||'').slice(0,300))}
  res.status(200).json({status:x.status||'queued',url:x.url||null})}catch(e){console.error('status failed:',e.message);res.status(502).json({error:'Could not check render status'})}
};

