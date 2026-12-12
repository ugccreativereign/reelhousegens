const NICHES=['Motivation','Fun facts','Scary stories','Finance tips','History','Fitness'];
function stripRepeatedHook(hook,voiceover){
 const words=s=>[...String(s||'').matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)];
 const h=words(hook),v=words(voiceover);
 if(!h.length||v.length<h.length||!h.every((x,i)=>x[0].toLowerCase()===v[i][0].toLowerCase()))return String(voiceover||'').trim();
 return String(voiceover||'').slice(v[h.length-1].index+v[h.length-1][0].length).replace(/^[\s.!?,;:—–-]+/,'').trim();
}
function parse(t){try{const a=t.indexOf('{'),b=t.lastIndexOf('}');if(a<0||b<=a)return null;
 const j=JSON.parse(t.slice(a,b+1));
 if(j&&j.hook&&Array.isArray(j.scenes)&&j.scenes.length>=3&&j.scenes.length<=10&&j.scenes.every(s=>s&&s.voiceover&&s.visual)){
  if(typeof j.hookVisual!=='string'||!j.hookVisual.trim()||j.hookVisual.trim().toLowerCase()===j.scenes[0].visual.trim().toLowerCase())return null;
  j.scenes[0].voiceover=stripRepeatedHook(j.hook,j.scenes[0].voiceover);
  if(!j.scenes[0].voiceover)j.scenes.shift();
  j.caption=j.caption||'';j.hashtags=Array.isArray(j.hashtags)?j.hashtags:[];return j
 }}catch(e){}return null}
module.exports=async(req,res)=>{
 if(req.method!=='POST')return res.status(405).json({error:'POST only'});
 const U=process.env.SUPABASE_URL,K=process.env.SUPABASE_ANON_KEY,A=process.env.ANTHROPIC_API_KEY;
 if(!U||!K||!A)return res.status(500).json({error:'Server is not configured yet'});
 const token=(req.headers.authorization||'').replace('Bearer ','');
 const ur=await fetch(U+'/auth/v1/user',{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!ur.ok)return res.status(401).json({error:'Please log in again'});
 const {niche,topic,durationSeconds,storyDirection,style}=req.body||{};
 const n=String(niche||'').trim().slice(0,80);
 if(!n)return res.status(400).json({error:'Choose or enter a niche'});
 const duration=Math.max(15,Math.min(90,Math.round(Number(durationSeconds)||30)));
 const direction=String(storyDirection||'').trim().slice(0,240);
 const visualStyle=['stick','anime','caption','presenter','stock'].includes(style)?style:'cartoon';
 const styleGuide={stick:'one clearly drawn stick figure with simple line limbs and a consistent accent item',anime:'one original, fully drawn anime or manga character with expressive features, coherent anatomy, cinematic inked backgrounds, cel shading, and a consistent outfit; never a stick figure',caption:'no recurring character; write short punchy on-screen text and abstract graphic ideas',presenter:'no recurring character; write short punchy on-screen presentation cards that fit animated science graphics',stock:'a recurring human subject described in realistic stock footage terms'}[visualStyle];
 const t=String(topic||'').slice(0,120);
 const minWords=Math.round(duration*2.25),maxWords=Math.round(duration*2.8);
 const since=new Date(Date.now()-864e5).toISOString();
 const cr=await fetch(U+'/rest/v1/scripts?select=id&created_at=gte.'+since,{headers:{apikey:K,Authorization:'Bearer '+token,Prefer:'count=exact',Range:'0-0'}});
 const scriptCount=parseInt((cr.headers.get('content-range')||'0/0').split('/')[1])||0;
 if(scriptCount>=(+process.env.SCRIPT_LIMIT||5))return res.status(429).json({error:'Daily free limit reached (5 scripts). Come back tomorrow or upgrade.'});
 const prompt=`Write a faceless short-form video script (TikTok, Reels, Shorts), about ${duration} seconds long, in the niche "${n}"${t?` about: ${t}`:''}${direction?` Storytelling direction from the creator: ${direction}`:''}.
Return ONLY JSON: {"title":"","hook":"","hookVisual":"","character":"","scenes":[{"voiceover":"","visual":"","keywords":""}],"caption":"","hashtags":[""]}
Visual style: ${visualStyle}. ${visualStyle==='caption'||visualStyle==='presenter'?'The hook and each scene.voiceover are on-screen text cards, not spoken lines. Keep each card under '+(visualStyle==='presenter'?'75 characters':'10 words')+'; write sharp, readable phrases with one idea per card. Use abstract graphic ideas, not characters. '+(visualStyle==='presenter'?'Use 3-6 scenes and allow at least two seconds for each card.':''):'Describe the main character as '+styleGuide+'.'} The hookVisual must be a concrete opening shot different from Scene 1. Scene 1 must move the story to a new visual moment; do not repeat or paraphrase the hook shot.
Rules: target ${visualStyle==='caption'||visualStyle==='presenter'?Math.max(12,Math.round(duration*1.2))+'-'+Math.round(duration*1.8)+' on-screen words total':minWords+'-'+maxWords+' spoken words total'}; hook under 12 words; ${visualStyle==='presenter'?Math.min(6,Math.floor(duration/2)-1):10} scenes maximum, with at least 3 scenes, choosing the scene count that best fits the story; the hook appears once before the scenes; Scene 1 must continue after the hook and must not repeat it; no scene may repeat earlier text or narration; each "visual" is a concise, concrete scene description that works as either an illustration or stock clip, except presenter mode where abstract science graphics are appropriate; each "keywords" is 2-3 plain concrete English words to search stock video (e.g. "mountain road sunrise"), never abstract words; "character" is one short sentence describing the single recurring main character, or an empty string for text-only styles; no guaranteed income, medical or health claims; no real people's names.`;
 let out=null,why='';
 for(let i=0;i<2&&!out;i++){
  try{const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':A,'anthropic-version':'2023-06-01'},
   body:JSON.stringify({model:process.env.MODEL||'claude-sonnet-5-5',max_tokens:2500,messages:[{role:'user',content:prompt}]})});
   const d=await r.json();
   const text=(d.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('\n');
   out=parse(text);
   if(out&&visualStyle==='presenter'){
    const cards=[out.hook,...out.scenes.map(x=>x.voiceover)];
    if(cards.length>Math.floor(duration/2)||cards.some(x=>typeof x!=='string'||x.trim().length>75))out=null;
   }
   if(!out){why='status '+r.status+(d.error?' '+(d.error.type||'')+': '+(d.error.message||''):'')+' stop='+d.stop_reason+' textlen='+text.length;console.error('script gen failed:',why);
    if(r.status===401||r.status===404||r.status===400)break}
  }catch(e){why='network '+e.message;console.error('script gen failed:',why)}
 }
 if(!out)return res.status(502).json({error:'Generation failed. Please try again in a moment.'});
 await fetch(U+'/rest/v1/scripts',{method:'POST',headers:{apikey:K,Authorization:'Bearer '+token,'content-type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({niche:n,topic:t,content:out})});
 res.status(200).json(out);
};
