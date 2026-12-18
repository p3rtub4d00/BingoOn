document.addEventListener('DOMContentLoaded', () => {

    // Seletores (Baseado no seu arquivo 100% funcional)
    const welcomeEl = document.getElementById('cambista-welcome');
    const saldoEl = document.getElementById('cambista-saldo');
    const formGerar = document.getElementById('form-gerar-cartelas-cambista');
    const nomeInput = document.getElementById('manual-nome');
    const telefoneInput = document.getElementById('manual-telefone');
    const quantidadeInput = document.getElementById('quantidade-manual');
    const custoVendaEl = document.getElementById('custo-venda');
    const btnGerar = document.getElementById('btn-gerar-manual');
    const vendaStatusEl = document.getElementById('venda-status');
    const previewContainer = document.getElementById('cartelas-preview-container');
    const avisoImpressao = document.getElementById('aviso-impressao');
    const btnImprimir = document.getElementById('btn-imprimir');

    // Seletores do sistema de Afiliado (do seu HTML)
    const comissaoPendenteEl = document.getElementById('cambista-comissao-pendente');
    const linkAfiliadoInput = document.getElementById('cambista-link');
    const btnCopiarLink = document.getElementById('btn-copiar-link');
    const tabelaComissoesCorpo = document.getElementById('tabela-comissoes-corpo');

    const btnVenderQr = document.getElementById('btn-vender-qr');
    const vendaQr = document.getElementById('venda-qr');
    const qrImagem = document.getElementById('cambista-qr');
    const qrStatus = document.getElementById('cambista-qr-status');
    let linkCompra = '';
    function fecharQr() {
        vendaQr.hidden = true;
        btnVenderQr.setAttribute('aria-expanded', 'false');
        btnVenderQr.focus();
    }
    document.getElementById('btn-fechar-qr').addEventListener('click', fecharQr);
    btnVenderQr.addEventListener('click', () => {
        if (!linkCompra) return;
        vendaQr.hidden = false;
        btnVenderQr.setAttribute('aria-expanded', 'true');
        qrImagem.hidden = true;
        qrStatus.textContent = 'Carregando QR Code...';
        qrImagem.onload = () => { qrImagem.hidden = false; qrStatus.textContent = ''; };
        qrImagem.onerror = () => { qrImagem.hidden = true; qrStatus.textContent = 'Não foi possível carregar o QR Code. Tente novamente ou compartilhe seu link de compra.'; };
        qrImagem.src = 'https://api.qrserver.com/v1/create-qr-code/?size=640x640&margin=24&data=' + encodeURIComponent(linkCompra);
        vendaQr.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    let chaveVendaPendente = '';
    const escapar = valor => String(valor ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    let precoPorCartela = 5.00; // Valor padrão, será atualizado

    // Função para formatar BRL
    function formatarBRL(valor) {
        const numero = parseFloat(valor);
        if (isNaN(numero)) return 'R$ 0,00';
        return numero.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }

    // Função para exibir mensagens de status
    function mostrarStatus(elemento, mensagem, sucesso = true) {
        if (!elemento) return; // Adicionado verificação de segurança
        elemento.textContent = mensagem;
        elemento.className = sucesso ? 'status-message status-success' : 'status-message status-error';
        elemento.style.display = 'block';
        setTimeout(() => { elemento.style.display = 'none'; }, 5000);
    }

    let ofertaAtual = null;
    // 1. Carregar Status do Cambista (Saldo e Nome)
    async function carregarStatus() {
        ofertaAtual = null;
        try {
            const response = await fetch('/cambista/meu-status');
            if (!response.ok) {
                if(response.status === 403) { window.location.href = '/cambista/login.html'; }
                throw new Error('Falha ao carregar dados.');
            }
            const data = await response.json();

            if (data.success) {
                welcomeEl.textContent = `Bem-vindo, ${data.usuario}!`;
                saldoEl.textContent = formatarBRL(data.repassePendente);
                chaveVendaPendente = 'venda-cambista-pendente:' + data.usuario;
                const pendente = JSON.parse(localStorage.getItem(chaveVendaPendente) || 'null');
                if (pendente) {
                    nomeInput.value = pendente.body.nome; telefoneInput.value = pendente.body.telefone; quantidadeInput.value = pendente.body.quantidade;
                    mostrarStatus(vendaStatusEl, 'Há uma venda sem resposta confirmada. Clique em Gerar e Vender para recuperar a mesma venda antes de iniciar outra.', false);
                }
                document.getElementById('percentual-comissao').textContent = data.percentualComissao + '% de comissão';
                const legado = document.getElementById('credito-legado');
                legado.hidden = !(data.saldoLegado > 0);
                legado.textContent = 'Crédito do modelo anterior: ' + formatarBRL(data.saldoLegado) + '. Solicite a conferência e o acerto separado à administração.';
                document.getElementById('limite-repasse').textContent = data.limiteRepasse > 0 ? 'Limite de repasse pendente: ' + formatarBRL(data.limiteRepasse) : 'Limite de repasse: sem limite definido.';
                ofertaAtual = data.oferta;
                precoPorCartela = parseFloat(data.precoCartela || '5.00'); // Pega o preço da cartela
                atualizarCustoVenda(); // Atualiza o custo
                
                // Lógica para exibir o link de afiliado
                if (linkAfiliadoInput) {
                    // Monta o link de afiliado
                    const urlCompra = new URL('/index.html', window.location.origin);
                    urlCompra.searchParams.set('ref', data.usuario);
                    linkCompra = urlCompra.href;
                    linkAfiliadoInput.value = linkCompra;
                    btnVenderQr.disabled = !data.usuario;
                }

            } else {
                throw new Error(data.message);
            }
        } catch (err) {
            welcomeEl.textContent = "Erro ao carregar";
            saldoEl.textContent = "R$ --,--";
        }
    }

    // 2. Atualizar custo da venda
    function atualizarCustoVenda() {
        if (!quantidadeInput || !custoVendaEl) return; // Adicionado verificação
        const qtd = parseInt(quantidadeInput.value) || 0;
        const custo = qtd * precoPorCartela;
        custoVendaEl.textContent = `Custo total desta venda: ${formatarBRL(custo)}`;
    }
    if (quantidadeInput) quantidadeInput.addEventListener('input', atualizarCustoVenda);

    // 3. Listener do formulário "Gerar Venda" (Venda Física)
    if (formGerar) {
        formGerar.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (btnGerar.disabled) return;
            let nome = nomeInput.value.trim();
            let telefone = telefoneInput.value.trim();
            let quantidade = Number(quantidadeInput.value);

            if (!nome || !quantidade || quantidade < 1) {
                mostrarStatus(vendaStatusEl, 'Preencha o nome do jogador e a quantidade.', false);
                return;
            }


            btnGerar.disabled = true;
            btnGerar.textContent = 'Gerando...';
            previewContainer.innerHTML = ''; 
            avisoImpressao.textContent = 'Gerando cartelas...';
            avisoImpressao.style.display = 'block'; 
            btnImprimir.style.display = 'none';

            try {
                await carregarStatus();
                if (!ofertaAtual) throw new Error('Atualize o painel para consultar os prêmios.');
                let pedido = JSON.parse(localStorage.getItem(chaveVendaPendente) || 'null');
                if (!pedido && !confirm(`Linha: ${ofertaAtual.linha > 0 ? formatarBRL(ofertaAtual.linha) : 'não disponível'}. Cartela cheia: ${formatarBRL(ofertaAtual.cheia)}. Preço por cartela: ${formatarBRL(ofertaAtual.preco)}. Participantes virtuais controlados pelo sistema podem disputar a cartela cheia e a linha, salvo reserva da linha aos jogadores reais. Vale horizontal, vertical ou uma das duas diagonais. Informe ao comprador. Confirmar venda?`)) return;
                if (!pedido) {
                    pedido = { id: crypto.randomUUID(), body: { nome, telefone, quantidade, oferta: ofertaAtual } };
                    localStorage.setItem(chaveVendaPendente, JSON.stringify(pedido));
                } else {
                    nome = pedido.body.nome; telefone = pedido.body.telefone; quantidade = pedido.body.quantidade;
                }
                const response = await fetch('/cambista/gerar-cartelas', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'Idempotency-Key': pedido.id },
                    body: JSON.stringify(pedido.body),
                });

                const data = await response.json();

                if (response.ok && data.success) {
                    // Sucesso!
                    localStorage.removeItem(chaveVendaPendente);
                    mostrarStatus(vendaStatusEl, 'Venda #' + data.vendaId + (data.jaRegistrada ? ' recuperada.' : ' registrada.') + ' Comissão: ' + formatarBRL(data.comissao) + '. A repassar: ' + formatarBRL(data.repasse) + '.', true);
                    formGerar.reset(); 
                    await carregarStatus();
                    await carregarComissoes();

                    // Renderiza as cartelas para impressão
                    data.cartelas.forEach(cartelaObj => {
                        previewContainer.appendChild(criarVisualCartela(cartelaObj, nome));
                    });
                    avisoImpressao.style.display = 'none';
                    btnImprimir.style.display = 'block';

                } else {
                    if ([400,403].includes(response.status)) localStorage.removeItem(chaveVendaPendente);
                    throw new Error(data.message || 'Erro desconhecido.');
                }
            } catch (error) {
                mostrarStatus(vendaStatusEl, error.message + ' Se a resposta ficou incerta, clique novamente para recuperar a mesma venda; não será registrada outra.', false);
                avisoImpressao.textContent = `Erro: ${error.message}`;
            } finally {
                btnGerar.disabled = false;
                btnGerar.textContent = 'Gerar e Vender';
            }
        });
    }

    // 4. Funções de Impressão (copiadas do painel.js)
    if (btnImprimir) btnImprimir.addEventListener('click', () => { window.print(); });

    // ==================================================
    // --- INÍCIO DA MODIFICAÇÃO (MENSAGEM NA CARTELA) ---
    // ==================================================
    function criarVisualCartela(cartelaObj, nomeJogador) {
        const divCartela = document.createElement('div'); divCartela.classList.add('mini-cartela');
        const header = document.createElement('div'); header.classList.add('mini-cartela-header');
        header.innerHTML = `
            <span class="nome-jogador">${escapar(nomeJogador || '')}</span>
            <span>Sorteio: #${cartelaObj?.s_id || '?'}</span>
            <span>ID: ${cartelaObj?.c_id || '?'}</span>
        `;
        divCartela.appendChild(header);
        const grid = document.createElement('div'); grid.classList.add('mini-cartela-grid');
        const matriz = cartelaObj?.data || [];
        for (let i = 0; i < 5; i++) {
            for (let j = 0; j < 5; j++) {
                const numDiv = document.createElement('div'); numDiv.classList.add('mini-cartela-num');
                const valor = matriz[i]?.[j]; // Acesso seguro
                if (valor === 'FREE') { numDiv.textContent = 'FREE'; numDiv.classList.add('free'); }
                else { numDiv.textContent = valor || '?'; }
                grid.appendChild(numDiv);
            }
        }
        divCartela.appendChild(grid);
        
        // ADICIONADO O RODAPÉ COM A MENSAGEM
        const footer = document.createElement('div');
        footer.classList.add('mini-cartela-footer');
        footer.innerHTML = `
            <p><strong>Atenção:</strong> Em caso de prêmio (Linha ou Cheia), entre em contato pelo <strong>WhatsApp (69) 99969-5779</strong> para resgatar. O pagamento do prêmio será realizado em até 24 horas após a comunicação ao atendimento, mediante conferência.</p>
        `;
        divCartela.appendChild(footer);
        
        if (cartelaObj?.premio_linha !== undefined) { const premios = document.createElement('p'); premios.textContent = `Linha: ${cartelaObj.premio_linha > 0 ? formatarBRL(cartelaObj.premio_linha) : 'não disponível'} • Cheia: ${formatarBRL(cartelaObj.premio_cheia)}`; divCartela.appendChild(premios); }
        return divCartela;
    }
    // ==================================================
    // --- FIM DA MODIFICAÇÃO ---
    // ==================================================


    // ==================================================
    // --- INÍCIO DA MODIFICAÇÃO (FUNÇÕES DE AFILIADO) ---
    // ==================================================

    // 5. Botão de Copiar Link
    if (btnCopiarLink) {
        btnCopiarLink.addEventListener('click', () => {
            if (!linkAfiliadoInput) return; // Adicionado verificação
            linkAfiliadoInput.select();
            try {
                navigator.clipboard.writeText(linkAfiliadoInput.value);
                btnCopiarLink.textContent = "Copiado!";
                setTimeout(() => { btnCopiarLink.textContent = "Copiar"; }, 2000);
            } catch (err) {
                alert('Erro ao copiar. Selecione manualmente.');
            }
        });
    }

    // 6. Carregar Comissões Online
    async function carregarComissoes() {
        if (!tabelaComissoesCorpo || !comissaoPendenteEl) return;

        try {
            const response = await fetch('/cambista/minhas-comissoes');
            if (!response.ok) throw new Error('Falha ao carregar comissões.');
            const data = await response.json();

            if (data.success) {
                // ==================================================
                // --- CORREÇÃO (Voltando para a lógica antiga do seu server) ---
                // ==================================================
                // Atualiza o total pendente (lendo data.totalPendente)
                comissaoPendenteEl.textContent = formatarBRL(data.totalPendente);
                saldoEl.textContent = formatarBRL(data.repassePendente);
                document.getElementById('total-vendido').textContent = formatarBRL(data.totalVendido);
                document.getElementById('total-comissao').textContent = formatarBRL(data.totalComissao);
                document.getElementById('total-comissao-recebida').textContent = formatarBRL(data.totalComissaoRecebida);
                // ==================================================

                // Preenche a tabela
                tabelaComissoesCorpo.innerHTML = ''; // Limpa "Carregando..."
                if (data.comissoes && data.comissoes.length > 0) {
                    data.comissoes.forEach(c => {
                        const statusClasse = c.status_pagamento === 'pendente' ? 'status-pendente' : 'status-pago';
                        const linha = document.createElement('tr');
                        
                        // ==================================================
                        // --- CORREÇÃO (Voltando para a lógica antiga do seu server) ---
                        // ==================================================
                        linha.innerHTML = `
                            <td>${c.origem === 'manual' && c.status_repasse === 'pendente' && !c.pix_repasse_id
                                ? `<input type="checkbox" data-repasse-id="${escapar(c.id || c._id)}" data-centavos="${Math.round(c.repasse * 100)}" aria-label="Selecionar repasse de ${escapar(c.nome_jogador)}">`
                                : (c.pix_repasse_id && c.status_repasse === 'pendente' ? 'Pix aberto' : '—')}</td>
                            <td class="col-data">${escapar(c.data_formatada)}</td>
                            <td class="col-nome">${escapar(c.nome_jogador)}</td>
                            <td class="col-valor">${formatarBRL(c.valor_venda)}</td>
                            <td class="col-valor" style="font-weight:bold; color:var(--color-pix-green);">${formatarBRL(c.valor_comissao)} (${c.percentual ?? 30}%)</td><td>${c.origem === 'manual' ? 'Manual' : 'Online'}</td><td>${c.origem === 'manual' ? formatarBRL(c.repasse) : '—'}</td>
                            <td class="col-status"><span class="status-pagamento ${statusClasse}">${escapar(c.origem === 'manual' ? (c.status_pagamento === 'retida' ? 'Comissão recebida no modelo anterior' : 'Comissão ' + c.status_pagamento) + ' · repasse ' + c.status_repasse : c.status_pagamento)}${c.recebido_pagamento_id ? '<br>Pix: ' + escapar(c.recebido_pagamento_id) : ''}</span></td>
                        `;
                        // ==================================================
                        
                        tabelaComissoesCorpo.appendChild(linha);
                    });
                } else {
                    tabelaComissoesCorpo.innerHTML = `<tr><td colspan="8" style="text-align: center;">Nenhuma comissão registrada.</td></tr>`;
                }
                document.dispatchEvent(new CustomEvent('repassesAtualizados'));
            } else {
                throw new Error(data.message);
            }
        } catch (err) {
            tabelaComissoesCorpo.innerHTML = `<tr><td colspan="8" style="text-align: center; color: red;">${escapar(err.message)}</td></tr>`;
            comissaoPendenteEl.textContent = "Erro";
        }
    }
    // ==================================================
    // --- FIM DA MODIFICAÇÃO (FUNÇÕES DE AFILIADO) ---
    // ==================================================

    document.addEventListener('repassePixAtualizado', () => { carregarStatus(); carregarComissoes(); });
    // Carrega tudo ao iniciar
    carregarStatus();
    carregarComissoes(); // <-- CHAMA A NOVA FUNÇÃO
});

