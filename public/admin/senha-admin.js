(() => {
 function preparar(formId,statusId,url,alteracao){
    const form=document.getElementById(formId),status=document.getElementById(statusId);
    if(!form||!status)return;
    form.addEventListener('submit',async e=>{
        e.preventDefault(); const button=form.querySelector('button[type="submit"],button'); button.disabled=true;
        try{
            const body=Object.fromEntries(new FormData(form)); if(body.nova!==body.confirmacao)throw new Error('As senhas não coincidem.');
            const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
            const data=await r.json(); if(!r.ok||!data.success)throw new Error(data.message||'Não foi possível concluir.');
            form.reset();status.textContent=data.message;
            if(alteracao){alert(data.message);location.assign('/admin/login.html?real=1');}
        }catch(e){status.textContent=e.message||'Falha na solicitação.';}finally{button.disabled=false;}
    });
 }
 preparar('form-senha-admin','mensagem-senha-admin','/admin/api/alterar-senha',true);
 preparar('form-recuperacao-admin','mensagem-recuperacao-admin','/admin/recuperar-senha',false);
})();
