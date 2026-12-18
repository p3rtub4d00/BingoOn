const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
test('rota de crédito permanece autenticada mas recusa qualquer recarga sem gravar dados',()=>{
    const source=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
    const start=source.indexOf("app.post('/admin/api/cambistas/adicionar-creditos'");
    const end=source.indexOf('\n',start);let handler;const auth=()=>{};
    vm.runInNewContext(source.slice(start,end),{app:{post(route,guard,fn){assert.equal(guard,auth);handler=fn;}},checkAdmin:auth});
    for(const body of [undefined,{}, {cambistaId:'1234567890abcdef12345678',valor:100}]){
        const res={status(code){this.code=code;return this;},json(d){this.data=d;}};handler({body},res);assert.equal(res.code,410);assert.equal(res.data.success,false);
    }
});
