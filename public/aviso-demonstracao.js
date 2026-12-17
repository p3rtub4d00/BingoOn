(() => {
 let banner,demo=false,observer;
 const buySelector='[data-package],.hero-buy,.mobile-buy,#btn-jogue-agora,#btn-jogue-especial';
 function freeLabels(){
  for(const el of document.querySelectorAll('.package-price,#index-preco-cartela,.price-mirror,#especial-preco-cartela'))if(el.textContent!=='Grátis — demonstração')el.textContent='Grátis — demonstração';
  for(const el of document.querySelectorAll('.package-card em'))if(el.textContent!=='Gerar grátis')el.textContent='Gerar grátis';
  for(const el of document.querySelectorAll('.hero-buy,.mobile-buy,#btn-jogue-especial,#btn-jogue-agora'))if(el.textContent!=='Testar cartelas grátis')el.textContent='Testar cartelas grátis';
 }
 document.addEventListener('click',e=>{const target=e.target.closest?.(buySelector);if(!demo||!target)return;e.preventDefault();e.stopImmediatePropagation();const quantidade=Number(target.dataset.package)||5;location.href='/demonstracao/cartelas?quantidade='+Math.min(50,Math.max(1,quantidade));},true);
 async function atualizar(){try{
  const resposta=await fetch('/api/modo-instalacao',{cache:'no-store'});if(!resposta.ok)return;const dados=await resposta.json();
  if(dados.demoMode!==true){if(demo){observer?.disconnect();location.reload();}return;}
  demo=true;if(banner){freeLabels();return;}
  banner=document.createElement('section');banner.id='modo-demonstracao-master';banner.setAttribute('aria-label','Modo demonstração');
  banner.style.cssText='position:fixed;bottom:0;left:0;right:0;z-index:99999;background:#082b31;color:white;border-top:2px solid #24db99;padding:12px 16px calc(12px + env(safe-area-inset-bottom));font:600 13px/1.5 system-ui;text-align:center;box-shadow:0 -3px 16px #0003';
  const title=document.createElement('strong');title.textContent='MODO DEMONSTRAÇÃO · Cartelas grátis · Sem dinheiro ou prêmios reais';banner.append(title);
  const note=document.createElement('div');note.textContent='Conheça o sistema: acesse os painéis de teste sem senha.';note.style.color='#b8d5d4';banner.append(note);
  const links=document.createElement('div');links.style.cssText='display:flex;justify-content:center;flex-wrap:wrap;gap:8px;margin-top:8px';
  for(const [text,path] of [['Testar painel administrativo','admin'],['Testar painel do cambista','cambista'],['Cartelas grátis','cartelas']]){const a=document.createElement('a');a.href='/demonstracao/'+path;a.textContent=text;a.style.cssText='padding:7px 11px;border-radius:7px;background:#d9faeb;color:#064334;text-decoration:none;font-weight:750;font-size:12px';links.append(a);}banner.append(links);document.body.append(banner);
  if(location.pathname==='/'||location.pathname==='/index.html')document.body.style.paddingBottom='180px';
  freeLabels();observer=new MutationObserver(freeLabels);observer.observe(document.body,{childList:true,subtree:true,characterData:true});
 }catch{/* Preserva o último modo confirmado se houver falha temporária. */}}
 atualizar();setInterval(atualizar,15000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)atualizar();});
})();
