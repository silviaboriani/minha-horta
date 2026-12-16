'use strict';

// =====================================================================
//  Minha Horta — Limpar plantio: tira plantas dos canteiros (o desenho fica)
// =====================================================================

const opcoesLimpar = { escopo: 'horta', oque: 'tudo', flores: false, perenes: true, estufa: true };

// As bandejas que sairiam junto (só na horta toda, com "Limpar também a estufa")
const bandejasParaLimpar = () => (opcoesLimpar.escopo === 'horta' && opcoesLimpar.estufa ? bandejasNaEstufa() : []);
// Tira as bandejas da estufa (o registro da semeadura fica no Diário, com a data de fim)
function fecharBandejas(lista) { const hoje = hojeISO(); for (const r of lista) r.fim = hoje; }

// Quais plantios sairiam com as opções atuais: [{ z, entrada }]
function plantiosParaLimpar() {
  const zonas = opcoesLimpar.escopo === 'zona' && zonaPorId(zonaAtiva)
    ? [zonaPorId(zonaAtiva)]
    : estado.zonas.filter(z => TIPOS_PLANTAVEIS.includes(z.tipo));
  const res = [];
  for (const z of zonas) {
    for (const entrada of z.plantas || []) {
      const p = plantaPorId(idDaEntrada(entrada) || '');
      if (opcoesLimpar.perenes && p && p.perene) continue;
      if (opcoesLimpar.oque === 'sugeridas' && z.origem?.[entrada] !== 'plano') continue;
      res.push({ z, entrada });
    }
  }
  return res;
}

function abrirLimpar(escopo) {
  opcoesLimpar.escopo = escopo === 'zona' && zonaPorId(zonaAtiva) ? 'zona' : 'horta';
  $('modalGeral').classList.remove('oculto');
  renderLimpar();
}

function renderLimpar() {
  const z = zonaPorId(zonaAtiva);
  const lista = plantiosParaLimpar();
  const canteiros = new Set(lista.map(x => x.z.id)).size, bandejas = bandejasParaLimpar().length;
  const radio = (nome, valor, texto) =>
    `<label class="check"><input type="radio" name="${nome}" data-limpar-op="${nome}" value="${valor}" ${opcoesLimpar[nome] === valor ? 'checked' : ''}> ${texto}</label>`;
  $('modalGeralCaixa').innerHTML = `
    <button class="fechar" data-limpar="fechar" title="Fechar">×</button>
    <h3>🧹 Limpar plantio</h3>
    <p class="nota">O desenho, o catálogo e o diário ficam. Dá para desfazer (↶).</p>
    <div class="grupo-op"><div class="rotulo">Onde</div>
      ${radio('escopo', 'horta', 'Na horta toda')}
      ${z ? radio('escopo', 'zona', `Só em ${escapar(z.nome)}`) : ''}
    </div>
    <div class="grupo-op"><div class="rotulo">O quê</div>
      ${radio('oque', 'tudo', 'Todas as plantas')}
      ${radio('oque', 'sugeridas', 'Só as que vieram do ✨ Sugerir plano <span class="nota">(marcadas a partir de hoje)</span>')}
    </div>
    <div class="grupo-op">
      <label class="check"><input type="checkbox" data-limpar-check="perenes" ${opcoesLimpar.perenes ? 'checked' : ''}> Manter as perenes</label>
      ${opcoesLimpar.escopo === 'horta' ? `<label class="check"><input type="checkbox" data-limpar-check="estufa" ${opcoesLimpar.estufa ? 'checked' : ''}> Limpar também a estufa</label>` : ''}
    </div>
    <div class="resumo-limpar ${lista.length || bandejas ? '' : 'vazio'}">${bandejas ? `<div>Estufa: <b>${bandejas} ${plural(bandejas, 'bandeja', 'bandejas')}</b></div>` : ''}${lista.length
      ? `Vai tirar <b>${lista.length} ${plural(lista.length, 'plantio', 'plantios')}</b> de <b>${canteiros} ${plural(canteiros, 'canteiro', 'canteiros')}</b>: ${[...new Set(lista.map(x => nomePlanta(x.entrada)))].slice(0, 12).join(', ')}${lista.length > 12 ? '…' : ''}.`
      : bandejas ? '' : 'Nada para tirar com essas opções.'}</div>
    <div class="acoes-plano">
      <button class="perigo-cheio" data-limpar="ok" ${lista.length || bandejas ? '' : 'disabled'}>🧹 Limpar</button>
      <button data-limpar="fechar">Cancelar</button>
    </div>`;
}

function executarLimpar() {
  const lista = plantiosParaLimpar(), bandejas = bandejasParaLimpar();
  if (!lista.length && !bandejas.length) return;
  registrar();
  fecharBandejas(bandejas);
  for (const { z, entrada } of lista) {
    z.plantas = z.plantas.filter(t => t !== entrada);
    for (const k of ['qtd', 'plantio', 'pos', 'origem', 'comeco', 'compra']) if (z[k]) delete z[k][entrada];
  }
  posicionando = null;
  $('modalGeral').classList.add('oculto');
  mudou();
  avisarOk(`🧹 ${[lista.length ? `${lista.length} ${plural(lista.length, 'plantio', 'plantios')}` : '', bandejas.length ? `${bandejas.length} ${plural(bandejas.length, 'bandeja', 'bandejas')}` : ''].filter(Boolean).join(' e ')} ${lista.length ? (lista.length + bandejas.length === 1 ? 'removido' : 'removidos') : (bandejas.length === 1 ? 'removida' : 'removidas')}. ↶ desfaz.`);
}

// Botão da aba Estufa: tira todas as bandejas (pergunta antes)
async function limparEstufa() {
  const lista = bandejasNaEstufa();
  if (!lista.length) return;
  if (!(await perguntar({ titulo: '🧹 Limpar estufa?', texto: `Tira ${lista.length} ${plural(lista.length, 'bandeja', 'bandejas')}. A semeadura fica no Diário. ↶ desfaz.`, ok: '🧹 Limpar', perigo: true }))) return;
  registrar();
  fecharBandejas(lista);
  mudou();
  avisarOk(`🧹 Estufa limpa. ↶ desfaz.`);
}

function montarLimpar() {
  const modal = $('modalGeral');
  modal.addEventListener('click', ev => {
    const a = ev.target.closest('[data-limpar]')?.dataset.limpar;
    if (a === 'fechar') modal.classList.add('oculto');
    if (a === 'ok') executarLimpar();
  });
  modal.addEventListener('change', ev => {
    const op = ev.target.dataset.limparOp, ch = ev.target.dataset.limparCheck;
    if (op) { opcoesLimpar[op] = ev.target.value; renderLimpar(); }
    if (ch) { opcoesLimpar[ch] = ev.target.checked; renderLimpar(); }
  });
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-abrir-limpar]');
    if (b) abrirLimpar(b.dataset.abrirLimpar);
    if (ev.target.closest('[data-limpar-estufa]')) limparEstufa();
  });
}
