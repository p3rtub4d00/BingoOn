(() => {
 const items=Array.from(document.querySelectorAll('[data-indicacoes]'));
 if(!items.length)return;
 async function update(){
  let enabled=false;
  try{const res=await fetch('/indicacoes-teste/status',{cache:'no-store'});if(res.ok)enabled=(await res.json()).enabled===true;}catch{}
  items.forEach(el=>{el.hidden=!enabled;});
 }
 window.addEventListener('pageshow',update);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)update();});
 update();setInterval(update,10000);
})();
