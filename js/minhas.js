'use strict';

// =====================================================================
//  Minha Horta — aba "Minhas Plantas": o que está plantado, mês a mês
//  Por canteiro ou por planta. Cada planta abre um quadro com foto,
//  informações, "começo com semente ou muda" e um checklist do que fazer.
//  Marcar um passo registra no Diário (desmarcar tira o registro).
//  No fim, o cartão "Começar na bandeja" (mudas semeadas em casa).
// =====================================================================

let vistaMinhas = (() => { try { return localStorage.getItem('horta.vistaMinhas') === 'planta' ? 'planta' : 'canteiro'; } catch { return 'canteiro'; } })();
const abertasMinhas = new Set();   // plantas com o quadro aberto ("zonaId|entrada")

// ---------------------------------------------------------------------
//  Lógica (puras sobre os dados)
// ---------------------------------------------------------------------

// Dá para escolher entre sementes e muda comprada? Nas de muda e "tanto faz", e nas de semear direto que se acham em muda
// (folhas, ervas, frutos e flores: calêndula, rúcula, abóbora…). Não: raízes (cenoura, rabanete), feijões, milho e grãos,
// que não aguentam o transplante, nem alho, batata, estacas (que já são "mudas").
const CATS_MUDA_DO_DIRETO = ['folhas', 'ervas', 'frutos', 'flores'];
const aceitaMuda = p => !!p && (p.forma === 'muda' || p.forma === 'ambos' || (p.forma === 'direto' && CATS_MUDA_DO_DIRETO.includes(p.cat)));
// Como a planta começa neste canteiro: 'semente' (padrão) ou 'muda' (comprada)
const comecoDe = (z, entrada, p) => (z.comeco?.[entrada] === 'muda' && aceitaMuda(p) ? 'muda' : 'semente');
// Vai passar pela bandeja de mudas? (só quando começa com semente e a planta é de muda)
const vaiPraBandeja = (p, comeco) => !!p && cicloDe(p).bandeja && comeco !== 'muda';

// Os passos de uma plantação, com o mês de cada um (pura)
function passosDaPlanta(p, inicio, comeco) {
  const ci = cicloDe(p), muda = comeco === 'muda' && aceitaMuda(p), bandeja = vaiPraBandeja(p, comeco);
  const passos = [];
  if (muda) passos.push({ id: 'comprar', texto: 'Comprar as mudas', mes: inicio, tipo: 'nota' });
  else if (bandeja) passos.push({ id: 'semear', texto: 'Semear na bandeja', mes: mesSemear(p, inicio), tipo: 'semeadura' });
  const semeiaNoCanteiro = !muda && !bandeja && (p.forma === 'direto' || p.forma === 'ambos');
  passos.push({ id: 'plantar', texto: semeiaNoCanteiro ? 'Semear no canteiro' : 'Plantar no canteiro', mes: inicio, tipo: 'plantio' });
  if (p.tutor) passos.push({ id: 'tutor', texto: 'Colocar o tutor', mes: mesMais(inicio, 1), tipo: 'nota' });
  if (!ehFlor(p)) passos.push({ id: 'colher', texto: p.perene ? 'Colher (perene: o ano todo)' : 'Colher', mes: mesMais(inicio, ci.c0),
    ate: p.perene ? null : mesMais(inicio, ci.c1), tipo: 'colheita' });
  return passos;
}

// Em que fase a plantação está no mês m: 'bandeja', 'plantar', 'crescendo', 'colher', 'florindo' ou null (fora do canteiro)
function faseNoMes(p, inicio, comeco, m) {
  const st = statusNoMes(p, inicio, m);
  if (st) return statusVisto(p, st);
  return vaiPraBandeja(p, comeco) && (mesSemear(p, inicio) === m || emBandeja(p, inicio, m)) ? 'bandeja' : null;
}

// As etapas da planta, em ordem, para a linha de pontos (pura): bandeja/semear → plantar → crescer → colher (ou florir).
// O mês vai embaixo de cada etapa, menos em "crescer" (fica entre o plantar e o colher).
function etapasDaPlanta(p, inicio, comeco) {
  const ci = cicloDe(p), bandeja = vaiPraBandeja(p, comeco);
  const semeiaNoCanteiro = comeco !== 'muda' && !bandeja && (p.forma === 'direto' || p.forma === 'ambos');
  const etapas = [];
  if (bandeja) etapas.push({ id: 'bandeja', nome: 'bandeja', mes: mesSemear(p, inicio) });
  etapas.push({ id: 'plantar', nome: semeiaNoCanteiro ? 'semear' : 'plantar', mes: inicio });
  etapas.push({ id: 'crescendo', nome: 'crescer', mes: null });
  etapas.push({ id: 'colher', nome: ehFlor(p) ? 'florir' : 'colher', mes: mesMais(inicio, ci.c0) });
  return etapas;
}
// Começando com sementes, a bandeja já devia ter começado? (pura) Faltam menos meses até o plantio do que a muda leva
// para ficar pronta. Devolve { devia, novoInicio } — semeando no mês de hoje, a muda vai para o canteiro em novoInicio — ou null.
function atrasoBandeja(p, inicio, comeco, mesHoje) {
  if (!vaiPraBandeja(p, comeco)) return null;
  const meses = mesesBandeja(p), faltam = (inicio - mesHoje + 12) % 12;
  return faltam < meses ? { devia: mesSemear(p, inicio), novoInicio: mesMais(mesHoje, meses) } : null;
}
// Atrasada mesmo: sem a semeadura já marcada (no Diário) neste ciclo
function atrasoDaPlantacao(z, e, comeco) {
  const a = atrasoBandeja(e.p, e.inicio, comeco, new Date().getMonth() + 1);
  if (!a) return null;
  const passos = passosDaPlanta(e.p, e.inicio, comeco), primeiro = passos[0].mes;
  const feito = id => { const ps = passos.find(x => x.id === id); return ps && registroDoPasso(z, e.entrada, ps, undefined, undefined, primeiro); };
  return feito('semear') || feito('plantar') ? null : a;   // já semeou (ou já plantou): não está atrasada
}

// Em qual etapa a fase do mês cai (pura): 'florindo' conta como 'colher'
const etapaDaFase = (etapas, fase) => etapas.findIndex(x => x.id === (fase === 'florindo' ? 'colher' : fase));
function htmlEtapas(p, inicio, comeco, fase, atrasada = false) {
  const etapas = etapasDaPlanta(p, inicio, comeco), atual = etapaDaFase(etapas, fase);
  return `<div class="mp-etapas" style="--n:${etapas.length}">${etapas.map((x, i) =>
    `<span class="mp-etapa ${atrasada && x.id === 'bandeja' ? 'atrasada' : i < atual ? 'feita' : i === atual ? 'agora' : ''}"><span class="nome">${x.nome}</span><span class="ponto"></span><span class="mes">${x.mes ? MESES_CURTOS[x.mes - 1] : ''}</span></span>`).join('')}</div>`;
}

// Quando começa o ciclo de agora: 1º dia do mês antes do primeiro passo, no passado mais recente (pura)
function inicioDoCiclo(primeiroMes, hoje) {
  const ano = Number(hoje.slice(0, 4)), mes = mesMais(primeiroMes, -1);
  const iso = a => `${a}-${String(mes).padStart(2, '0')}-01`;
  return iso(ano) <= hoje ? iso(ano) : iso(ano - 1);
}
// O registro do Diário que marca este passo neste ciclo (o mais recente), ou null
function registroDoPasso(z, entrada, passo, diario = estado.diario, hoje = hojeISO(), primeiroMes = passo.mes) {
  const id = idDaEntrada(entrada), desde = inicioDoCiclo(primeiroMes, hoje);
  const daqui = r => r.zona === z.id && (r.entrada ? r.entrada === entrada : r.planta === id && entrada === id) && r.data >= desde && r.data <= hoje;
  const doPasso = r => (passo.tipo === 'nota' ? r.passo === passo.id : r.tipo === passo.tipo);
  return diario.filter(r => daqui(r) && doPasso(r)).sort((a, b) => b.data.localeCompare(a.data))[0] || null;
}

// Todas as plantações (canteiro + planta) com a fase no mês m
function plantacoes(m) {
  const an = analiseHorta(), lista = [];
  for (const z of zonasPlantaveis().sort(ordemNome)) {
    for (const e of an.entradasPorZona[z.id] || []) {
      if (!e.p) continue;
      const comeco = comecoDe(z, e.entrada, e.p);
      lista.push({ z, e, comeco, fase: faseNoMes(e.p, e.inicio, comeco, m) });
    }
  }
  return lista;
}

// ---------------------------------------------------------------------
//  Ações (eventos chamam estas)
// ---------------------------------------------------------------------

function trocarComeco(zonaId, entrada) {
  const z = zonaPorId(zonaId), p = plantaPorId(idDaEntrada(entrada));
  if (!z || !aceitaMuda(p)) return;
  registrar();
  z.comeco = z.comeco || {};
  if (comecoDe(z, entrada, p) === 'muda') delete z.comeco[entrada]; else z.comeco[entrada] = 'muda';
  const a = comecoDe(z, entrada, p) === 'semente' ? atrasoBandeja(p, inicioDe(z, entrada, p), 'semente', new Date().getMonth() + 1) : null;
  if (a) { z.plantio = z.plantio || {}; z.plantio[entrada] = a.novoInicio; }
  mudou();
  avisarOk(a ? `🌰 ${nomePlanta(entrada)}: devia ter sido semeado em ${MESES[a.devia - 1].toLowerCase()}. Semeando agora, vai para o canteiro em ${MESES[a.novoInicio - 1].toLowerCase()}.`
    : `${nomePlanta(entrada)}: ${comecoDe(z, entrada, p) === 'muda' ? '🌱 vou comprar as mudas' : '🌰 vou começar com sementes'}.`);
}
// "Começar agora": semeia neste mês e o plantio vai para quando a muda fica pronta
function comecarAgora(zonaId, entrada) {
  const z = zonaPorId(zonaId), p = plantaPorId(idDaEntrada(entrada));
  const a = z && p && atrasoBandeja(p, inicioDe(z, entrada, p), comecoDe(z, entrada, p), new Date().getMonth() + 1);
  if (!a) return;
  registrar();
  z.plantio = z.plantio || {}; z.plantio[entrada] = a.novoInicio;
  mudou();
  avisarOk(`🌰 ${nomePlanta(entrada)}: semeie agora; vai para o canteiro em ${MESES[a.novoInicio - 1].toLowerCase()}. (Ctrl+Z desfaz)`);
}

async function marcarPasso(zonaId, entrada, passoId) {
  const z = zonaPorId(zonaId), p = plantaPorId(idDaEntrada(entrada));
  if (!z || !p) return;
  const e = (analiseHorta().entradasPorZona[z.id] || []).find(x => x.entrada === entrada);
  const passos = passosDaPlanta(p, e ? e.inicio : inicioDe(z, entrada, p), comecoDe(z, entrada, p));
  const passo = passos.find(x => x.id === passoId);
  if (!passo) return;
  const r = registroDoPasso(z, entrada, passo, undefined, undefined, passos[0].mes);
  if (r && r.passo !== passo.id && !(await perguntar({ titulo: 'Tirar do Diário?', texto: `Este passo foi marcado por um registro do Diário de ${dataBR(r.data)}${r.qtd ? ` (${r.qtd} ${r.unidade})` : ''}. Desmarcar apaga esse registro (Ctrl+Z traz de volta).`, ok: 'Tirar', perigo: true }))) {
    renderMinhas();   // volta a caixa para marcada
    return;
  }
  registrar();
  if (r) {
    estado.diario = estado.diario.filter(x => x.id !== r.id);
    mudou();
    avisar(`“${passo.texto}” desmarcado (o registro saiu do Diário).`);
    return;
  }
  estado.diario.push(novoRegistro({ tipo: passo.tipo, zona: z.id, planta: p.id, entrada, passo: passo.id,
    qtd: passo.tipo === 'plantio' ? (z.qtd?.[entrada] || null) : null, texto: passo.tipo === 'nota' ? passo.texto + '.' : '' }));
  mudou();
  avisarOk(`✓ ${passo.texto}: ${nomePlanta(entrada)} — registrado no Diário.`);
}

function abrirNaHorta(zonaId) {
  trocarModo('mapa');
  if (editandoDesenho) alternarDesenho(false);
  limparSelecaoExtra(); zonaAtiva = zonaId; objetoAtivo = null;
  atualizarPaineis(); ajustar();
}

// ---------------------------------------------------------------------
//  Tela
// ---------------------------------------------------------------------

const TXT_FASE = { bandeja: 'na bandeja', plantar: 'plantar agora', crescendo: 'crescendo', colher: 'colher agora', florindo: 'florindo' };

function htmlQuadroPlanta(z, e, comeco) {
  const p = e.p, foto = FOTOS[e.entrada] || FOTOS[p.id];
  const passos = passosDaPlanta(p, e.inicio, comeco), primeiro = passos[0].mes;
  const info = [
    ['Sol', `${p.sol >= 6 ? '☀️ sol pleno' : p.sol >= 4 ? '🌤️ sol ou meia-sombra' : '⛅ meia-sombra'}`],
    ['Espaço', `${p.esp[0]} × ${p.esp[1]} cm`],
    ['Época de plantar', faixaMeses(mesesDeIrProCanteiro(p))],
    ['Até colher', `${p.col[0]}–${p.col[1]} dias`],
  ];
  if (p.tutor) info.push(['Tutor', '🪜 precisa de tutor ou treliça']);
  if (p.geada) info.push(['Geada', '❄️ sensível — proteja nas noites frias']);
  const chave = escapar(`${z.id}|${e.entrada}`), atraso = atrasoDaPlantacao(z, e, comeco);
  return `<div class="mp-quadro">
    ${atraso ? `<div class="mp-aviso-atraso">⚠️ Para ir ao canteiro em ${MESES[e.inicio - 1].toLowerCase()}, esta planta devia ter sido semeada em ${MESES[atraso.devia - 1].toLowerCase()}.
      <button class="principal" data-mp-agora="${chave}">Começar agora: plantar em ${MESES[atraso.novoInicio - 1].toLowerCase()}</button>
      <span class="nota">ou escolha 🌱 Mudas compradas</span></div>` : ''}
    ${foto ? `<img class="mp-foto" src="${foto.arquivo}" alt="${escapar(p.nome)}" loading="lazy" title="Foto: ${escapar(foto.autor)} (${escapar(foto.licenca)})">` : ''}
    <div class="mp-info">
      ${aceitaMuda(p) ? `<div class="mp-comeco-escolha">Vou começar com:
        <button class="${comeco === 'semente' ? 'ativo' : ''}" data-mp-comeco="${chave}" data-valor="semente">🌰 Sementes</button>
        <button class="${comeco === 'muda' ? 'ativo' : ''}" data-mp-comeco="${chave}" data-valor="muda">🌱 Mudas compradas</button></div>` : ''}
      <dl>${info.map(([k, v]) => `<dt>${k}</dt><dd>${escapar(v)}</dd>`).join('')}</dl>
      ${p.dica ? `<p class="nota">${escapar(p.dica)}</p>` : ''}
    </div>
    <div class="mp-checklist"><b>O que fazer</b>
      ${passos.map(ps => {
        const r = registroDoPasso(z, e.entrada, ps, undefined, undefined, primeiro);
        const quando = ps.ate ? `${MESES_CURTOS[ps.mes - 1]}–${MESES_CURTOS[ps.ate - 1]}` : MESES_CURTOS[ps.mes - 1];
        return `<label class="mp-passo ${r ? 'feito' : ''}"><input type="checkbox" data-mp-passo="${chave}" data-passo="${ps.id}" ${r ? 'checked' : ''}>
          <span>${escapar(ps.texto)}</span><span class="quando">${r ? `✓ ${diaMes(r.data)}` : quando}</span></label>`;
      }).join('')}
      <p class="nota">Marcar registra no Diário com a data de hoje.</p>
      <button class="link" data-mp-horta="${z.id}">Abrir ${escapar(z.nome)} na Horta ›</button>
    </div>
  </div>`;
}

// Uma linha de planta (rotulo: o nome da planta na vista por canteiro, o canteiro na vista por planta)
function htmlItemPlanta({ z, e, comeco, fase }, rotulo, m) {
  const p = e.p, k = `${z.id}|${e.entrada}`, chave = escapar(k), aberto = abertasMinhas.has(k);
  const passos = passosDaPlanta(p, e.inicio, comeco);
  const proximo = passos.find(ps => !registroDoPasso(z, e.entrada, ps, undefined, undefined, passos[0].mes));
  const pes = e.qtd ? `${e.qtd} pés · ` : '';
  const atraso = atrasoDaPlantacao(z, e, comeco);
  const sub = atraso ? `<span class="mp-atraso">⚠️ devia ter começado em ${MESES_CURTOS[atraso.devia - 1]}</span>` : fase === 'bandeja'
    ? `${pes}${mesSemear(p, e.inicio) === m ? 'semear este mês' : 'na bandeja'} · plantar em ${MESES[e.inicio - 1].toLowerCase()}${z ? ` no ${escapar(z.nome)}` : ''}`
    : `${pes}${proximo ? `próximo: ${escapar(proximo.texto.toLowerCase())} (${MESES_CURTOS[proximo.mes - 1]})` : 'tudo feito ✓'}`;
  return `<li class="mp-item ${aberto ? 'aberto' : ''}">
    <div class="mp-linha">
      <button class="mp-abrir" data-mp-abrir="${chave}" aria-expanded="${aberto}">
        <span class="mp-ic">${p.emoji || '🌱'}</span>
        <span class="mp-texto"><span class="mp-nome">${escapar(rotulo)}</span><span class="mp-sub">${sub}</span></span>
        <span class="mp-fase f-${fase}">${TXT_FASE[fase]}</span>
      </button>
      ${aceitaMuda(p) ? `<button class="mp-comeco" data-mp-comeco="${chave}" title="${comeco === 'muda' ? 'Vou comprar as mudas (clique para sementes)' : 'Vou começar com sementes (clique para mudas compradas)'}">${comeco === 'muda' ? '🌱' : '🌰'}</button>` : '<span class="mp-comeco vazio"></span>'}
    </div>
    ${htmlEtapas(p, e.inicio, comeco, fase, !!atraso)}
    ${aberto ? htmlQuadroPlanta(z, e, comeco) : ''}
  </li>`;
}

function renderMinhas() {
  const box = $('areaMinhas');
  if (!box || modo !== 'minhas') return;
  const m = mesSol + 1, todas = plantacoes(m);
  const noCanteiro = todas.filter(x => x.fase && x.fase !== 'bandeja');
  const naBandeja = todas.filter(x => x.fase === 'bandeja');
  const sol = solPorZona();
  let corpo;
  if (!todas.length) {
    corpo = `<p class="mp-vazio">Ainda não há plantas nos canteiros. Na aba <b>Horta</b>, ${TXT.clique.toLowerCase()} num canteiro para escolher o que plantar — ou use ✨ Sugerir plano.</p>`;
  } else if (vistaMinhas === 'canteiro') {
    const porZona = new Map();
    for (const x of noCanteiro) (porZona.get(x.z) || porZona.set(x.z, []).get(x.z)).push(x);
    corpo = [...porZona].map(([z, itens]) => {
      const s = situacaoEspaco(z.id), h = sol[z.id]?.media;
      return `<section class="mp-cartao"><h3>${escapar(z.nome)}<span class="mp-cab">${h != null ? `☀ ${fmt(h, 1)} h` : ''}${s ? ` · ${s.icone} ${s.nome}` : ''}</span></h3>
        <ul>${itens.map(x => htmlItemPlanta(x, rotuloEntrada(z, x.e.entrada), m)).join('')}</ul></section>`;
    }).join('');
  } else {
    const porPlanta = new Map();
    for (const x of noCanteiro) (porPlanta.get(x.e.p.id) || porPlanta.set(x.e.p.id, []).get(x.e.p.id)).push(x);
    corpo = [...porPlanta].sort((a, b) => a[1][0].e.p.nome.localeCompare(b[1][0].e.p.nome, 'pt')).map(([, itens]) => {
      const p = itens[0].e.p, pes = itens.reduce((s, x) => s + (x.e.qtd || 0), 0);
      return `<section class="mp-cartao"><h3>${p.emoji || '🌱'} ${escapar(p.nome)}<span class="mp-cab">${itens.length} ${itens.length === 1 ? 'canteiro' : 'canteiros'}${pes ? ` · ${pes} pés` : ''}</span></h3>
        <ul>${itens.map(x => htmlItemPlanta(x, x.z.nome, m)).join('')}</ul></section>`;
    }).join('');
  }
  if (todas.length && !noCanteiro.length) corpo = `<p class="mp-vazio">Nada nos canteiros em ${MESES[mesSol].toLowerCase()}.</p>` + corpo;
  const livres = todas.length ? zonasPlantaveis().filter(z => !noCanteiro.some(x => x.z === z)).sort(ordemNome) : [];
  box.innerHTML = `<div class="mp-topo">
      <h2>Minhas Plantas</h2>
      <div class="seg mp-vista"><button class="${vistaMinhas === 'canteiro' ? 'ativa' : ''}" data-mp-vista="canteiro">Por canteiro</button><button class="${vistaMinhas === 'planta' ? 'ativa' : ''}" data-mp-vista="planta">Por planta</button></div>
      <div class="mp-mes"><button data-mp-mes="-1" title="Mês anterior">‹</button><b>${MESES[mesSol]}</b><button data-mp-mes="1" title="Próximo mês">›</button></div>
    </div>
    <div class="mp-grade">${corpo}</div>
    ${naBandeja.length ? `<section class="mp-cartao mp-bandeja"><h3>🌰 Começar na bandeja<span class="mp-cab">mudas semeadas em casa</span></h3>
      <ul>${naBandeja.map(x => htmlItemPlanta(x, rotuloEntrada(x.z, x.e.entrada), m)).join('')}</ul></section>` : ''}
    ${livres.length ? `<p class="mp-livres">○ Livres em ${MESES[mesSol].toLowerCase()}: ${livres.map(z => `<button class="link" data-mp-horta="${z.id}">${escapar(z.nome)}</button>`).join(', ')} — ${TXT.clique.toLowerCase()} para ver o que plantar.</p>` : ''}`;
}

// "12|alface#2" → [12, "alface#2"] (só o primeiro "|" separa: o nome pode ter outro)
const partirChave = k => { const i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };
function montarMinhas() {
  $('areaMinhas').addEventListener('click', ev => {
    const b = ev.target.closest('[data-mp-abrir], [data-mp-comeco], [data-mp-vista], [data-mp-mes], [data-mp-horta], [data-mp-agora]');
    if (!b) return;
    if (b.dataset.mpAbrir) {
      const k = b.dataset.mpAbrir;
      if (abertasMinhas.has(k)) abertasMinhas.delete(k); else abertasMinhas.add(k);
      renderMinhas();
    } else if (b.dataset.mpComeco) {
      const [zonaId, entrada] = partirChave(b.dataset.mpComeco), z = zonaPorId(Number(zonaId));
      if (b.dataset.valor && z && comecoDe(z, entrada, plantaPorId(idDaEntrada(entrada))) === b.dataset.valor) return;   // já está assim
      trocarComeco(Number(zonaId), entrada);
    } else if (b.dataset.mpVista) {
      vistaMinhas = b.dataset.mpVista;
      try { localStorage.setItem('horta.vistaMinhas', vistaMinhas); } catch { /* só nesta sessão */ }
      renderMinhas();
    } else if (b.dataset.mpMes) escolherMes(mesSol + Number(b.dataset.mpMes));
    else if (b.dataset.mpHorta) abrirNaHorta(Number(b.dataset.mpHorta));
    else if (b.dataset.mpAgora) { const [zonaId, entrada] = partirChave(b.dataset.mpAgora); comecarAgora(Number(zonaId), entrada); }
  });
  $('areaMinhas').addEventListener('change', ev => {
    const c = ev.target.closest('[data-mp-passo]');
    if (!c) return;
    const [zonaId, entrada] = partirChave(c.dataset.mpPasso);
    marcarPasso(Number(zonaId), entrada, c.dataset.passo);
  });
}
