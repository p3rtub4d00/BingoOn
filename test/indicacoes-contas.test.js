'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {criarServico,hashSenha,conferirSenha}=require('../lib/indicacoes/contas');
function memoria(){
 const contas=[],sessoes=[];let id=0;
 const igual=(d,f)=>Object.entries(f).every(([k,v])=>v&&typeof v==='object'&&v.$gt?d[k]>v.$gt:v&&typeof v==='object'&&v.$exists===false?!Object.prototype.hasOwnProperty.call(d,k):d[k]===v);
 const query=(arr,f)=>({select(){return this},async lean(){return arr.find(d=>igual(d,f))||null}});
 return {contas,sessoes,Conta:{async create(d){if(contas.some(x=>x.cpf_hash===d.cpf_hash&&x.telefone_hash===d.telefone_hash))throw Object.assign(Error(),{code:11000});contas.push({...d,_id:String(++id)})},findOne:f=>query(contas,f),findOneAndUpdate(f,u){return{async lean(){const d=contas.find(x=>igual(x,f));if(!d)return null;Object.assign(d,u.$set);return d;}}}},Sessao:{async create(d){sessoes.push(d)},findOne:f=>query(sessoes,f),async deleteOne(f){const i=sessoes.findIndex(x=>igual(x,f));if(i>=0)sessoes.splice(i,1)}}};
}
test('senha com sal distinto e verificação resistente a tentativa inválida',async()=>{
 const pass='Senha-autoral-1234';
 const a=await hashSenha(pass),b=await hashSenha(pass);
 assert.notEqual(a,b);assert.ok(!a.includes(pass));assert.equal(await conferirSenha(pass,a),true);
 assert.equal(await conferirSenha('Errada-123456789',a),false);
 await assert.rejects(hashSenha('curta'),{status:400});
});
test('cadastro declarado, duplicidade do par, sessão isolada, expiração e logout',async()=>{
 const db=memoria();let now=Date.now();const s=criarServico({...db,segredo:'chave-de-teste-aleatoria-sem-uso-real-123456789',agora:()=>now});
 const body={cpf:'123.456.789-09',telefone:'(69) 91234-5678',senha:'Senha-unica-1234',declaracao:true,maior18:true};
 await assert.rejects(s.cadastrar({...body,maior18:false}),{status:400});
 await assert.rejects(s.cadastrar({...body,cpf:'000.000.000-01'}),{status:400});
 assert.deepEqual(await s.cadastrar(body),{status:'declarado'});
 assert.ok(!JSON.stringify(db.contas).includes(body.cpf));assert.ok(!JSON.stringify(db.contas).includes(body.telefone));assert.ok(!JSON.stringify(db.contas).includes(body.senha));
 await assert.rejects(s.cadastrar(body),{status:409});
 await assert.rejects(s.login({...body,senha:'Senha-errada-1234'}),{status:401});
 const {token}=await s.login(body);assert.ok(!JSON.stringify(db.sessoes).includes(token));
 const me=await s.me(token);assert.equal(me.status,'declarado');assert.equal(me.bonificacoesDisponiveis,false);assert.match(me.linkIndicacao,/^\/indicacoes\/convite\/[A-Za-z0-9_-]{24}$/);assert.equal((await s.me(token)).linkIndicacao,me.linkIndicacao);assert.equal(await s.validarConvite(me.linkIndicacao.split('/').pop()),true);
 const novo=(await s.login(body,token)).token;await assert.rejects(s.me(token),{status:401});assert.equal((await s.me(novo)).linkIndicacao,me.linkIndicacao);
 await s.logout(novo);await assert.rejects(s.me(novo),{status:401});
 const t=(await s.login(body)).token;now+=24*60*60*1000;await assert.rejects(s.me(t),{status:401});
 db.contas[0].status='bloqueado';await assert.rejects(s.validarConvite(me.linkIndicacao.split('/').pop()),{status:404});await assert.rejects(s.validarConvite('inválido'),{status:404});
});

test('cada conta recebe um identificador independente; apagar conta invalida o link',async()=>{
 const db=memoria(),s=criarServico({...db,segredo:'chave-de-teste-aleatoria-sem-uso-real-123456789'});
 const a={cpf:'12345678909',telefone:'69912345678',senha:'Senha-unica-1234',declaracao:true,maior18:true};
 const b={...a,telefone:'11912345678'};
 await s.cadastrar(a);await s.cadastrar(b);
 const la=(await s.me((await s.login(a)).token)).linkIndicacao;
 const lb=(await s.me((await s.login(b)).token)).linkIndicacao;
 assert.notEqual(la,lb);db.contas.shift();
 await assert.rejects(s.validarConvite(la.split('/').pop()),{status:404});
 assert.equal(await s.validarConvite(lb.split('/').pop()),true);
});

test('aceita seis caracteres nesta conta declarada sem invalidar senhas antigas; rejeita combinações triviais',async()=>{
 const db=memoria(),s=criarServico({...db,segredo:'chave-de-teste-aleatoria-sem-uso-real-123456789'});
 const body={cpf:'12345678909',telefone:'69912345678',senha:'k4m8p2',declaracao:true,maior18:true};
 await assert.rejects(s.cadastrar({...body,senha:'123456'}),{status:400});
 await assert.rejects(s.cadastrar({...body,senha:'abcde'}),{status:400});
 await s.cadastrar(body);assert.equal((await s.me((await s.login(body)).token)).bonificacoesDisponiveis,false);
});
