function criarPublicidadeRede({env=process.env,fetchImpl=globalThis.fetch,agora=Date.now}={}){
 let base;try{const u=new URL(env.BINGO_MASTER_URL);if(u.protocol==='https:'&&!u.username&&!u.password&&env.BINGO_MASTER_ID&&env.BINGO_MASTER_KEY)base=u.origin;}catch{}
 let cache=[],ate=0,pending;
 const portal=()=>base?base+'/anuncie?origem='+encodeURIComponent(env.BINGO_MASTER_ID):null;
 async function request(path,body={}){const r=await fetchImpl(base+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json'},body:JSON.stringify({id:env.BINGO_MASTER_ID,key:env.BINGO_MASTER_KEY,...body})});if(!r.ok)throw Error('Publicidade da rede indisponível');return r.json();}
 async function feed(){if(!base)return[];if(agora()<ate)return cache;if(pending)return pending;pending=(async()=>{try{const data=await request('/api/license/ads');cache=(data.ads||[]).slice(0,30).filter(a=>/^master:[a-f0-9]{24}$/.test(a.id)).map(a=>({...a,images:(a.images||[]).slice(0,3).filter(i=>{try{const u=new URL(i.data);return u.origin===base&&/^\/api\/ads\/media\/[a-f0-9]{24}\/[0-2]$/.test(u.pathname)&&!u.search&&!u.hash&&!u.username&&!u.password;}catch{return false;}})}));}catch{cache=[];}finally{ate=agora()+15000;pending=null;}return cache;})();return pending;}
 async function impression(id){if(!base||!/^master:[a-f0-9]{24}$/.test(id))return;await request('/api/license/ads/impression',{adId:id.slice(7)}).catch(()=>{});}
 return{portal,feed,impression};
}
module.exports={criarPublicidadeRede};
