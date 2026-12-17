(() => {
 let banner;
 async function atualizar(){try{
  const resposta=await fetch('/api/modo-instalacao',{cache:'no-store'});if(!resposta.ok)return;
  const dados=await resposta.json();
  if(dados.demoMode!==true){banner?.remove();banner=undefined;return;}
  if(banner)return;
  banner=document.createElement('div');banner.id='modo-demonstracao-master';banner.setAttribute('role','status');
  banner.style.cssText='position:fixed;bottom:0;left:0;right:0;z-index:99999;background:#fff2c9;color:#503b00;border-top:2px solid #f2c34f;padding:12px 16px calc(12px + env(safe-area-inset-bottom));font:600 14px/1.5 system-ui;text-align:center;box-shadow:0 -3px 16px #0002';
  banner.textContent='MODO DEMONSTRAÇÃO · Pagamentos reais e novas vendas desativados.';
  document.body.append(banner);
 }catch{/* Uma falha de rede não remove um aviso já confirmado. */}}
 atualizar();setInterval(atualizar,15000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)atualizar();});
})();
