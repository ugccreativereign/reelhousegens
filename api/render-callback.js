module.exports=async(req,res)=>{
 if(req.method!=='POST')return res.status(405).end();
 const U=process.env.SUPABASE_URL,SR=process.env.SUPABASE_SERVICE_ROLE_KEY,SK=process.env.SHOTSTACK_MODE==='production'?process.env.SHOTSTACK_PRODUCTION_API_KEY:process.env.SHOTSTACK_API_KEY,SH=process.env.SHOTSTACK_MODE==='production'?'https://api.shotstack.io/edit/v1':'https://api.shotstack.io/stage';
 if(!U||!SR||!SK)return res.status(500).end();
 const id=String((req.body||{}).id||'');
 if(!/^[a-zA-Z0-9-]{8,64}$/.test(id))return res.status(400).end();
 try{
  // Shotstack callbacks are not signed; verify the terminal state with Shotstack before
  // changing a user's credit balance.
  let check=await fetch(SH+'/render/'+encodeURIComponent(id),{headers:{'x-api-key':SK}});
  if(check.status===404&&process.env.SHOTSTACK_MODE==='production'&&process.env.SHOTSTACK_API_KEY)check=await fetch('https://api.shotstack.io/stage/render/'+encodeURIComponent(id),{headers:{'x-api-key':process.env.SHOTSTACK_API_KEY}});
  const data=await check.json(),state=data.response||{};
  if(!check.ok||state.id!==id||!['done','failed'].includes(state.status))return res.status(202).json({received:true,verified:false});
  const save=await fetch(U+'/rest/v1/renders?shotstack_id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{apikey:SR,Authorization:'Bearer '+SR,'content-type':'application/json',Prefer:'return=representation'},body:JSON.stringify({status:state.status})});
  if(!save.ok){console.error('render callback save failed:',save.status);return res.status(500).end()}
  const rows=await save.json();
  if(state.status==='failed'&&Array.isArray(rows)&&rows.length){
   console.error('render failed:',JSON.stringify(state.error||'').slice(0,300));
   if(process.env.ZAPIER_WEBHOOK_URL)fetch(process.env.ZAPIER_WEBHOOK_URL,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:'Render failed: '+id,at:new Date().toISOString()})}).catch(()=>{});
  }
  return res.status(200).json({received:true,verified:true});
 }catch(e){console.error('render callback failed:',e.message);return res.status(500).end()}
};
