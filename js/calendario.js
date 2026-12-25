'use strict';

// =====================================================================
//  Minha Horta — Fase 5: aba Calendário (mapa do mês, tarefas e ano inteiro)
// =====================================================================

const FERRAMENTAS_CAL = [
  { id: 'selecionar', icone: '👆', nome: 'Selecionar', tecla: 'V',
    dica: `${TXT.clique} num canteiro para planejar; fora dele, veja as tarefas.${TOQUE ? '' : ' Arraste o vazio para mover o mapa.'}` },
];

let vistaCal = 'mes';   // 'mes' (mapa do mês) ou 'ano' (linha do tempo)

const zonasPlantaveis = () => estado.zonas.filter(z => TIPOS_PLANTAVEIS.includes(z.tipo));

// Situação de cada área no mês m: entradas ativas, e se está livre
function situacaoNoMes(m) {
  const an = analiseHorta();
  const res = {};
  for (const z of zonasPlantaveis()) {
    const ents = an.entradasPorZona[z.id] || [];
    const ativas = ents.filter(e => statusNaFaixa(e, m)).map(e => ({ ...e, status: statusNaFaixa(e, m) }));
    res[z.id] = { ents, ativas, livre: !ativas.length && !ents.some(e => !e.p) };
  }
  return res;
}

// ---------------------------------------------------------------------
//  Desenho no mapa (modo calendário)
// ---------------------------------------------------------------------

// Esmaece as áreas que estão livres no mês
function desenharCamadaCalendario(g, X, Y, c0, c1, r0, r1) {
  const sit = situacaoNoMes(mesSol + 1);
  const livres = new Set(Object.keys(sit).filter(id => sit[id].livre).map(Number));
  if (!livres.size) return;
  g.fillStyle = 'rgba(255,253,248,.65)';
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      if (livres.has(estado.celulas[idx(c, r)])) g.fillRect(X(c), Y(r), X(c + 1) - X(c), Y(r + 1) - Y(r));
    }
  }
}

// Linhas do rótulo de uma área no mapa do mês
function linhasCalendario(z, analise) {
  if (!TIPOS_PLANTAVEIS.includes(z.tipo)) return [];
  const s = situacaoNoMes(mesSol + 1)[z.id];
  if (!s) return [];
  if (s.livre) return ['— livre —'];
  return [
    ...s.ativas.map(e => {
      const ruim = analise?.plantas.find(x => x.entrada === e.entrada)?.problemas.some(q => q.nivel === 'mal');
      const txt = `${rotuloEntrada(z, e.entrada)}${e.qtd ? ` ×${e.qtd}` : ''}`;
      return ruim ? `⚠️ ${txt}` : { sb: simboloDoStatus(e, e.status), txt };   // o mapa desenha o símbolo antes do texto
    }),
    ...s.ents.filter(e => !e.p).map(e => `• ${e.entrada}`),
  ];
}

// ---------------------------------------------------------------------
//  Faixa de meses (topo do mapa)
// ---------------------------------------------------------------------

// A mesma faixa na Horta e na Estufa (muda só o rótulo do botão "Mês" e as dicas)
function htmlFaixaMeses(vista, mesTxt = 'Mês', mesDica = 'Ver o mapa no mês escolhido', anoDica = 'Ver o ano inteiro de todos os canteiros') {
  const hoje = new Date().getMonth(), ano = new Date().getFullYear();
  return `
    <button data-mes-passo="-1" title="Mês anterior">‹</button>
    ${ordemMeses(hoje + 1).map(i => `${i === 0 && hoje !== 0 ? `<span class="ano-sep" title="Ano que vem">${ano + 1}</span>` : ''}<button class="mes ${i === mesSol ? 'ativo' : ''} ${i === hoje ? 'hoje' : ''}" data-mes-cal="${i}" title="${MESES[i]}${i === hoje ? ' (agora)' : i < hoje ? ` de ${ano + 1}` : ''}">${MESES_CURTOS[i]}</button>`).join('')}
    <button data-mes-passo="1" title="Próximo mês">›</button>
    <span class="sep"></span>
    <button class="vista ${vista === 'mes' ? 'ativo' : ''}" data-vista="mes" title="${mesDica}">${mesTxt}</button>
    <button class="vista ${vista === 'ano' ? 'ativo' : ''}" data-vista="ano" title="${anoDica}">Ano</button>`;
}
// O que "Mês" e "Ano" mostram em cada aba (as dicas dos botões)
const DICAS_FAIXA = {
  mapa: ['Ver o mapa no mês escolhido', 'Plano do ano: todos os canteiros, o ano inteiro'],
  estufa: ['Ver o que fazer na estufa no mês escolhido', 'Ver o ano inteiro da estufa'],
  minhas: ['Ver as plantas no mês escolhido', 'Ver o ano inteiro das plantas'],
  diario: ['Ver os registros do mês escolhido (de todos os anos)', 'Ver o diário inteiro'],
};
function renderFaixaMeses() {
  const d = DICAS_FAIXA[modo];
  if (d) $('faixaMeses').innerHTML = htmlFaixaMeses(vistaCal, 'Mês', d[0], d[1]);
}
// Mês · Ano: vale para todas as abas
function trocarVista(v) {
  vistaCal = v === 'ano' ? 'ano' : 'mes';
  aplicarVisibilidadeModo();
  atualizarPaineis();
  if (modo === 'mapa' && vistaCal === 'mes') requestAnimationFrame(() => { redimensionarCanvas(); ajustar(); });
}

function escolherMes(i) {
  mesSol = (i + 12) % 12;
  atualizarPaineis();
  desenhar();
}

// ---------------------------------------------------------------------
//  Linha do tempo (ano inteiro)
// ---------------------------------------------------------------------

// Ordem dos meses (índices 0–11) começando em "inicio" (1–12): nov, dez, jan…
const ordemMeses = inicio => Array.from({ length: 12 }, (_, k) => (inicio - 1 + k) % 12);
// Opcional: "ordem" começa noutro mês e marca a virada do ano (antes de janeiro);
// "mostrar(i)" esconde meses que são só o ciclo se repetindo
// Símbolos de traço da grade (a cor de cada um vem do CSS): semente, muda, cesta e flor; a casinha da estufa é ICONE_ESTUFA
const ICONE_CESTA = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16l-1.5 9a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z"/><path d="M8 10l2-5M16 10l-2-5M9 14v3M15 14v3M12 14v3"/></svg>';
const ICONE_FLOR = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2.2"/><circle cx="12" cy="5.5" r="3.3"/><circle cx="18.5" cy="12" r="3.3"/><circle cx="12" cy="18.5" r="3.3"/><circle cx="5.5" cy="12" r="3.3"/></svg>';   // flor: miolo e 4 pétalas   // tulipa
// No mês de plantar: vai como semente (semeada direto) ou como muda / pedaço (plantada)? (pura)
const ICONE_FOLHA = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19C5 11 10 6 19 5c-1 9-6 14-14 14z"/><path d="M5 19l7-7"/></svg>';   // crescendo

// Um símbolo para cada coisa, igual no mapa, no painel e nas grades (a cor de cada um fica no CSS: --s-semente…)
const desenhoDoSimbolo = k => ({ semente: ICONE_SEMENTE, broto: ICONE_BROTO, estufa: ICONE_ESTUFA, cesta: ICONE_CESTA, flor: ICONE_FLOR, folha: ICONE_FOLHA })[k];
const simbolo = k => `<span class="sb sb-${k}">${desenhoDoSimbolo(k)}</span>`;
// O que a planta faz no mês → símbolo (plantar: semente se vai semeada no canteiro, broto se vai como muda ou pedaço)
function simboloDoStatus(e, st) {
  if (st === 'plantar') return vaiComoSemente(e) ? 'semente' : 'broto';
  return { colher: 'cesta', florindo: 'flor', crescendo: 'folha', bandeja: 'estufa' }[statusVisto(e.p, st)];
}
// O mesmo símbolo desenhado no mapa (canvas), a partir do mesmo desenho
function desenharSimbolo(g, k, x, y, tam) {
  const svg = desenhoDoSimbolo(k);
  if (!svg) return;
  g.save();
  g.translate(x, y); g.scale(tam / 24, tam / 24);
  g.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue(`--s-${k}`).trim() || '#555';
  g.lineWidth = 2.2; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const m of svg.matchAll(/<path d="([^"]+)"/g)) g.stroke(new Path2D(m[1]));
  for (const c of svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)) { g.beginPath(); g.arc(+c[1], +c[2], +c[3], 0, Math.PI * 2); g.stroke(); }
  g.restore();
}

const vaiComoSemente = e => semeiaNoCanteiro(e.p, e.comeco || (e.p.forma === 'muda' ? 'muda' : 'semente'));

// Calendário do canteiro: como a planta começa hoje ('direto', 'estufa' ou 'comprada')
// (muda sem "comprada": da Estufa se a pessoa escolheu ou se a planta costuma começar na bandeja; senão, comprada)
const comoDoCanteiro = e => e.comeco === 'muda' ? (!e.compra && (e.viaEstufa || comecaNaBandeja(e.p)) ? 'estufa' : 'comprada') : 'direto';
// Meses (0–11) de bandeja de uma planta do canteiro que vem da Estufa e ainda não foi plantada (só os antes do mês de plantar)
function bandejaDoCanteiro(e) {
  if (!e.p || e.naTerra || comoDoCanteiro(e) !== 'estufa') return null;
  const mb = mesesNaBandeja(e.p), meses = new Set();
  for (let k = mb; k >= 1; k--) { const m = mesMais(e.inicio, -k); if (posNaFaixa(m) < posNaFaixa(e.inicio)) meses.add(m - 1); }
  return meses;
}
// Mês de plantar no calendário do canteiro: clicar abre o menuzinho (se ainda não foi plantada e há escolha)
function plantarDoCanteiro(z, e) {
  if (!e.p || e.naTerra) return null;
  if (!opcoesDeComeco(e.p, e.inicio, new Date().getMonth() + 1).length) return semEscolhaDeComeco(e.p);
  const agora = { direto: 'Semear no canteiro', estufa: 'Muda da estufa', comprada: 'Muda comprada' }[comoDoCanteiro(e)];
  return { attrs: `data-como-cal="${z.id}|${encodeURIComponent(e.entrada)}"`, titulo: `${agora} — clique para mudar` };
}

// Cartão da planta (área selecionada): como ela começa, com o mesmo menuzinho (se ainda não foi plantada e há escolha)
function linhaComeco(z, e) {
  if (!e?.p || e.p.perene) return '';
  const k = comoDoCanteiro(e);
  const sb = simbolo(k === 'direto' ? (vaiComoSemente(e) ? 'semente' : 'broto') : k === 'estufa' ? 'estufa' : 'broto');
  const pl = plantarDoCanteiro(z, e);
  if (pl?.attrs) return `<button class="como-btn" ${pl.attrs} title="Mudar como esta planta começa">${sb} ${{ direto: 'Semear no canteiro', estufa: 'Muda da estufa', comprada: 'Muda comprada' }[k]} ▾</button>`;
  const txt = e.naTerra ? 'Já plantada' : vaiComoSemente(e) ? 'Semear no canteiro' : 'Direto no canteiro';
  return `<span title="${escapar(pl?.titulo || '')}">${sb} ${txt}</span>`;
}
// Clique que abre o menuzinho de como começar (calendário do canteiro e cartão da planta)
function cliqueComo(ev) {
  const info = ev.target.closest('[data-como-info]');
  if (info) { abrirInfoComo(info); return true; }
  const comoCal = ev.target.closest('[data-como-cal]');
  if (!comoCal) return false;
  const [zid, ent] = comoCal.dataset.comoCal.split('|'), z = zonaPorId(Number(zid)), entrada = decodeURIComponent(ent);
  const e = (analiseHorta().entradasPorZona[z?.id] || []).find(q => q.entrada === entrada);
  if (e) abrirMenuComoEm(comoCal, e.p, e.inicio, comoDoCanteiro(e), o => `cal|${z.id}|${ent}|${o.como}`);
  return true;
}

// naBandeja (opcional): meses (0–11) em que a muda está na bandeja da estufa (a casinha)
// plantar (opcional): { attrs, titulo } para a célula do mês de plantar (ex.: o menuzinho de como começar, no ✨ Sugerir)
function celulasAno(e, ordem, mostrar, naBandeja, plantar) {
  const virada = ordem && ordem[0] !== 0;
  return (ordem || ordemMeses(1)).map(i => {
    const m = i + 1;
    if ((mostrar && !mostrar(i)) || (!mostrar && naBandeja?.has(i))) return naBandeja?.has(i)
      ? `<td class="na-bandeja ${virada && i === 0 ? 'virada' : ''}" title="${MESES[i]}: na bandeja da estufa">${ICONE_ESTUFA}</td>`
      : `<td class="${virada && i === 0 ? 'virada' : ''}" title="${MESES[i]}: fora do canteiro"></td>`;
    const st = e.p ? (mostrar ? statusNoMes(e.p, e.inicio, m) : statusNaFaixa(e, m)) : 'crescendo';   // com mostrar: a linha do tempo é de quem chama (✨ Sugerir)
    const cls = (e.p ? statusVisto(e.p, st) : st) || '';
    const vis = e.p ? statusVisto(e.p, st) : st;
    const semente = st === 'plantar' && !!e.p && vaiComoSemente(e);
    const icone = st === 'plantar' ? (semente ? ICONE_SEMENTE : ICONE_BROTO) : vis === 'florindo' ? ICONE_FLOR : st === 'colher' ? ICONE_CESTA : '';
    const titulo = st === 'plantar' ? (plantar?.titulo || (semente ? 'Semear no canteiro' : 'Plantar a muda no canteiro')) : st ? STATUS[e.p ? statusVisto(e.p, st) : st].nome : 'fora do canteiro';
    const attrs = st === 'plantar' && plantar?.attrs ? ' ' + plantar.attrs : '';
    return `<td class="${cls} ${semente ? 'semente' : ''} ${i === mesSol ? 'sel' : ''} ${virada && i === 0 ? 'virada' : ''}"${attrs} title="${MESES[i]}: ${titulo}">${icone}</td>`;
  }).join('');
}

function selectPlantio(z, e) {
  if (!e.p) return '';
  return `<select data-plantio-cal="${escapar(e.entrada)}" data-zona="${z.id}" title="Mês de plantio">${MESES_CURTOS.map((m, i) =>
    `<option value="${i + 1}" ${i + 1 === e.inicio ? 'selected' : ''}>${m}${mesesDeIrProCanteiro(e.p).includes(i + 1) ? '' : ' ·'}</option>`).join('')}</select>`;
}

// Plano do ano: uma linha por plantio, com ↻ trocar, × tirar, quantidade e mês (vale na hora; Ctrl+Z desfaz)
function linhaEditavel(z, e, nome) {
  const k = `${z.id}|${encodeURIComponent(e.entrada)}`, rot = escapar(rotuloEntrada(z, e.entrada));
  const trocar = e.p && !e.naTerra ? `<button class="trocar-pl" data-ano-trocar="${k}" title="Trocar ${rot} por outra planta" aria-label="Trocar ${rot} por outra planta">↻</button>` : '<span class="trocar-pl vazio"></span>';
  const tirar = `<button class="tirar-pl" data-ano-tirar="${k}" title="Tirar ${rot} do canteiro" aria-label="Tirar ${rot} do canteiro">×</button>`;
  const qtd = e.p ? `<input type="number" class="qtd-plano" min="0" step="1" value="${e.qtd || ''}" placeholder="–" data-qtd-ano="${k}" title="Quantos pés (vazio = sem quantidade)">` : '';
  return `<div class="linha-pl">${trocar}${tirar}<span class="nome-pl" title="${rot}${e.naTerra ? ' (já plantada)' : ''}">${nome}</span>${qtd}${selectPlantio(z, e)}${propostaPlano ? '<span class="aceitar-pl vazio" aria-hidden="true"></span>' : ''}</div>`;   // com sugestões: o lugar do ✓, para alinhar
}
// Menuzinho de escolher planta (↻ trocar e "+ planta"): as que servem no canteiro naquele mês, com busca
function abrirMenuPlantas(alvo, z, mes, titulo, valor) {
  fecharMenuComo();
  const menu = document.createElement('div');
  menu.className = 'menu-como menu-plantas';
  menu.innerHTML = `<p class="nota">${escapar(titulo)}</p><input type="search" class="busca-pl" placeholder="Buscar planta…" aria-label="Buscar planta"><div class="lista-pl"></div>`;
  const lista = () => {
    const t = menu.querySelector('.busca-pl').value.trim();
    const res = sugestoesPara(z, t, { mes, todas: true }).slice(0, 8);
    menu.querySelector('.lista-pl').innerHTML = res.length ? res.map(r => `<button class="op-como" data-ano-escolher="${escapar(valor(r.p.id))}" title="${escapar(r.ok ? 'Serve neste canteiro em ' + MESES[mes - 1].toLowerCase() : 'Fora de época ou não cabe bem')}">
      <span class="ic">${escapar(r.p.emoji)}</span><span class="tx">${escapar(r.p.nome)}${r.ok ? '' : '<span class="nota">não é o ideal aqui</span>'}</span></button>`).join('')
      : '<p class="nota">Nada encontrado.</p>';
  };
  lista();
  menu.querySelector('.busca-pl').addEventListener('input', lista);
  document.body.appendChild(menu);
  const c = alvo.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(c.left, innerWidth - w - 8)) + 'px';
  menu.style.top = Math.max(8, c.bottom + 4 + h > innerHeight ? c.top - h - 4 : c.bottom + 4) + 'px';
  menu.querySelector('.busca-pl').focus({ preventScroll: true });
}
// Cliques do Plano do ano
function cliqueAno(ev) {
  const add = ev.target.closest('[data-ano-add]');
  if (add) {
    const z = zonaPorId(Number(add.dataset.anoAdd)), mes = mesSol + 1;
    if (z) abrirMenuPlantas(add, z, mes, `${z.nome}: o que plantar em ${MESES[mes - 1].toLowerCase()}?`, id => `add|${z.id}|${id}|${mes}`);
    return true;
  }
  const tr = ev.target.closest('[data-ano-trocar]');
  if (tr) {
    const [zid, ent] = tr.dataset.anoTrocar.split('|'), z = zonaPorId(Number(zid)), entrada = decodeURIComponent(ent);
    const e = (analiseHorta().entradasPorZona[z?.id] || []).find(q => q.entrada === entrada);
    if (e) abrirMenuPlantas(tr, z, e.inicio, `Trocar ${rotuloEntrada(z, entrada)} por (plantar em ${MESES[e.inicio - 1].toLowerCase()}):`, id => `trocar|${z.id}|${ent}|${id}`);
    return true;
  }
  const ti = ev.target.closest('[data-ano-tirar]');
  if (ti) { const [zid, ent] = ti.dataset.anoTirar.split('|'); tirarPlanta(Number(zid), decodeURIComponent(ent)); return true; }
  return false;
}
// Escolha no menuzinho de plantas
function escolherNoMenuPlantas(v) {
  const [acao, zid, a, b] = v.split('|');
  fecharMenuComo();
  if (acao === 'add') plantarNoPlano(Number(zid), a, Number(b));
  else if (acao === 'trocar') trocarPlanta(Number(zid), decodeURIComponent(a), b);
}

// jeito: 'compacta' (painel do canteiro), 'editavel' (Plano do ano) ou 'leitura' (Minhas Plantas › Ano)
function tabelaAno(zonas, jeito = 'leitura') {
  const compacta = jeito === 'compacta';
  const an = analiseHorta(), ordem = ordemMeses(new Date().getMonth() + 1), virada = i => ordem[0] !== 0 && i === 0 ? 'virada' : '';
  const cab = `<tr><th>${compacta ? '' : 'Área / planta'}</th>${ordem.map(i =>
    `<th class="${i === mesSol ? 'sel' : ''} ${virada(i)}" ${jeito === 'leitura' ? '' : `data-mes-cal="${i}"`} title="${MESES[i]}${virada(i) ? ' — ano que vem' : ''}">${compacta ? MESES_LETRA[i] : MESES_CURTOS[i]}</th>`).join('')}</tr>`;
  let corpo = '';
  for (const z of zonas) {
    const ents = an.entradasPorZona[z.id] || [];
    const info = an.porZona[z.id];
    if (!compacta) {
      if (corpo) corpo += `<tr class="entre-zonas" aria-hidden="true"><td colspan="${ordem.length + 1}"></td></tr>`;   // espaço entre os canteiros
      corpo += `<tr class="zona-linha"${jeito === 'leitura' ? '' : ` data-zona-sel="${z.id}"`}><th><span class="amostra" style="background:${escapar(z.cor)}"></span>${escapar(z.nome)}${jeito === 'editavel' ? `<button class="mais-pl" data-ano-add="${z.id}" title="Pôr mais uma planta neste canteiro (em ${MESES[mesSol].toLowerCase()})">+ planta</button><button class="mais-pl" data-sugerir-plano="zona" data-zona="${z.id}" title="Sugerir o que plantar neste canteiro"><i class="ico-sug" aria-hidden="true"></i> sugerir</button>` : ''}</th>${ordem.map(i => {
        const m = i + 1;
        const nAtivas = ents.filter(e => e.ativos.has(m)).length;
        const comSug = jeito === 'editavel' && propostaPlano?.ids.includes(z.id), troca = comSug && trocaTudo(propostaPlano.zonas.find(r => r.zona.id === z.id));   // sem "Manter": as sugestões substituem o que está
        const uso = (troca ? 0 : info?.usoMes[m] || 0) + (comSug ? usoSugerido(z.id, m) : 0);   // com as sugestões, o % já as conta
        const pct = info && info.area ? Math.round(uso / info.area * 100) : 0;
        const txt = pct ? `${pct}%` : nAtivas ? '' : '·';
        return `<td class="${i === mesSol ? 'sel' : ''} ${pct > 100 ? 'excesso' : ''} ${virada(i)}" title="${MESES[i]}: ${nAtivas} ${plural(nAtivas, 'planta', 'plantas')} no canteiro${pct ? `, ${pct}% do espaço` : ''}">${txt}</td>`;
      }).join('')}</tr>`;
    }
    // na ordem da grade: o que já está na terra primeiro, depois pelo mês de plantar; as ✨ sugestões (tracejadas) entram no mês delas
    const pos = m => (m == null ? 99 : (m - ordem[0] - 1 + 12) % 12);
    const linhas = ents.map(e => {
      const nome = `${e.p ? escapar(e.p.emoji) + ' ' : ''}${escapar(rotuloEntrada(z, e.entrada))}`;
      const cab = jeito === 'editavel' ? linhaEditavel(z, e, nome)
        : `<span class="nome-pl">${nome}${e.qtd ? ` <small>×${e.qtd}</small>` : ''}</span>${compacta ? selectPlantio(z, e) : ''}`;
      return { p: e.naTerra || !e.p ? -1 : pos(e.inicio), html: `<tr><th>${cab}</th>${celulasAno(e, ordem, null, bandejaDoCanteiro(e), jeito === 'leitura' ? null : plantarDoCanteiro(z, e))}</tr>` };
    });
    if (jeito === 'editavel') linhas.push(...linhasSugeridas(z).map(l => ({ p: pos(l.inicio) + 0.5, html: l.html })));
    corpo += linhas.sort((a, b) => a.p - b.p).map(l => l.html).join('');
  }
  return `<table class="gantt ${jeito}">${cab}${corpo}</table>`;
}

// Legenda das grades: os mesmos símbolos das células
const legendaGrade = () => [['plantar semente', ICONE_SEMENTE, 'Semear no canteiro'], ['plantar', ICONE_BROTO, 'Plantar a muda'], ['crescendo', '', 'Crescendo'],
  ['colher', ICONE_CESTA, 'Colher'], ['florindo', ICONE_FLOR, 'Florindo']].map(([c, ic, nome]) => `<span><i class="${c}">${ic}</i>${nome}</span>`).join('');

function renderAno() {
  const pr = propostaPlano;
  if (pr && pr.base !== analiseHorta()) { regerarPlano(); return; }   // o plano mudou (aceitar, Ctrl+Z, trocar…): sugere de novo em volta
  // com sugestões: também os canteiros vazios que receberam alguma (e o canteiro pedido, mesmo sem nada)
  const comSug = z => pr && pr.zonas.some(r => r.zona.id === z.id && (r.novas.length || pr.escopo !== 'horta' || (fixasDoPlano()?.tiradas || []).includes(z.id)));
  const zonas = zonasPlantaveis().filter(z => (z.plantas || []).length || comSug(z)).sort(ordemNome);
  $('areaAno').innerHTML = `
    <div class="ano-topo">
      <h3>Plano do ano</h3>
      <p class="nota explica-ano">Aqui você muda o plano na hora: ↻ troca a planta, × tira, a caixinha é a quantidade de pés e o seletor é o mês de plantar (“·” = fora da época). Clique no mês de plantar para escolher como a planta começa. Ctrl+Z desfaz.</p>
      <div class="legenda-st">${legendaGrade()}
        <span class="nota">% = espaço ocupado</span></div>
      ${pr ? '' : '<button class="btn-sugerir sugerir-ano" data-sugerir-plano="horta"><i class="ico-sug" aria-hidden="true"></i> Sugerir plano para a horta toda</button>'}
    </div>
    ${pr ? htmlBarraSugestoes() : ''}
    ${zonas.length ? tabelaAno(zonas, 'editavel') : '<p class="vazio">Nenhum canteiro com plantas ainda.</p>'}
    ${pr ? htmlEstufaSugerida() : ''}`;
}

// ---------------------------------------------------------------------
//  Painel de tarefas do mês
// ---------------------------------------------------------------------

function itemTarefa(z, e, texto, acao) {
  const m = mesSol + 1;
  const feito = acao && feitoNoMes(acao, z.id, e.id, m);
  const botao = acao ? (feito
    ? `<span class="feito" title="Registrado no diário">✓ feito</span>`
    : `<button class="btn-feito" data-registrar="${acao}" data-zona="${z.id}" data-entrada="${escapar(e.entrada)}" title="Registrar no diário">✓</button>`) : '';
  return `<li data-zona-sel="${z.id}" class="${feito ? 'feito' : ''}"><span class="e">${e.p ? escapar(e.p.emoji) : '•'}</span><span><b>${escapar(rotuloEntrada(z, e.entrada))}</b>${e.qtd ? ` ×${e.qtd}` : ''} <span class="onde">· ${escapar(z.nome)}</span>${texto ? `<div class="sub">${texto}</div>` : ''}</span>${botao}</li>`;
}

// Grupos abertos/fechados pela pessoa (chave → true/false); o resto usa o padrão de cada grupo
const abertoTarefas = new Map();
const estaAberto = (chave, padrao) => (abertoTarefas.has(chave) ? abertoTarefas.get(chave) : padrao);

// Uma linha de tarefa dentro do canteiro: ícone + texto + botão ✓ (registra no diário)
function subTarefa(z, e, icone, texto, acao) {
  const m = mesSol + 1;
  const feito = acao && feitoNoMes(acao, z.id, e.id, m);
  const botao = !acao ? '' : feito
    ? '<span class="feito" title="Registrado no diário">✓ feito</span>'
    : `<button class="btn-feito" data-registrar="${acao}" data-zona="${z.id}" data-entrada="${escapar(e.entrada)}" title="Registrar no diário">✓</button>`;
  return `<div class="sub-t ${feito ? 'feito' : ''}"><span>${icone} ${texto}</span>${botao}</div>`;
}

// Texto curto da tarefa de plantar, conforme o jeito de plantar
function textoPlantar(p, comeco) {
  if (comeco === 'muda') return 'plantar as mudas';
  if (['muda', 'direto', 'ambos'].includes(p.forma)) return 'semear direto no canteiro';
  const f = FORMAS[p.forma];
  return f ? `plantar (${f.split(' (')[0].toLowerCase()})` : 'plantar';
}

function renderPainelCalendario() {
  const m = mesSol + 1;
  const an = analiseHorta();
  const canteiros = [], livres = [], soCrescendo = [];
  for (const z of zonasPlantaveis().sort(ordemNome)) {
    const ents = an.entradasPorZona[z.id] || [];
    let ativas = 0;
    const conta = { plantar: 0, colher: 0, cuidar: 0, atencao: 0, flor: 0 };
    const porGrupo = {};   // grupo (vegetais, ervas, flores…) → linhas
    for (const e of ents) {
      if (!e.p) continue;
      const st = statusNaFaixa(e, m);
      if (st) ativas++;
      const subs = [];
      if (st === 'plantar') {
        conta.plantar++;
        subs.push(subTarefa(z, e, simbolo(simboloDoStatus(e, 'plantar')), textoPlantar(e.p, e.comeco), 'plantio'));
        if (!e.p.perene && !mesesDeIrProCanteiro(e.p).includes(m)) {
          conta.atencao++;
          subs.push(subTarefa(z, e, '📅', `fora da época de plantio (época: ${faixaMeses(mesesDeIrProCanteiro(e.p))})`));
        }
      }
      if (st === 'colher' && ehFlor(e.p)) conta.flor++;
      else if (st === 'colher') { conta.colher++; subs.push(subTarefa(z, e, simbolo(simboloDoStatus(e, 'colher')), 'colher', 'colheita')); }
      // Cuidados do mês (podar, flores murchas, arrancar, replantar)
      if (st && e.p.cuidados) {
        const flor = [...e.ativos].filter(mm => statusNoMes(e.p, e.inicio, mm) === 'colher');
        for (const c of e.p.cuidados) {
          if (c.tipo === 'replantar' && ((!e.p.perene && !ehFlor(e.p)) || st === 'plantar')) continue;
          if (mesesDoCuidado(e.p, c, flor).includes(m)) { conta.cuidar++; subs.push(subTarefa(z, e, TIPOS_CUIDADO[c.tipo].icone, c.texto)); }
        }
      }
      if (st && e.p.geada && mesesGeada().includes(m)) { conta.atencao++; subs.push(subTarefa(z, e, '❄️', 'risco de geada — cubra nas noites frias')); }
      if (!subs.length) continue;
      const g = grupoDaPlanta(e.p);
      (porGrupo[g] = porGrupo[g] || []).push(`<li data-zona-sel="${z.id}"><span class="e">${escapar(e.p.emoji)}</span><span class="t"><b>${escapar(rotuloEntrada(z, e.entrada))}</b>${e.qtd ? ` ×${e.qtd}` : ''}${subs.join('')}</span></li>`);
    }
    if (ents.some(e => !e.p)) ativas++;
    if (!ativas) { livres.push(`<li data-zona-sel="${z.id}" data-ir-mapa><span class="e ic-sit">${SVG_SITUACAO.livre}</span><span><b>${escapar(z.nome)}</b> está livre<div class="sub">toque para ver o que plantar</div></span></li>`); continue; }
    if (!Object.keys(porGrupo).length) { soCrescendo.push(`<span class="link-zona" data-zona-sel="${z.id}">${escapar(z.nome)}</span>`); continue; }
    const contas = [
      conta.plantar && `${simbolo('broto')} ${conta.plantar}`, conta.colher && `${simbolo('cesta')} ${conta.colher}`,
      conta.cuidar && `✂️ ${conta.cuidar}`, conta.atencao && `⚠️ ${conta.atencao}`,
    ].filter(Boolean).join(' · ');
    const chave = `z${z.id}`;
    canteiros.push(`<details class="tarefas canteiro-t" data-chave="${chave}" ${estaAberto(chave, false) ? 'open' : ''}>
      <summary><span class="amostra" style="background:${escapar(z.cor)}"></span><span class="nome-c">${escapar(z.nome)}</span><span class="contas">${contas}</span></summary>
      ${GRUPOS_SUGESTAO.filter(g => porGrupo[g.id]).map(g => `<div class="tipo-t">${g.icone} ${g.nome}</div><ul>${porGrupo[g.id].join('')}</ul>`).join('')}
      ${conta.flor ? `<div class="sub nota">${simbolo('flor')} ${conta.flor} florindo</div>` : ''}
    </details>`);
  }
  const grupo = (chave, titulo, itens, vazio, aberto = true) => itens.length
    ? `<details class="tarefas" data-chave="${chave}" ${estaAberto(chave, aberto) ? 'open' : ''}><summary>${titulo} <span class="qtd">${itens.length}</span></summary><ul>${itens.join('')}</ul></details>`
    : (vazio ? `<div class="tarefas vazio-t">${titulo}: <span class="nota">${vazio}</span></div>` : '');

  const preparar = prepararCanteiros(m, an);
  const mesAtual = new Date().getMonth() === mesSol;
  $('painelCal').innerHTML = htmlClima() + `
    <section>
      <h2>Tarefas de ${MESES[mesSol].toLowerCase()}</h2>
      ${canteiros.length || soCrescendo.length ? `<details class="tarefas" data-chave="canteiros" ${estaAberto('canteiros', true) ? 'open' : ''}>
        <summary>🥬 Canteiros <span class="qtd">${canteiros.length}</span></summary>
        ${canteiros.join('') || '<p class="nota">Nada a fazer nos canteiros este mês.</p>'}
        ${soCrescendo.length ? `<p class="nota">${simbolo('folha')} Só crescendo: ${soCrescendo.join(', ')}</p>` : ''}
      </details>` : '<div class="tarefas vazio-t">🥬 Canteiros: <span class="nota">nada a fazer</span></div>'}
      ${grupo('livres', `<span class="ic-sit">${SVG_SITUACAO.livre}</span> Áreas livres`, livres, '')}
      ${grupo('preparar', '🧰 Preparar', preparar, '')}
      ${mesAtual ? htmlEstufaResumo() : ''}
    </section>
    ${htmlAcoesHorta()}`;
}
// Fim do painel (Horta e Estufa): Sugerir plano, compras, lembretes e limpar
const htmlAcoesHorta = () => `<section class="acoes-horta">
      <button class="btn-sugerir" data-sugerir-plano="horta"><i class="ico-sug" aria-hidden="true"></i> Sugerir plano para a horta toda</button>
      <div class="grade2"><button class="btn-compras" data-abrir-compras>${SVG_COMPRAS} Lista de compras</button>
      <button class="btn-compras" data-exportar-lembretes title="Baixa um arquivo .ics para o calendário do iPad, celular ou Google Agenda">${SVG_LEMBRETE} Lembretes</button></div>
      <button class="btn-limpar" data-abrir-limpar="horta">🧹 Limpar plantio…</button>
    </section>`;

function renderCalendario() {
  if (modo !== 'mapa') return;
  renderFaixaMeses();
  $('areaAno').classList.toggle('oculto', vistaCal !== 'ano');
  $('areaMapa').classList.toggle('oculto', vistaCal === 'ano');
  $('stPos').classList.toggle('oculto', vistaCal === 'ano'); $('stZona').classList.toggle('oculto', vistaCal === 'ano');
  if (vistaCal === 'ano') renderAno();
  // Sem área selecionada: tarefas do mês. Com área: o painel da área (em app.js).
  const semZona = !zonaPorId(zonaAtiva);
  $('painelCal').classList.toggle('oculto', !semZona);
  // O próximo passo (planejar, diário): uma linha em cima do painel da direita
  if (semZona) renderPainelCalendario();
}

// Linha do tempo de um canteiro, dentro do painel da área
function renderAnoZona(z) {
  const box = $('zAno'), comPlantas = !!z && TIPOS_PLANTAVEIS.includes(z.tipo) && !!(z.plantas || []).length;
  $('zMais').classList.toggle('oculto', !comPlantas);   // canteiro vazio: nada de ano nem de limpar
  if (!comPlantas) { box.innerHTML = ''; return; }
  box.innerHTML = `<h4>Ano deste canteiro</h4>${tabelaAno([z], 'compacta')}`;
}

// ---------------------------------------------------------------------
//  Eventos
// ---------------------------------------------------------------------

// Digitou uma quantidade no Plano do ano e clicou noutro lugar: a caixa perde o foco ("change") no meio do clique.
// Redesenhar ali trocaria o botão por outro e o clique se perderia: a mudança espera o clique chegar
// (num seletor, espera a pessoa terminar de escolher).
let alvoDoClique = null, aoSoltar = null, esperaSoltar = null;
function depoisDoClique(fn) {
  if (!alvoDoClique) { fn(); return; }   // saiu da caixa pelo teclado
  const antes = aoSoltar;
  aoSoltar = antes ? () => { antes(); fn(); } : fn;   // duas mudanças antes de um clique chegar: as duas esperam
  clearTimeout(esperaSoltar);
  if (!alvoDoClique.matches('select')) esperaSoltar = setTimeout(soltarPendente, 1500);   // se o clique não vier
}
function soltarPendente() {
  clearTimeout(esperaSoltar);
  const fn = aoSoltar; aoSoltar = null;
  if (!fn) return;
  const { qtdAno, qtdPlano } = document.activeElement?.dataset || {};   // clicou noutra caixa: continua nela depois de redesenhar
  fn();
  const caixa = [...$('areaAno').querySelectorAll('.qtd-plano')].find(c => (qtdAno && c.dataset.qtdAno === qtdAno) || (qtdPlano && c.dataset.qtdPlano === qtdPlano));
  if (caixa && caixa !== document.activeElement) { caixa.focus({ preventScroll: true }); caixa.select(); }
}
function montarEsperaDoClique(area) {
  const chegou = () => { alvoDoClique = null; if (aoSoltar) setTimeout(soltarPendente, 0); };   // depois que o clique fez o que tinha de fazer
  area.addEventListener('pointerdown', ev => { alvoDoClique = ev.target; }, true);
  document.addEventListener('pointercancel', () => { alvoDoClique = null; }, true);   // o toque virou rolagem
  document.addEventListener('click', () => { if (!alvoDoClique?.matches('select')) chegou(); }, true);
  area.addEventListener('focusout', ev => { if (ev.target === alvoDoClique && ev.target.matches('select')) chegou(); }, true);
}

function montarCalendario() {
  montarEsperaDoClique($('areaAno'));
  $('legendaMapa').innerHTML = [['semente', 'Semear no canteiro'], ['broto', 'Plantar a muda'], ['folha', 'Crescendo'], ['cesta', 'Colher'], ['flor', 'Florindo']]
    .map(([k, nome]) => `<li>${simbolo(k)} ${nome}</li>`).join('');
  $('btnVerSol').onclick = () => {
    if (vistaCal !== 'mes') { vistaCal = 'mes'; renderCalendario(); requestAnimationFrame(() => { redimensionarCanvas(); ajustar(); }); ligarSol(true); return; }
    ligarSol();
  };
  const clique = ev => {
    const mes = ev.target.closest('[data-mes-cal]');
    if (mes) { escolherMes(Number(mes.dataset.mesCal)); return; }
    const passo = ev.target.closest('[data-mes-passo]');
    if (passo) { escolherMes(mesSol + Number(passo.dataset.mesPasso)); return; }
    const vista = ev.target.closest('[data-vista]');
    if (vista) { trocarVista(vista.dataset.vista); return; }
    if (ev.target.closest('select')) return;
    if (cliqueSugestao(ev) || cliqueAno(ev) || cliqueComo(ev)) return;
    const zs = ev.target.closest('[data-zona-sel]');
    if (zs) {
      zonaAtiva = Number(zs.dataset.zonaSel);
      atualizarPaineis();
      desenhar();
    }
  };
  const mudanca = ev => {
    const s = ev.target.closest('[data-plantio-cal]');
    if (s) definirPlantio(Number(s.dataset.zona), s.dataset.plantioCal, s.value);
    const q = ev.target.closest('[data-qtd-ano]');
    if (q) {
      const [zid, e] = q.dataset.qtdAno.split('|'), ent = decodeURIComponent(e);
      depoisDoClique(() => { if (zonaPorId(Number(zid))?.plantas?.includes(ent)) definirQuantidade(ent, q.value, Number(zid)); });   // o clique pode ter tirado a planta
    }
  };
  // lembra quais grupos a pessoa abriu ou fechou (o painel é redesenhado o tempo todo)
  $('painelCal').addEventListener('toggle', ev => {
    const d = ev.target;
    if (d.dataset && d.dataset.chave) abertoTarefas.set(d.dataset.chave, d.open);
  }, true);
  $('zPlantio').addEventListener('click', cliqueComo);   // cartão da planta: "Começo"
  for (const id of ['faixaMeses', 'areaAno', 'painelCal', 'zAno']) {
    $(id).addEventListener('click', clique);
    $(id).addEventListener('change', mudanca);
  }
}
