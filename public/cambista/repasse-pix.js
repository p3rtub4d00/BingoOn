document.addEventListener('DOMContentLoaded',()=>{
    const el=id=>document.getElementById(id);
    const form=el('form-repasse-pix'),botao=el('btn-pagar-repasse'),status=el('repasse-pix-status');
    let cobranca=null,ocupado=false,consultando=false,timer=null,semanas=[];
    const seletor=el('repasse-semana');
    const selecionada=()=>semanas.find(s=>s.semana===seletor.value);
    const dinheiro=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
    function controles(){
        const aberta=cobranca?.estado==='aberto',semana=selecionada();
        seletor.disabled=ocupado||aberta;
        el('repasse-selecionado').textContent=dinheiro(aberta?cobranca.valor:semana?.aRepassar);
        botao.textContent=ocupado?'Aguarde...':aberta?(cobranca.qr?'Ver Pix gerado':'Recuperar Pix aberto'):'Pagar repasse da semana';
        botao.disabled=ocupado||(!aberta&&(!semana||semana.aRepassar<=0));
        el('acerto-semanal-resumo').textContent=semana
            ? 'Vendas manuais a repassar: '+dinheiro(semana.repasseBruto)+' · Comissões a compensar: '+dinheiro(semana.comissao)+(semana.aReceber>0?' · Administração deve pagar: '+dinheiro(semana.aReceber):semana.aRepassar===0?' · Saldo zero; solicite a confirmação do acerto à administração.':'')
            : 'Nenhuma semana pendente.';
        el('repasse-email').readOnly=aberta;
        if(aberta)el('repasse-email').value=cobranca.email;
        el('repasse-pix-atualizar').disabled=ocupado||consultando;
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
        el('repasse-pix-comprovante').textContent=d.estado==='pago'?'Pagamento confirmado em '+new Date(d.pagoEm).toLocaleString('pt-BR',{timeZone:'America/Porto_Velho'})+'. Identificador Mercado Pago: '+d.pagamentoId+'. Este registro confirma a baixa das vendas e comissões incluídas no acerto.':'';
        status.textContent=d.estado==='pago'?'Pagamento confirmado. Repasse e comissões do acerto baixados automaticamente.':d.estado==='cancelado'?'Cobrança cancelada. A dívida continua pendente até o pagamento ou acerto manual.':vencida?'O prazo do QR Code terminou. Verifique o pagamento ou cancele este Pix antes de gerar outro.':d.qr?'Aguardando pagamento. A baixa será feita após a confirmação do Mercado Pago.':'A emissão ainda não foi concluída. Use Recuperar Pix aberto; o sistema preserva a mesma cobrança.';
        if(timer)clearInterval(timer);timer=null;
        if(aberta)timer=setInterval(()=>{if(!ocupado)consultar().catch(()=>{});},10000);
        if(d.estado!==anterior)document.dispatchEvent(new CustomEvent('repassePixAtualizado'));
        controles();
    }
    async function api(url,body){
        const controller=new AbortController();
        const timeout=setTimeout(()=>controller.abort(),body?45000:15000);
        try{
            const r=await fetch(url,{...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),signal:controller.signal});
            if(r.status===403){window.location.href='/cambista/login.html';throw Error('Acesso encerrado. Entre novamente.');}
            const d=await r.json();if(!r.ok||!d.success)throw Error(d.message||'Não foi possível consultar o repasse.');return d.cobranca;
        }catch(e){
            if(controller.signal.aborted)throw Error('A consulta demorou além do prazo. A emissão pode continuar no servidor; verifique o mesmo Pix antes de tentar novamente.');
            throw e;
        }finally{clearTimeout(timeout);}
    }
    async function consultar(){
        if(ocupado||consultando)return;
        consultando=true;controles();
        try{renderizar(await api('/cambista/repasses/pix'+(cobranca?'?id='+encodeURIComponent(cobranca.id):'')));}
        catch(e){
            if(cobranca?.expiraEm&&new Date(cobranca.expiraEm)<=new Date()){el('repasse-pix-imagem').hidden=true;el('repasse-pix-codigo').value='';el('repasse-pix-copiar').hidden=true;}
            status.textContent=e.message+' A baixa ainda não foi confirmada nesta consulta.';throw e;
        }
        finally{consultando=false;controles();}
    }
    form.addEventListener('submit',async e=>{
        e.preventDefault();if(ocupado)return;
        if(cobranca?.estado==='aberto'&&cobranca.qr){
            el('repasse-pix-cobranca').hidden=false;
            el('repasse-pix-cobranca').scrollIntoView?.({behavior:'smooth',block:'center'});
            if(cobranca.expiraEm&&new Date(cobranca.expiraEm)<=new Date())await consultar().catch(()=>{});
            return;
        }
        const semana=cobranca?.estado==='aberto'?cobranca.semana:seletor.value;
        if(!semana&&cobranca?.estado!=='aberto')return;
        ocupado=true;controles();status.textContent='Gerando ou recuperando o mesmo Pix...';
        try{renderizar(await api('/cambista/repasses/pix',{semana,comissaoIds:cobranca?.estado==='aberto'?cobranca.comissaoIds:undefined,email:el('repasse-email').value}));document.dispatchEvent(new CustomEvent('repassePixAtualizado'));el('repasse-pix-cobranca').scrollIntoView?.({behavior:'smooth',block:'center'});}
        catch(e){
            try{renderizar(await api('/cambista/repasses/pix'));}catch{}
            status.textContent=e.message+' Atualize a cobrança antes de tentar novamente.';
        }
        finally{ocupado=false;controles();}
    });
    async function carregarSemanas(){
        const anterior=seletor.value;
        try{
            const r=await fetch('/cambista/repasses/semanas');const d=await r.json();
            if(!r.ok||!d.success)throw Error(d.message||'Falha ao carregar semanas.');
            semanas=d.semanas;seletor.replaceChildren();
            for(const s of semanas){const option=document.createElement('option');option.value=s.semana;option.textContent='Semana de '+s.semana.split('-').reverse().join('/')+' · '+s.quantidade+' venda(s)';seletor.appendChild(option);}
            if(semanas.some(s=>s.semana===anterior))seletor.value=anterior;
            if(cobranca?.estado==='aberto'&&cobranca.semana)seletor.value=cobranca.semana;
            controles();
        }catch(e){status.textContent=e.message;}
    }
    seletor.addEventListener('change',controles);
    document.addEventListener('repassesAtualizados',()=>carregarSemanas());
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
    carregarSemanas();
    consultar().catch(()=>{});
});
