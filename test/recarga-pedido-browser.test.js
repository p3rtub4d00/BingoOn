const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
function fixture() {
    const values = new Map(); let nonce = 0;
    const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
    const scope = { window: {}, sessionStorage: storage, crypto: { randomUUID: () => 'pedido-local-recarga-' + ++nonce } };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public/admin/recarga-pedido.js'), 'utf8'), scope);
    return { values, create: () => scope.window.criarPedidoRecarga(storage) };
}
test('browser conserva o pedido para repetição e após recarga da página', () => {
    const h = fixture(), first = h.create(), id = first.obter('cambista-teste', 10);
    assert.equal(first.obter('cambista-teste', 10), id);
    const reload = h.create(); assert.equal(reload.pendente.cambistaId, 'cambista-teste');
    assert.equal(reload.obter('cambista-teste', 10), id);
    assert.throws(() => reload.obter('outro-cambista', 10), /sem confirmação/);
    assert.throws(() => reload.obter('cambista-teste', 20), /sem confirmação/);
    reload.concluir(); assert.notEqual(reload.obter('cambista-teste', 10), id);
});
test('armazenamento corrompido não transforma uma tentativa antiga em nova recarga', () => {
    const h = fixture(); h.values.set('pix_bingo_recarga_pendente_v1', 'json inválido');
    assert.throws(() => h.create().obter('teste', 10), /Confira o saldo/);
});

test('painel administrativo remove recarga e oferece comissão e limites', () => {
    const html=fs.readFileSync(path.join(__dirname,'..','public/admin/cambistas.html'),'utf8');
    assert.ok(!html.includes('form-add-creditos'));assert.ok(!html.includes('recarga-pedido.js'));assert.ok(html.includes('form-comissao'));
    const js=fs.readFileSync(path.join(__dirname,'..','public/admin/cambistas.js'),'utf8');
    assert.ok(js.includes('/admin/api/cambistas/limite'));assert.ok(!js.includes('adicionar-creditos'));
});
