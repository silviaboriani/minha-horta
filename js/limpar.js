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
    <h3>🧹 Limpar ${opcoesLimpar.escopo === 'zona' && z ? escapar(z.nome) : 'a horta toda'}</h3>
    <p class="nota">Essa ação é para limpar as plantações — o desenho da horta fica como está.${opcoesLimpar.escopo === 'horta' ? '<br>Quer limpar só um canteiro? Selecione-o e use 🧹 Limpar este canteiro.' : ''}</p>
    <div class="grupo-op"><div class="rotulo">Plantas</div>
      ${radio('oque', 'tudo', 'Todas')}
      ${radio('oque', 'sugeridas', 'Só as do <i class="ico-sug" aria-hidden="true"></i> Sugerir')}
    </div>
    <div class="grupo-op"><div class="rotulo">Opções</div>
      <label class="check"><input type="checkbox" data-limpar-check="perenes" ${opcoesLimpar.perenes ? 'checked' : ''}> Manter as perenes</label>
      ${opcoesLimpar.escopo === 'horta' ? `<label class="check"><input type="checkbox" data-limpar-check="estufa" ${opcoesLimpar.estufa ? 'checked' : ''}> Limpar também a estufa</label>` : ''}
    </div>
    <div class="resumo-limpar ${lista.length || bandejas ? '' : 'vazio'}">${lista.length
      ? `<div>🌱 Sai: ${lista.length} ${plural(lista.length, 'plantio', 'plantios')}${opcoesLimpar.escopo === 'horta' ? ` em ${canteiros} ${plural(canteiros, 'canteiro', 'canteiros')}` : ''}</div>` : ''}${bandejas
      ? `<div>🪴 Sai: ${bandejas} ${plural(bandejas, 'bandeja', 'bandejas')} da estufa</div>` : ''}${lista.length || bandejas ? '' : 'Nada para tirar.'}</div>
    <div class="acoes-plano">
      <button class="perigo-cheio" data-limpar="ok" ${lista.length || bandejas ? '' : 'disabled'}>🧹 Limpar</button>
      <button data-limpar="fechar">Cancelar</button>
    </div>`;
}

// Tira um plantio do canteiro (o desenho fica)
function tirarPlantio(z, entrada) {
  z.plantas = (z.plantas || []).filter(t => t !== entrada);
  for (const k of ['qtd', 'plantio', 'pos', 'origem', 'comeco', 'compra', 'viaEstufa']) if (z[k]) delete z[k][entrada];
}

function executarLimpar() {
  const lista = plantiosParaLimpar(), bandejas = bandejasParaLimpar();
  if (!lista.length && !bandejas.length) return;
  registrar();
  fecharBandejas(bandejas);
  for (const { z, entrada } of lista) tirarPlantio(z, entrada);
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

// Botão "Limpar planejados" da Estufa (mês 1–12): tira os planejados à mão; os do ✨ Sugerir só se marcar (saem dos canteiros)
async function limparPlanejados(mes) {
  const mao = planejadasNoMes(estado.semearPlanejado, mes), pran = daPrancheta(mes);   // os seus: sem canteiro e os que você pôs num canteiro pela 📋
  const sug = planoDoMes(mes, bandejasNaEstufa()).semear.flatMap(g => g.falta).filter(x => x.z.origem?.[x.e.entrada] === 'plano');   // só os que o ✨ pôs (os postos à mão no canteiro ficam)
  const meus = mao.length + pran.length;
  if (!meus && !sug.length) return;
  const nomeMes = MESES[mes - 1].toLowerCase();
  const v = await perguntar({ titulo: `🧹 Limpar planejados de ${nomeMes}?`, ok: '🧹 Limpar', perigo: true,
    texto: meus ? `Sai: ${meus} ${plural(meus, 'planejado', 'planejados')} por você. ↶ desfaz.` : 'Nada planejado por você neste mês. ↶ desfaz.',
    corpo: sug.length ? `<label class="lp-sug"><input type="checkbox" data-lp-sug> Também os do <i class="ico-sug" aria-hidden="true"></i> Sugerir (${sug.length}) — saem dos canteiros</label>` : '',
    ler: box => ({ sug: !!box.querySelector('[data-lp-sug]')?.checked }) });
  if (!v || (!meus && !v.sug)) return;
  registrar();
  estado.semearPlanejado = (estado.semearPlanejado || []).filter(s => s.mes !== mes);
  for (const x of pran) tirarPlantio(x.z, x.e.entrada);
  if (v.sug) for (const x of sug) tirarPlantio(x.z, x.e.entrada);
  mudou();
  const n = meus + (v.sug ? sug.length : 0);
  avisarOk(`🧹 ${n} ${plural(n, 'planejado removido', 'planejados removidos')}. ↶ desfaz.`);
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
    const lp = ev.target.closest('[data-limpar-planejados]');
    if (lp) limparPlanejados(Number(lp.dataset.limparPlanejados));
  });
}
