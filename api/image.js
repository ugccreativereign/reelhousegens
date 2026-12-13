const STYLES={
 stick:'Hand-drawn stick-figure story illustration. One clear stick-figure character with simple line limbs, expressive pose, and one consistent accent item. Clean ink outlines, warm paper texture, detailed setting, no duplicate characters, no floating body parts',
 anime:'Original cinematic anime and manga illustration, clearly drawn expressive character, coherent anatomy, dynamic panel framing, clean inked contours, rich cel-shaded color, atmospheric detailed background and dramatic lighting. Maintain one consistent character design and outfit across scenes. No stick figures, no photorealism, no 3D render, no copied franchise characters or named artist styles'
};
module.exports=async(req,res)=>{
 if(req.method!=='POST')return res.status(405).json({error:'POST only'});
 const U=process.env.SUPABASE_URL,K=process.env.SUPABASE_ANON_KEY,O=process.env.OPENAI_API_KEY;
 if(!U||!K||!O)return res.status(500).json({error:'Artwork is not configured yet'});
 const token=(req.headers.authorization||'').replace('Bearer ','');
 const ur=await fetch(U+'/auth/v1/user',{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!ur.ok)return res.status(401).json({error:'Please log in again'});
 const uid=(await ur.json()).id;
 const {style,visual,character}=req.body||{};
 if(!STYLES[style])return res.status(400).json({error:'Pick a style'});
 const since=new Date(Date.now()-864e5).toISOString();
 const cr=await fetch(U+'/rest/v1/image_log?select=id&created_at=gte.'+since,{headers:{apikey:K,Authorization:'Bearer '+token,Prefer:'count=exact',Range:'0-0'}});
 const n=parseInt((cr.headers.get('content-range')||'0/0').split('/')[1])||0;
 if(n>=(+process.env.IMAGE_LIMIT||24))return res.status(429).json({error:'Daily free artwork limit reached (24 images).'});
 const prompt=STYLES[style]+'. '+(character?'Recurring character: '+String(character).slice(0,160)+'. ':'')+'Scene: '+String(visual||'').slice(0,240)+'. Vertical 9:16 composition. No text, no captions, no logos, no watermark, no real people.';
 const model=process.env.IMAGE_MODEL||'gpt-image-2.6-flare',dalle=model.startsWith('dall-e');
 const body=dalle?{model,prompt,size:'1024x1792',response_format:'b64_json',n:1}:{model,prompt,size:'1024x1536',quality:'low',n:1,output_format:'jpeg'};
 let b64=null;
 for(let i=0;i<2&&!b64;i++){try{const r=await fetch('https://api.openai.com/v1/images/generations',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+O},body:JSON.stringify(body)});
  const d=await r.json();if(r.ok&&d.data&&d.data[0]&&d.data[0].b64_json)b64=d.data[0].b64_json;
  else{console.error('image failed: status',r.status,(d.error&&d.error.message||'').slice(0,200));if([400,401,403,404].includes(r.status))break}}catch(e){console.error('image failed:',e.message)}}
 if(!b64)return res.status(502).json({error:'Could not draw this scene. Please try again.'});
 const ext=dalle?'png':'jpg',path=uid+'/img-'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+ext;
 const up=await fetch(U+'/storage/v1/object/audio/'+path,{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':dalle?'image/png':'image/jpeg'},body:Buffer.from(b64,'base64')});
 if(!up.ok){console.error('image upload failed:',up.status);return res.status(502).json({error:'Could not save the artwork. Please try again.'})}
 await fetch(U+'/rest/v1/image_log',{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({style})});
 res.status(200).json({path});
};

