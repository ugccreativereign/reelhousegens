const NICHES=['Motivation','Fun facts','Scary stories','Finance tips','History','Fitness'];
function parse(t){try{const fence=String.fromCharCode(96).repeat(3);const j=JSON.parse(t.split(fence+'json').join('').split(fence).join('').trim());
 if(j&&j.hook&&Array.isArray(j.scenes)&&j.scenes.length>=4&&j.scenes.length<=8&&j.scenes.every(s=>s.voiceover&&s.visual)&&j.caption)return j}catch(e){}return null}
module.exports=async(req,res)=>{
 if(req.method!=='POST')return res.status(405).json({error:'POST only'});
 const U=process.env.SUPABASE_URL,K=process.env.SUPABASE_ANON_KEY,A=process.env.ANTHROPIC_API_KEY;
 if(!U||!K||!A)return res.status(500).json({error:'Server is not configured yet'});
 const token=(req.headers.authorization||'').replace('Bearer ','');
 const ur=await fetch(U+'/auth/v1/user',{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!ur.ok)return res.status(401).json({error:'Please log in again'});
 const {niche,topic}=req.body||{};
 if(!NICHES.includes(niche))return res.status(400).json({error:'Pick a niche'});
 const t=String(topic||'').slice(0,120);
 const since=new Date(Date.now()-864e5).toISOString();
 const cr=await fetch(U+'/rest/v1/scripts?select=id&created_at=gte.'+since,{headers:{apikey:K,Authorization:'Bearer '+token,Prefer:'count=exact',Range:'0-0'}});
 if(!cr.ok)return res.status(503).json({error:'Could not check your daily usage. Please retry shortly.'});
 const n=parseInt((cr.headers.get('content-range')||'0/0').split('/')[1])||0;
 if(n>=5)return res.status(429).json({error:'Daily free limit reached (5 scripts). Come back tomorrow or upgrade.'});
 const prompt='Write a 30-second faceless short-form video script (TikTok, Reels, Shorts) in the niche "'+niche+'"'+(t?' about: '+t:'')+'.\nReturn ONLY JSON: {"title":"","hook":"","scenes":[{"voiceover":"","visual":""}],"caption":"","hashtags":[""]}\nRules: hook under 12 words; 5-7 scenes; 70-90 spoken words total; each "visual" is a short stock-footage or AI-image idea; no guaranteed income, medical or health claims; no real people names.';
 let out=null;
 for(let i=0;i<2&&!out;i++){
  try{const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':A,'anthropic-version':'2023-06-01'},
   body:JSON.stringify({model:process.env.MODEL||'claude-sonnet-5',max_tokens:1200,messages:[{role:'user',content:prompt}]})});
   const d=await r.json();out=parse((d.content&&d.content[0]&&d.content[0].text)||'')}catch(e){}
 }
 if(!out)return res.status(502).json({error:'Generation failed. Please try again.'});
 const saved=await fetch(U+'/rest/v1/scripts',{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({niche,topic:t,content:out})});
 if(!saved.ok)return res.status(500).json({error:'Script was generated but could not be saved. Please retry.'});
 res.status(200).json(out);
};
