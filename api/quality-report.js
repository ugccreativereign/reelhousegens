module.exports=async(req,res)=>{
 if(req.method!=='POST')return res.status(405).json({error:'POST only'});
 const U=process.env.SUPABASE_URL,K=process.env.SUPABASE_ANON_KEY;
 if(!U||!K)return res.status(500).json({error:'Not configured'});
 const token=(req.headers.authorization||'').replace('Bearer ','');
 const auth=await fetch(U+'/auth/v1/user',{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!auth.ok)return res.status(401).json({error:'Please log in again'});
 const user=await auth.json(),renderId=String((req.body||{}).render_id||''),reason=String((req.body||{}).reason||'').trim();
 if(!/^\\d{1,20}$/.test(renderId)||reason.length<20||reason.length>500)return res.status(400).json({error:'Add a short, specific description (20–500 characters).'});
 const own=await fetch(U+'/rest/v1/renders?select=id&id=eq.'+encodeURIComponent(renderId)+'&user_id=eq.'+encodeURIComponent(user.id)+'&status=eq.done',{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!own.ok)return res.status(502).json({error:'Could not verify the video'});
 const rows=await own.json();if(!Array.isArray(rows)||!rows.length)return res.status(404).json({error:'Completed video not found'});
 const saved=await fetch(U+'/rest/v1/quality_make_good_requests',{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json',Prefer:'return=representation'},body:JSON.stringify({user_id:user.id,render_id:Number(renderId),reason,status:'pending'})});
 if(saved.status===409)return res.status(409).json({error:'A review request already exists for this video.'});
 if(!saved.ok)return res.status(502).json({error:'Could not submit the review request'});
 const result=await saved.json();return res.status(201).json({status:'pending',request_id:result[0]&&result[0].id});
};
