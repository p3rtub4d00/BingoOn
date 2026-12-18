document.addEventListener('DOMContentLoaded', () => {
    console.log("Página de Gestão de Comissões carregada.");

    const tabelaCorpo = document.getElementById('tabela-comissoes-corpo');
    const totalPendenteEl = document.getElementById('total-comissoes-pendentes');
    const paginador = window.criarPaginacaoAdmin('comissoes', carregarComissoes);

    // Função para formatar BRL
    function formatarBRL(valor) {
        const numero = parseFloat(valor);
        if (isNaN(numero)) return 'R$ 0,00';
        return numero.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }

    document.addEventListener('comissoesLoteAtualizado', carregarComissoes);
    // Função para buscar dados
    async function carregarComissoes() {
        if (!tabelaCorpo || !totalPendenteEl) {
            console.error("Elementos da tabela ou resumo não encontrados!");
            return;
        }
        
        paginador.setCarregando(true);
        tabelaCorpo.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 20px;">Carregando dados...</td></tr>`;

        try {
            const response = await fetch('/admin/api/comissoes?pagina=' + paginador.pagina, {
                headers: { 'Accept': 'application/json' }
            });

            if (!response.ok) {
                 let errorMsg = `Erro ${response.status}`;
                 try { const errorData = await response.json(); errorMsg = errorData.message || errorMsg; } catch(e){}
                 if(response.status === 403) { 
                      alert("Sua sessão expirou. Faça login novamente.");
                      window.location.href = '/admin/login.html';
                      return;
                 }
                 throw new Error(errorMsg);
            }
            
            const data = await response.json();
            
            if (data.success) {
                // Preenche o resumo
                totalPendenteEl.textContent = formatarBRL(data.totalPendente);
                document.getElementById('total-repasses-pendentes').textContent = formatarBRL(data.totalRepasse);
                // Preenche a tabela
                preencherTabela(data.comissoes);
                paginador.atualizar(data.paginacao);
            } else {
                throw new Error(data.message || "Erro ao buscar dados.");
            }

        } catch (error) {
            console.error("Falha ao carregar comissões:", error);
            paginador.falhou();
            tabelaCorpo.innerHTML = `<tr><td colspan="9" style="text-align: center; color: red; padding: 20px;">Erro ao carregar comissões: ${error.message}</td></tr>`;
        } finally {
            paginador.setCarregando(false);
        }
    }

    // Função para preencher a tabela com os dados
    function preencherTabela(comissoes) {
        tabelaCorpo.innerHTML = ''; // Limpa "Carregando..."
        if (!comissoes || comissoes.length === 0) {
            tabelaCorpo.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 20px;">Nenhuma comissão registrada.</td></tr>`;
            return;
        }
        
        comissoes.forEach(c => {
            const linha = document.createElement('tr');
            const statusClasse = c.status_pagamento === 'pendente' ? 'status-pendente' : 'status-pago';
            
            linha.innerHTML = `
                <td class="col-data">${c.data_formatada || '--'}</td>
                <td class="col-nome">${c.cambista_usuario.replace(/</g, "&lt;")}</td>
                <td class="col-nome">${c.nome_jogador.replace(/</g, "&lt;")}</td>
                <td class="col-valor">${formatarBRL(c.valor_venda)}</td>
                <td class="col-valor">${formatarBRL(c.valor_comissao)} (${c.percentual ?? 30}%)</td><td>${c.origem === 'manual' ? 'Manual' : 'Online'}</td><td>${c.origem === 'manual' ? formatarBRL(c.repasse) : '—'}</td>
                <td class="col-status">
                    <span class="status-pagamento ${statusClasse}">
                        ${c.origem === 'manual' ? (c.status_pagamento === 'retida' ? 'Comissão recebida no modelo anterior' : 'Comissão ' + c.status_pagamento) + ' / repasse ' + c.status_repasse : c.status_pagamento}
                        ${c.recebido_pagamento_id ? '<br>Pix: ' + String(c.recebido_pagamento_id).replace(/</g,'&lt;') : ''}
                    </span>
                </td>
                <td class="col-acao">
                    ${c.origem === 'manual'
                        ? (c.status_repasse === 'pendente' && c.pix_repasse_id ? `<span>Pix aberto</span><button class="btn-cancelar-pix" data-id="${c.pix_repasse_id}">Cancelar Pix para acerto manual</button>` : c.status_repasse === 'pendente' ? `<button class="btn-receber btn-comprar btn-comprar-azul" data-id="${c.id}">Confirmar repasse recebido</button>` : 'Repasse recebido')
                        : (c.status_pagamento === 'pendente' ? `<button class="btn-pagar" data-id="${c.id}">Marcar como Pago</button>` : 'Pago')}

                </td>
            `;
            tabelaCorpo.appendChild(linha);
        });
    }

    // Função para marcar uma comissão como paga
    async function marcarComoPago(id, botao) {
        if (botao.disabled) return;
        botao.disabled = true;
        botao.textContent = 'Aguarde...';

        try {
            const response = await fetch(botao.classList.contains('btn-receber') ? '/admin/api/cambistas/receber-repasse' : '/admin/api/comissao/pagar', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                body: JSON.stringify({ id: id })
            });

            const result = await response.json();

            if (response.ok && result.success) {
                if (result.jaPaga) alert(result.message);
                // Atualiza a UI na linha específica
                const linha = botao.closest('tr');
                if (linha) {
                    const statusEl = linha.querySelector('.status-pagamento');
                    if (statusEl) {
                        statusEl.textContent = 'Pago';
                        statusEl.classList.remove('status-pendente');
                        statusEl.classList.add('status-pago');
                    }
                    botao.textContent = 'Pago';
                    botao.classList.remove('btn-pagar');
                    botao.classList.add('btn-pago');
                }
                // Recarrega os dados para atualizar o total pendente
                await carregarComissoes();
            } else {
                throw new Error(result.message || "Erro ao atualizar status");
            }

        } catch (error) {
            console.error("Erro ao marcar como pago:", error);
            alert(`Erro ao salvar: ${error.message}`);
            botao.disabled = false;
            botao.textContent = botao.classList.contains('btn-receber') ? 'Confirmar repasse recebido' : 'Marcar como Pago';
        }
    }

    // Delegação de evento na tabela
    tabelaCorpo.addEventListener('click', async (event) => {
        if (event.target.classList.contains('btn-cancelar-pix')) {
            if (!confirm('Cancelar a cobrança Pix inteira vinculada a esta venda? As vendas só serão liberadas para acerto manual após a confirmação do cancelamento.')) return;
            const btn=event.target;btn.disabled=true;
            try {
                const r=await fetch('/admin/api/cambistas/cancelar-pix-repasse',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:btn.dataset.id})});
                const d=await r.json();if(!r.ok||!d.success)throw Error(d.message||'Não foi possível cancelar o Pix.');
                alert(d.cobranca.estado==='pago'?'O Pix já foi pago. Os repasses foram confirmados automaticamente.':'Pix cancelado. Confira o dinheiro recebido antes da baixa manual.');
                await carregarComissoes();
            }catch(e){alert(e.message);btn.disabled=false;}
            return;
        }
        if ((event.target.classList.contains('btn-pagar') || event.target.classList.contains('btn-receber')) && !event.target.disabled) {
            const id = event.target.dataset.id;
            if (id) {
                if (confirm(event.target.classList.contains('btn-receber') ? 'Você já recebeu integralmente este repasse do cambista? Confirme somente após conferir o dinheiro.' : `Confirmar pagamento para a comissão ID #${id}?`)) {
                    marcarComoPago(id, event.target);
                }
            }
        }
    });

    // Carrega o relatório ao iniciar a página
    carregarComissoes();
});

