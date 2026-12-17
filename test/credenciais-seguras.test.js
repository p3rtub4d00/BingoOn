const { test } = require('node:test');
const assert = require('node:assert/strict');
const { segredoSessao, prepararAdmin } = require('../lib/credenciais-seguras');
test('não aceita segredo de sessão ausente, curto ou padrão', () => {
    for (const value of [undefined, '', 'curto', 'segredo_padrao_troque_isso']) assert.throws(() => segredoSessao(value));
    assert.equal(segredoSessao('a'.repeat(64)), 'a'.repeat(64));
});
test('migração usa senha forte configurada uma única vez, sem criar credencial padrão', async () => {
    let saved = 0; const admin = { senha: '$2antiga', async save() { saved++; } };
    const Admin = { findOne: async () => admin }, bcrypt = {
        hash: async (value, rounds) => { assert.equal(rounds, 12); return '$2nova'; }, compare: async () => false };
    const args = { Admin, bcrypt, senhaInicial: 'SenhaSeguraSomenteTeste123!' };
    await prepararAdmin(args); assert.equal(saved, 1); assert.equal(admin.senha, '$2nova');
    await prepararAdmin(args); assert.equal(saved, 1);
    assert.notEqual(admin.seguranca_bootstrap_hash, args.senhaInicial);
});
test('administrador ausente ou com senha legada não é substituído por senha fixa', async () => {
    const bcrypt = { compare: async () => true };
    for (const admin of [null, { senha: 'texto-puro' }, { senha: '$2legada' }]) {
        await assert.rejects(prepararAdmin({ Admin: { findOne: async () => admin }, bcrypt }));
    }
});
test('senha de teste só é aceita com autorização explícita e sem criar senha padrão implícita', async()=>{let admin;const Admin={findOne:async()=>admin,create:async value=>{admin={...value,save:async()=>{}};return admin;}};const bcrypt={hash:async value=>'$2'+value,compare:async(value,hash)=>hash==='$2'+value};await assert.rejects(prepararAdmin({Admin,bcrypt,senhaInicial:'admin123'}));await prepararAdmin({Admin,bcrypt,senhaInicial:'admin123',permitirSenhaTeste:true});assert.equal(admin.usuario,'admin');assert.equal(admin.senha,'$2admin123');await assert.rejects(prepararAdmin({Admin,bcrypt,senhaInicial:'outra',permitirSenhaTeste:true}));await assert.rejects(prepararAdmin({Admin,bcrypt}));});
test('cambista inicial preserva saldo e futuras trocas manuais de senha',async()=>{const {prepararCambista}=require('../lib/credenciais-seguras');let saves=0;const cambista={usuario:'admin',saldo_creditos:83,senha:'$2antiga',ativo:false,save:async()=>saves++};const Cambista={findOne:async()=>cambista};const bcrypt={hash:async value=>'$2'+value};const args={Cambista,bcrypt,usuario:'admin',senhaInicial:'admin123',permitirSenhaTeste:true};await prepararCambista(args);assert.equal(cambista.saldo_creditos,83);assert.equal(cambista.ativo,true);assert.equal(saves,1);cambista.senha='$2nova-manual';await prepararCambista(args);assert.equal(cambista.senha,'$2nova-manual');assert.equal(saves,1);});
test('novo cambista só é criado quando configurado e inicia com saldo zero',async()=>{const {prepararCambista}=require('../lib/credenciais-seguras');let doc;const Cambista={findOne:async()=>null,create:async data=>doc=data},bcrypt={hash:async v=>'$2'+v};await prepararCambista({Cambista,bcrypt});assert.equal(doc,undefined);await assert.rejects(prepararCambista({Cambista,bcrypt,usuario:'admin',senhaInicial:'admin123'}));await prepararCambista({Cambista,bcrypt,usuario:'admin',senhaInicial:'admin123',permitirSenhaTeste:true});assert.equal(doc.saldo_creditos,0);assert.equal(doc.usuario,'admin');assert.equal(doc.ativo,true);});
