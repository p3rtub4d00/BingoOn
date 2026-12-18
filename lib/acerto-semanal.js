const {erro}=require('./prestacao-cambista');
const {dinheiroCentavos}=require('./comissoes-cambista');
// Financial weeks start Monday, using Porto Velho's calendar, independent of host TZ.
function semanaDe(data){
    const date=new Date(data);
    if(!Number.isFinite(date.getTime()))throw erro('Venda sem data válida. Solicite conferência administrativa.',409);
    const local=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Porto_Velho',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
    const part=n=>local.find(p=>p.type===n).value;
    const d=new Date(`${part('year')}-${part('month')}-${part('day')}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
    return d.toISOString().slice(0,10);
}
const pendente=c=>c.status_pagamento==='pendente'||(c.origem==='manual'&&c.status_repasse==='pendente');
function contasDaSemana(contas,semana){return contas.filter(c=>pendente(c)&&semanaDe(c.timestamp)===semana);}
function calcularAcerto(contas){
    let repasse=0,comissao=0;
    for(const c of contas){
        if(c.origem==='manual'&&c.status_repasse==='pendente'){
            if(!Number.isSafeInteger(c.repasse_centavos)||c.repasse_centavos<0)throw erro('Repasse divergente. Solicite conferência administrativa.',409);
            repasse+=c.repasse_centavos;
        }
        // Retained or already paid commissions must never be deducted again.
        if(c.status_pagamento==='pendente')comissao+=dinheiroCentavos(c.valor_comissao);
    }
    if(!Number.isSafeInteger(repasse)||!Number.isSafeInteger(comissao))throw erro('Total do acerto inválido.',409);
    return {repasse,comissao,liquido:repasse-comissao};
}
function resumirSemanas(contas){
    const semanas=new Map();
    for(const c of contas.filter(pendente)){
        const key=semanaDe(c.timestamp);
        if(!semanas.has(key))semanas.set(key,[]);
        semanas.get(key).push(c);
    }
    return [...semanas].sort(([a],[b])=>a.localeCompare(b)).map(([semana,itens])=>{
        const s=calcularAcerto(itens);
        return {semana,quantidade:itens.length,repasseBruto:s.repasse/100,comissao:s.comissao/100,
            aRepassar:Math.max(s.liquido,0)/100,aReceber:Math.max(-s.liquido,0)/100,
            bloqueada:itens.some(c=>Boolean(c.pix_repasse_id))};
    });
}
module.exports={semanaDe,pendente,contasDaSemana,calcularAcerto,resumirSemanas};
