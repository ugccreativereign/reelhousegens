const PACKS={'5':{env:'STRIPE_PRICE_5',credits:5},'10':{env:'STRIPE_PRICE_10',credits:10},'30':{env:'STRIPE_PRICE_30',credits:30}};
module.exports=async(req,res)=>{
 if(req.method==='GET'){
  const configured=!!process.env.STRIPE_SECRET_KEY;
  return res.status(200).json({packs:configured?Object.keys(PACKS).filter(p=>!!process.env[PACKS[p].env]):[]});
 }
 if(req.method!=='POST')return res.status(405).json({error:'POST only'});
 const U=process.env.SUPABASE_URL,K=process.env.SUPABASE_ANON_KEY,SK=process.env.STRIPE_SECRET_KEY;
 if(!U||!K||!SK)return res.status(500).json({error:'Payments are not configured yet'});
 const packId=String((req.body||{}).pack||''),pack=PACKS[packId];
 if(!pack)return res.status(400).json({error:'Choose a credit pack'});
 const price=process.env[pack.env];
 if(!price)return res.status(503).json({error:'This credit pack is not available yet'});
 const token=(req.headers.authorization||'').replace('Bearer ','');
 const ur=await fetch(U+'/auth/v1/user',{headers:{apikey:K,Authorization:'Bearer '+token}});
 if(!ur.ok)return res.status(401).json({error:'Please log in again'});
 const user=await ur.json(),uid=user.id;
 const site=process.env.SITE_URL||'https://reelhousegen.com';
 const p=new URLSearchParams({mode:'payment','line_items[0][price]':price,'line_items[0][quantity]':'1','metadata[credits]':String(pack.credits),client_reference_id:uid,success_url:site+'/app.html?paid=1',cancel_url:site+'/app.html'});
 if(user.email)p.set('customer_email',user.email);
 if(packId==='10'&&process.env.STRIPE_PROMO_10_ENABLED==='true')p.set('allow_promotion_codes','true');
 const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:'Bearer '+SK,'content-type':'application/x-www-form-urlencoded'},body:p});
 const d=await r.json();
 if(!r.ok||!d.url){console.error('checkout failed:',r.status,d.error&&d.error.message);return res.status(502).json({error:'Could not start checkout. Please try again.'})}
 res.status(200).json({url:d.url});
};
