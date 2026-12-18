document.addEventListener('DOMContentLoaded',()=>{
    const tabela=document.getElementById('tabela-cambistas-corpo');
    const status=document.getElementById('config-status');
    const dinheiro=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
    async function api(url,body){
        const r=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
        if(r.status===403){location.href='/admin/login.html';throw Error('Sessão encerrada.');}
        const d=await r.json();if(!r.ok||!d.success)throw Error(d.message||'Não foi possível concluir.');return d;
    }
    function cell(row,text){const td=document.createElement('td');td.textContent=text;row.appendChild(td);return td;}
    async function carregar(){
        try{
            const d=await api('/admin/api/cambistas');tabela.replaceChildren();
            for(const c of d.cambistas){
                const tr=document.createElement('tr');
                cell(tr,c.id);cell(tr,c.usuario);cell(tr,dinheiro((c.pendente_repasse_centavos||0)/100));cell(tr,dinheiro(c.saldo_creditos));
                const td=cell(tr,'');const form=document.createElement('form');const input=document.createElement('input');
                input.type='number';input.min='0';input.max='1000000';input.step='0.01';input.value=((c.limite_repasse_centavos||0)/100).toFixed(2);input.required=true;input.setAttribute('aria-label','Limite de repasse de '+c.usuario);input.style.width='130px';
                const btn=document.createElement('button');btn.type='submit';btn.textContent='Salvar limite';btn.className='btn-pagar';form.append(input,btn);td.append(form);
                form.addEventListener('submit',async e=>{e.preventDefault();btn.disabled=true;try{await api('/admin/api/cambistas/limite',{cambistaId:c.id,limite:input.value});status.textContent='Limite atualizado.';}catch(e){status.textContent=e.message;}finally{btn.disabled=false;}});
                cell(tr,c.ativo?'Ativo':'Inativo');const acao=cell(tr,'');const toggle=document.createElement('button');toggle.textContent=c.ativo?'Desativar':'Ativar';toggle.className=c.ativo?'btn-perigo':'btn-pagar';acao.append(toggle);
                toggle.addEventListener('click',async()=>{if(!confirm(toggle.textContent+' '+c.usuario+'?'))return;toggle.disabled=true;try{await api('/admin/api/cambistas/toggle-status',{cambistaId:c.id});await carregar();}catch(e){status.textContent=e.message;toggle.disabled=false;}});
                tabela.append(tr);
            }
            if(!d.cambistas.length){const tr=document.createElement('tr');const td=cell(tr,'Nenhum cambista cadastrado.');td.colSpan=7;tabela.append(tr);}
        }catch(e){status.textContent=e.message;}
    }
    const form=document.getElementById('form-criar-cambista');
    form.addEventListener('submit',async e=>{e.preventDefault();const btn=form.querySelector('button');btn.disabled=true;try{await api('/admin/api/cambistas/criar',{usuario:document.getElementById('cambista-usuario').value,senha:document.getElementById('cambista-senha').value});form.reset();document.getElementById('criar-status').textContent='Cambista criado.';document.getElementById('criar-status').style.display='block';await carregar();}catch(e){status.textContent=e.message;}finally{btn.disabled=false;}});
    document.getElementById('form-comissao').addEventListener('submit',async e=>{e.preventDefault();const btn=e.currentTarget.querySelector('button');btn.disabled=true;try{await api('/admin/api/cambistas/comissao',{percentual:document.getElementById('percentual-comissao').value});status.textContent='Comissão salva. Vendas anteriores não foram alteradas.';}catch(e){status.textContent=e.message;}finally{btn.disabled=false;}});
    api('/admin/api/cambistas/comissao').then(d=>{document.getElementById('percentual-comissao').value=d.percentual;}).catch(e=>{status.textContent=e.message;});carregar();
});
