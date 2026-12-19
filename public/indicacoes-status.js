(() => {
 const items=Array.from(document.querySelectorAll('[data-indicacoes]'));
 if(!items.length)return;
 let sequencia=0;
 async function update(){
  const seq=++sequencia;
  let enabled=false;
  try{
   const res=await fetch('/indicacoes/status',{cache:'no-store'});
   if(res.ok)enabled=(await res.json()).enabled===true;
  }catch{}
  if(seq!==sequencia)return;
  items.forEach(el=>{el.hidden=!enabled;});
 }
 window.addEventListener('pageshow',update);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)update();});
 update();setInterval(()=>{if(!document.hidden)update();},10000);
})();
