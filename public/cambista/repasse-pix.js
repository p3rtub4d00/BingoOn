document.addEventListener('DOMContentLoaded',()=>{
    const el=id=>document.getElementById(id);
    const form=el('form-repasse-pix'),botao=el('btn-pagar-repasse'),status=el('repasse-pix-status');
    let cobranca=null,ocupado=false,timer=null;
    const dinheiro=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
    const caixas=()=>[...document.querySelectorAll('[data-repasse-id]')];
    const selecionadas=()=>caixas().filter(c=>c.checked);
    function controles(){
        const aberta=cobranca?.estado==='aberto';
        caixas().forEach(c=>{c.disabled=ocupado||aberta;});
        el('repasse-selecionar').disabled=ocupado||aberta;
        const itens=selecionadas(),centavos=itens.reduce((n,c)=>n+Number(c.dataset.centavos),0);
        el('repasse-selecionado').textContent=dinheiro(aberta?cobranca.valor:centavos/100);
        botao.textContent=ocupado?'Aguarde...':aberta?'Recuperar Pix aberto':'Pagar repasse por Pix';
        botao.disabled=ocupado||(!aberta&&(!itens.length||itens.length>100))||Boolean(aberta&&cobranca.qr);
        el('repasse-email').readOnly=aberta;
        if(aberta)el('repasse-email').value=cobranca.email;
        el('repasse-pix-atualizar').disabled=ocupado;
        el('repasse-pix-cancelar').disabled=ocupado;
    }
    function renderizar(d){
        const anterior=cobranca?.estado;cobranca=d;
        const box=el('repasse-pix-cobranca');box.hidden=!d;
        if(!d){controles();return;}
        const aberta=d.estado==='aberto',vencida=d.expiraEm&&new Date(d.expiraEm)<=new Date();
        el('repasse-pix-titulo').textContent=d.estado==='pago'?'Repasse pago':d.estado==='cancelado'?'Pix cancelado':'Pix de repasse';
        el('repasse-pix-resumo').textContent=dinheiro(d.valor)+' · '+d.quantidade+' venda(s) · Referência '+d.referencia;
        el('repasse-pix-codigo').value=aberta&&!vencida?d.qr||'':'';
        const img=el('repasse-pix-imagem');img.hidden=!(aberta&&!vencida&&d.qrImagem);
        if(!img.hidden)img.src='data:image/png;base64,'+d.qrImagem;else img.removeAttribute('src');
        el('repasse-pix-copiar').hidden=!(aberta&&!vencida&&d.qr);
        el('repasse-pix-cancelar').hidden=!aberta;
        el('repasse-pix-comprovante').textContent=d.estado==='pago'?'Pagamento confirmado em '+new Date(d.pagoEm).toLocaleString('pt-BR',{timeZone:'America/Porto_Velho'})+'. Identificador Mercado Pago: '+d.pagamentoId+'. Este registro confirma a baixa dos repasses selecionados.':'';
        status.textContent=d.estado==='pago'?'Pagamento confirmado. Repasse baixado automaticamente.':d.estado==='cancelado'?'Cobrança cancelada. A dívida continua pendente até o pagamento ou acerto manual.':vencida?'O prazo do QR Code terminou. Verifique o pagamento ou cancele este Pix antes de gerar outro.':d.qr?'Aguardando pagamento. A baixa será feita após a confirmação do Mercado Pago.':'A emissão ainda não foi concluída. Use Recuperar Pix aberto; o sistema preserva a mesma cobrança.';
        if(timer)clearInterval(timer);timer=null;
        if(aberta)timer=setInterval(()=>{if(!ocupado)consultar().catch(()=>{});},10000);
        if(d.estado!==anterior)document.dispatchEvent(new CustomEvent('repassePixAtualizado'));
        controles();
    }
    async function api(url,body){
        const r=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
        if(r.status===403){window.location.href='/cambista/login.html';throw Error('Acesso encerrado. Entre novamente.');}
        const d=await r.json();if(!r.ok||!d.success)throw Error(d.message||'Não foi possível consultar o repasse.');return d.cobranca;
    }
    async function consultar(){
        if(ocupado)return;
        ocupado=true;controles();
        try{renderizar(await api('/cambista/repasses/pix'+(cobranca?'?id='+encodeURIComponent(cobranca.id):'')));}
        catch(e){
            if(cobranca?.expiraEm&&new Date(cobranca.expiraEm)<=new Date()){el('repasse-pix-imagem').hidden=true;el('repasse-pix-codigo').value='';el('repasse-pix-copiar').hidden=true;}
            status.textContent=e.message+' A baixa ainda não foi confirmada nesta consulta.';throw e;
        }
        finally{ocupado=false;controles();}
    }
    form.addEventListener('submit',async e=>{
        e.preventDefault();if(ocupado)return;
        const ids=cobranca?.estado==='aberto'?cobranca.comissaoIds:selecionadas().map(c=>c.dataset.repasseId);
        if(!ids.length||ids.length>100){status.textContent='Selecione de 1 a 100 vendas manuais pendentes.';return;}
        ocupado=true;controles();status.textContent='Gerando ou recuperando o mesmo Pix...';
        try{renderizar(await api('/cambista/repasses/pix',{comissaoIds:ids,email:el('repasse-email').value}));document.dispatchEvent(new CustomEvent('repassePixAtualizado'));}
        catch(e){
            try{renderizar(await api('/cambista/repasses/pix'));}catch{}
            status.textContent=e.message+' Atualize a cobrança antes de tentar novamente.';
        }
        finally{ocupado=false;controles();}
    });
    el('repasse-selecionar').addEventListener('click',()=>{if(ocupado||cobranca?.estado==='aberto')return;caixas().forEach((c,i)=>{c.checked=i<100;});controles();});
    document.addEventListener('change',e=>{if(e.target.matches('[data-repasse-id]'))controles();});
    document.addEventListener('repassesAtualizados',controles);
    el('repasse-pix-atualizar').addEventListener('click',()=>consultar().catch(()=>{}));
    el('repasse-pix-cancelar').addEventListener('click',async()=>{
        if(ocupado||!cobranca||!confirm('Cancelar o Pix? As vendas continuarão devidas e só serão liberadas após confirmar o cancelamento no Mercado Pago.'))return;
        ocupado=true;controles();
        try{renderizar(await api('/cambista/repasses/pix/cancelar',{id:cobranca.id}));document.dispatchEvent(new CustomEvent('repassePixAtualizado'));}
        catch(e){status.textContent=e.message+' O cancelamento não foi confirmado.';}
        finally{ocupado=false;controles();}
    });
    el('repasse-pix-copiar').addEventListener('click',async()=>{
        try{await navigator.clipboard.writeText(el('repasse-pix-codigo').value);status.textContent='Pix copiado. Aguardando confirmação do pagamento.';}
        catch{el('repasse-pix-codigo').select();status.textContent='Selecione e copie o código Pix.';}
    });
    window.addEventListener('pagehide',()=>{if(timer)clearInterval(timer);});
    consultar().catch(()=>{});
});
