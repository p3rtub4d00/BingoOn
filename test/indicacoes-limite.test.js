'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const {criarLimiteAcesso}=require('../lib/limite-acesso');
test('limite global impede contornar com vários IPs e preserva comportamento padrão',async()=>{
 for(const contaGlobal of [true,false]){
 const db=new Map();const Model={async findOneAndUpdate(q){const total=(db.get(q._id)||0)+1;db.set(q._id,total);return {total};}};
 const f=criarLimiteAcesso({Model,namespace:'teste',maxIP:30,maxConta:2,contaGlobal,obterConta:r=>r.conta});
 const outcomes=[];for(let i=0;i<3;i++){const res={set(){},status(s){outcomes.push(s);return this},json(){}};await f({ip:'ip'+i,path:'/login',conta:'mesma'},res,()=>outcomes.push(200));}
 assert.deepEqual(outcomes,contaGlobal?[200,200,429]:[200,200,200]);
 }
});
