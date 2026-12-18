document.addEventListener('DOMContentLoaded',()=>{
    const tabela=document.getElementById('comissoes-resumo-corpo'),status=document.getElementById('comissoes-resumo-status');
    const dinheiro=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
    const celula=(tr,texto)=>{const td=document.createElement('td');td.textContent=texto;tr.appendChild(td);return td;};
    async function carregar(){
        try{
            const r=await fetch('/admin/api/comissoes/resumo'),d=await r.json();if(!r.ok||!d.success)throw Error(d.message||'Falha ao consultar o resumo.');
            tabela.replaceChildren();
            for(const c of d.cambistas){
                const tr=document.createElement('tr');celula(tr,c.usuario);celula(tr,dinheiro(c.manual));celula(tr,dinheiro(c.online));celula(tr,dinheiro(c.total));celula(tr,dinheiro(c.repassePendente));
                const td=celula(tr,''),btn=document.createElement('button');btn.type='button';btn.className='btn-pagar';btn.textContent='Confirmar pagamento total';td.appendChild(btn);tabela.appendChild(tr);
                btn.addEventListener('click',async()=>{
                    if(btn.disabled)return;
                    const chave='pagamento-comissoes-pendente:'+c.id;
                    let pedido;
                    try{pedido=JSON.parse(localStorage.getItem(chave)||'null')||{id:crypto.randomUUID(),body:{cambistaId:c.id,valorCentavos:c.valorCentavos,comissaoIds:c.comissaoIds}};}
                    catch(e){status.textContent='Não foi possível recuperar a tentativa anterior. Confira o histórico antes de continuar.';return;}
                    if(!confirm('Você já pagou '+dinheiro(pedido.body.valorCentavos/100)+' ao cambista '+c.usuario+'? Confirme somente após conferir o pagamento.'))return;
                    btn.disabled=true;
                    try{
                        localStorage.setItem(chave,JSON.stringify(pedido));
                        const r=await fetch('/admin/api/comissoes/pagar-lote',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':pedido.id},body:JSON.stringify(pedido.body)});
                        const d=await r.json();
                        if(!r.ok||!d.success){if([400,409].includes(r.status))localStorage.removeItem(chave);throw Error(d.message||'Não foi possível confirmar o pagamento.');}
                        localStorage.removeItem(chave);status.textContent=(d.jaPago?'Pagamento já estava confirmado. ':'Pagamento total registrado. ')+dinheiro(d.valor)+' · '+d.quantidade+' comissão(ões) · Registro '+d.id;
                        await carregar();document.dispatchEvent(new CustomEvent('comissoesLoteAtualizado'));
                    }catch(e){status.textContent=e.message+' Atualize o resumo antes de fazer qualquer novo pagamento.';btn.disabled=false;}
                });
            }
            if(!d.cambistas.length){const tr=document.createElement('tr');const td=celula(tr,'Nenhuma comissão pendente.');td.colSpan=6;tabela.appendChild(tr);}
        }catch(e){status.textContent=e.message;}
    }
    document.addEventListener('comissoesLoteAtualizado',carregar);carregar();
});
