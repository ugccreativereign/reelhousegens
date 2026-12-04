const crypto=require('crypto');
const alertZ=m=>process.env.ZAPIER_WEBHOOK_URL?fetch(process.env.ZAPIER_WEBHOOK_URL,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:m,at:new Date().toISOString()})}).catch(()=>{}):null;
module.exports=async(req,res)=>{
 if(req.method!=='POST')return res.status(405).end();
 const chunks=[];for await(const c of req)chunks.push(c);const raw=Buffer.concat(chunks).toString('utf8');
 const sec=process.env.STRIPE_WEBHOOK_SECRET,U=process.env.SUPABASE_URL,SR=process.env.SUPABASE_SERVICE_ROLE_KEY;
 const parts={};String(req.headers['stripe-signature']||'').split(',').forEach(p=>{const i=p.indexOf('=');if(i>0&&!parts[p.slice(0,i)])parts[p.slice(0,i)]=p.slice(i+1)});
 if(!sec||!U||!SR||!parts.t||!parts.v1)return res.status(400).end();
 const exp=crypto.createHmac('sha256',sec).update(parts.t+'.'+raw).digest('hex');
 let ok=false;try{ok=crypto.timingSafeEqual(Buffer.from(exp),Buffer.from(parts.v1))}catch(e){}
 if(!ok||Math.abs(Date.now()/1000-(+parts.t))>300)return res.status(400).end();
 const ev=JSON.parse(raw);
 if(ev.type==='checkout.session.completed'&&ev.data.object.payment_status==='paid'){
  const s=ev.data.object,credits=parseInt(s.metadata&&s.metadata.credits)||0,uid=s.client_reference_id;
  if(!uid||credits<=0)return res.status(200).json({ignored:true});
  const r=await fetch(U+'/rest/v1/credit_grants',{method:'POST',headers:{apikey:SR,Authorization:'Bearer '+SR,'content-type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({user_id:uid,credits,source:'stripe',stripe_event:ev.id})});
  if(!r.ok&&r.status!==409){console.error('grant failed:',r.status);return res.status(500).end()}
  alertZ('Payment received: '+credits+' credits ('+(s.amount_total/100)+' '+String(s.currency).toUpperCase()+')');
 }
 res.status(200).json({received:true});
};
module.exports.config={api:{bodyParser:false}};

