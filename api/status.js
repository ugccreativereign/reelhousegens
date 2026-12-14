const alertZ=m=>process.env.ZAPIER_WEBHOOK_URL?fetch(process.env.ZAPIER_WEBHOOK_URL,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({text:m,at:new Date().toISOString()})}).catch(()=>{}):null;
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store, no-cache, must-revalidate, proxy-revalidate');
 res.setHeader('Pragma','no-cache');
 res.setHeader('Expires','0');
 const U=process.env.SUPABASE_URL,K=process.env.SUPABASE_ANON_KEY,SK=process.env.SHOTSTACK_MODE==='production'?process.env.SHOTSTACK_PRODUCTION_API_KEY:process.env.SHOTSTACK_API_KEY,SH=process.env.SHOTSTACK_MODE==='production'?'https://api.shotstack.io/edit/v1':'https://api.shotstack.io/stage';
 const SR=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!U||!K||!SK||!SR)return res.status(500).json({error:'Not configured'});
 const token=(req.headers.authorization||'').replace('Bearer ','');
 const ur=await fetch(U+'/auth/v1/user',{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!ur.ok)return res.status(401).json({error:'Please log in again'});
 const id=String(req.query.id||'');
 if(!/^([0-9]{1,20}|[a-zA-Z0-9-]{8,64})$/.test(id))return res.status(400).json({error:'Invalid id'});
 const byRow=/^[0-9]{1,20}$/.test(id);
 const own=await fetch(U+'/rest/v1/renders?select=id,shotstack_id,status&'+(byRow?'id=eq.':'shotstack_id=eq.')+encodeURIComponent(id),{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!own.ok)return res.status(502).json({error:'Could not check render status'});
 const rows=await own.json();if(!Array.isArray(rows)||!rows.length)return res.status(404).json({error:'Render not found'});
 const row=rows[0];
 if(row.status==='failed')return res.status(200).json({status:'failed',url:null,credit_refunded:true,render_id:String(row.id)});
 if(!row.shotstack_id)return res.status(202).json({status:row.status||'submitting',url:null});
 try{
  let r=await fetch(SH+'/render/'+encodeURIComponent(row.shotstack_id),{headers:{'x-api-key':SK}});
  if(r.status===404&&process.env.SHOTSTACK_MODE==='production'&&process.env.SHOTSTACK_API_KEY)r=await fetch('https://api.shotstack.io/stage/render/'+encodeURIComponent(row.shotstack_id),{headers:{'x-api-key':process.env.SHOTSTACK_API_KEY}});
  const d=await r.json();const x=d.response||{};
  if(!r.ok)return res.status(502).json({error:'Could not check render status'});
  if(x.status==='done'||x.status==='failed'){
   const saved=await fetch(U+'/rest/v1/renders?id=eq.'+encodeURIComponent(row.id),{method:'PATCH',headers:{apikey:SR,Authorization:'Bearer '+SR,'content-type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({status:x.status})});
   if(!saved.ok){console.error('render status save failed:',saved.status);return res.status(502).json({error:'Could not save the final render status'})}
   if(x.status==='failed'&&row.status!=='failed'){alertZ('Render failed: '+row.shotstack_id);console.error('render failed:',JSON.stringify(x.error||'').slice(0,300))}
  }
  res.status(200).json({status:x.status||row.status||'queued',url:x.url||null,credit_refunded:x.status==='failed',render_id:String(row.id)});
 }catch(e){console.error('status failed:',e.message);res.status(502).json({error:'Could not check render status'})}
};
