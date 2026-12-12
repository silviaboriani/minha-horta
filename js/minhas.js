'use strict';

// =====================================================================
//  Minha Horta — aba "Minhas Plantas", com duas partes:
//  • Horta: o que está nos canteiros, mês a mês (por canteiro ou por planta).
//    Cada planta abre um quadro com foto, informações, "começo com sementes
//    ou mudas" e um checklist (marcar registra no Diário; desmarcar tira).
//  • Estufa: as bandejas de mudas — semear, acompanhar as semanas, aclimatar
//    e levar ao canteiro quando a muda fica pronta. As bandejas são as
//    semeaduras do Diário que ainda não foram para um canteiro.
//  O plano dos canteiros não conta mais a bandeja: a planta vai para o
//  canteiro como semente (semeada direto) ou como muda (comprada ou da Estufa).
// =====================================================================

let vistaMinhas = (() => { try { return localStorage.getItem('horta.vistaMinhas') === 'planta' ? 'planta' : 'canteiro'; } catch { return 'canteiro'; } })();
let lugarMinhas = 'horta';         // 'horta' (os canteiros) ou 'estufa' (as bandejas de mudas)
const abertasMinhas = new Set();   // plantas com o quadro aberto ("zonaId|entrada")

// ---------------------------------------------------------------------
//  Lógica (puras sobre os dados)
// ---------------------------------------------------------------------

// Dá para escolher entre sementes e mudas? Nas de muda e "tanto faz", e nas de semear direto que se acham em muda
// (folhas, ervas, frutos e flores: calêndula, rúcula, abóbora…). Não: raízes (cenoura, rabanete), feijões, milho e grãos,
// que não aguentam o transplante, nem alho, batata, estacas (que já se plantam de dente, pedaço ou muda).
const CATS_MUDA_DO_DIRETO = ['folhas', 'ervas', 'frutos', 'flores'];
const aceitaMuda = p => !!p && (p.forma === 'muda' || p.forma === 'ambos' || (p.forma === 'direto' && CATS_MUDA_DO_DIRETO.includes(p.cat)));
// Como a planta vai para este canteiro: 'semente' (semeada direto) ou 'muda' (comprada ou da Estufa).
// Sem escolha: as de muda (tomate, couve…) começam como muda; as outras, como semente.
function comecoDe(z, entrada, p) {
  if (!aceitaMuda(p)) return 'semente';
  const c = z.comeco?.[entrada];
  return c === 'muda' || c === 'semente' ? c : p.forma === 'muda' ? 'muda' : 'semente';
}
// Semeia direto no canteiro? (as de dente, pedaço ou estaca são "plantadas")
const semeiaNoCanteiro = (p, comeco) => comeco !== 'muda' && ['direto', 'ambos', 'muda'].includes(p.forma);

// Os passos de uma plantação, com o mês de cada um (pura)
function passosDaPlanta(p, inicio, comeco) {
  const ci = cicloDe(p), muda = comeco === 'muda' && aceitaMuda(p);
  const passos = [];
  if (muda) passos.push({ id: 'comprar', texto: 'Ter as mudas (compradas ou da Estufa)', mes: inicio, tipo: 'nota' });
  passos.push({ id: 'plantar', texto: semeiaNoCanteiro(p, comeco) ? 'Semear no canteiro' : 'Plantar no canteiro', mes: inicio, tipo: 'plantio' });
  if (p.tutor) passos.push({ id: 'tutor', texto: 'Colocar o tutor', mes: mesMais(inicio, 1), tipo: 'nota' });
  if (!ehFlor(p)) passos.push({ id: 'colher', texto: p.perene ? 'Colher (perene: o ano todo)' : 'Colher', mes: mesMais(inicio, ci.c0),
    ate: p.perene ? null : mesMais(inicio, ci.c1), tipo: 'colheita' });
  return passos;
}

// Em que fase a plantação está no mês m: 'plantar', 'crescendo', 'colher', 'florindo' ou null (fora do canteiro)
function faseNoMes(p, inicio, m) {
  const st = statusNoMes(p, inicio, m);
  return st ? statusVisto(p, st) : null;
}

// As etapas da planta, em ordem, para a linha de pontos (pura): semear/plantar → crescer → colher (ou florir).
// O mês vai embaixo de cada etapa, menos em "crescer" (fica entre o plantar e o colher).
function etapasDaPlanta(p, inicio, comeco) {
  return [
    { id: 'plantar', nome: semeiaNoCanteiro(p, comeco) ? 'semear' : 'plantar', mes: inicio },
    { id: 'crescendo', nome: 'crescer', mes: null },
    { id: 'colher', nome: ehFlor(p) ? 'florir' : 'colher', mes: mesMais(inicio, cicloDe(p).c0) },
  ];
}
// Em qual etapa a fase do mês cai (pura): 'florindo' conta como 'colher'
const etapaDaFase = (etapas, fase) => etapas.findIndex(x => x.id === (fase === 'florindo' ? 'colher' : fase));
function htmlEtapas(p, inicio, comeco, fase) {
  const etapas = etapasDaPlanta(p, inicio, comeco), atual = etapaDaFase(etapas, fase);
  return `<div class="mp-etapas" style="--n:${etapas.length}">${etapas.map((x, i) =>
    `<span class="mp-etapa ${i < atual ? 'feita' : i === atual ? 'agora' : ''}"><span class="nome">${x.nome}</span><span class="ponto"></span><span class="mes">${x.mes ? MESES_CURTOS[x.mes - 1] : ''}</span></span>`).join('')}</div>`;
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
      lista.push({ z, e, comeco: comecoDe(z, e.entrada, e.p), fase: faseNoMes(e.p, e.inicio, m) });
    }
  }
  return lista;
}

// ---------------------------------------------------------------------
//  Estufa (puras sobre os dados)
// ---------------------------------------------------------------------

// As bandejas na Estufa: semeaduras do Diário (até 150 dias) que ainda não foram para um canteiro nem foram tiradas
function bandejasNaEstufa(diario = estado.diario, hoje = hojeISO()) {
  return diario
    .filter(r => r.tipo === 'semeadura' && r.planta && !r.fim && diasEntre(r.data, hoje) >= 0 && diasEntre(r.data, hoje) <= 150)
    // semeaduras antigas (feitas para um canteiro): já plantadas nele
    .filter(r => !(r.zona && diario.some(q => q.tipo === 'plantio' && q.planta === r.planta && q.zona === r.zona && q.data >= r.data)))
    .sort((a, b) => a.data.localeCompare(b.data));
}
// Em que ponto está uma bandeja semeada há "dias" dias (pura)
function estadoDaBandeja(p, dias) {
  const [d0, d1] = diasBandeja(p);
  const etapa = dias < 7 ? 'semente' : dias >= d0 ? 'pronta' : dias >= d0 - 7 ? 'aclimatar' : 'broto';
  return { etapa, dias, d0, d1, semana: Math.max(1, Math.ceil(dias / 7)), semanas: Math.ceil(d1 / 7) };
}
// Bom para semear na Estufa no mês m: plantas de muda (ou "tanto faz") na época de semear; as da Minha Lista primeiro
function bomParaSemear(m) {
  return todasPlantas().filter(p => (p.forma === 'muda' || p.forma === 'ambos') && !p.perene && p.sem.includes(m))
    .sort((a, b) => (naLista(b.id) - naLista(a.id)) || a.nome.localeCompare(b.nome, 'pt'));
}
// O próximo mês bom para semear a planta, a contar do mês de agora (ou null, sem época no Catálogo)
function proximoMesDeSemear(p, mesHoje) {
  for (let k = 0; k < 12; k++) if ((p.sem || []).includes(mesMais(mesHoje, k))) return mesMais(mesHoje, k);
  return null;
}
// As plantas que nascem de semente, para "+ outra planta": pelo próximo mês bom (a começar de agora), depois pelo nome (pura)
function opcoesParaSemear(mesHoje, plantas = todasPlantas()) {
  const distancia = p => { const m = proximoMesDeSemear(p, mesHoje); return m == null ? 99 : (m - mesHoje + 12) % 12; };
  return plantas.filter(p => ['muda', 'ambos', 'direto'].includes(p.forma))
    .map(p => ({ p, d: distancia(p) }))
    .sort((a, b) => a.d - b.d || a.p.nome.localeCompare(b.p.nome, 'pt'))
    .map(({ p, d }) => ({ valor: p.id, texto: `${p.emoji || '🌱'} ${p.nome}`, tambem: (p.alias || []).join(' '),
      grupo: d === 99 ? 'Sem época no Catálogo' : MESES[mesMais(mesHoje, d) - 1] + (d === 0 ? ' (agora)' : '') }));
}
const ICONE_BANDEJA = { semente: '🌰', broto: '🌱', aclimatar: '🌱', pronta: '🪴' };

// ---------------------------------------------------------------------
//  Ações (eventos chamam estas)
// ---------------------------------------------------------------------

function trocarComeco(zonaId, entrada) {
  const z = zonaPorId(zonaId), p = plantaPorId(idDaEntrada(entrada));
  if (!z || !aceitaMuda(p)) return;
  registrar();
  z.comeco = z.comeco || {};
  z.comeco[entrada] = comecoDe(z, entrada, p) === 'muda' ? 'semente' : 'muda';
  mudou();
  avisarOk(`${nomePlanta(entrada)}: ${z.comeco[entrada] === 'muda' ? '🌱 vai como muda (comprada ou da Estufa)' : '🌰 vou semear direto no canteiro'}.`);
}

async function marcarPasso(zonaId, entrada, passoId) {
  const z = zonaPorId(zonaId), p = plantaPorId(idDaEntrada(entrada));
  if (!z || !p) return;
  const e = (analiseHorta().entradasPorZona[z.id] || []).find(x => x.entrada === entrada);
  const comeco = comecoDe(z, entrada, p), pv = comoVaiProCanteiro(p, comeco);
  const passos = passosDaPlanta(pv, e ? e.inicio : inicioDe(z, entrada, pv), comeco);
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
function abrirEstufa() {
  lugarMinhas = 'estufa';
  if (modo !== 'minhas') trocarModo('minhas'); else renderMinhas();
}

// Estufa: semear uma bandeja (vira uma semeadura no Diário)
async function semearNaEstufa(id) {
  const p = plantaPorId(id);
  if (!p) return;
  const v = await perguntar({ titulo: `Semear ${p.nome}`, texto: 'Quantas células (ou copinhos) você vai semear?', ok: '🌰 Semear', campo: { valor: '12' } });
  if (v === null) return;
  const n = Math.round(Number(String(v).replace(',', '.')));
  if (!(n > 0)) { avisarErro('Escreva quantas células, por exemplo 12.'); return; }
  registrar();
  estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: p.id, qtd: n, unidade: 'células', estufa: true }));
  mudou();
  avisarOk(`🌰 ${p.nome}: ${n} células na Estufa. Fica pronta em ${diasBandeja(p).join('–')} dias. (Ctrl+Z desfaz)`);
}
async function semearOutra() {
  const opcoes = opcoesParaSemear(new Date().getMonth() + 1);
  const v = await perguntar({ titulo: 'Semear outra planta', ok: 'Escolher', campo: { placeholder: 'Buscar no Catálogo… ex.: pimentão', opcoes },
    texto: 'Qual planta você vai semear? As plantas estão separadas pelo melhor mês para semear, a começar por agora.' });
  if (!v) return;
  const id = plantaPorId(v) ? v : encontrarPlanta(v);
  if (!id) { avisarErro(`Não achei “${v}” no Catálogo.`); return; }
  semearNaEstufa(id);
}
// Estufa: a muda vai para um canteiro — entra no plano dele como muda, neste mês, e o plantio vai para o Diário
function levarAoCanteiro(rid, zonaId) {
  const r = estado.diario.find(x => x.id === rid), z = zonaPorId(zonaId), p = r && plantaPorId(r.planta);
  if (!r || !z || !p) return;
  // semeadura antiga, feita para este canteiro: a planta já está no plano dele
  let entrada = r.zona === z.id && r.entrada && (z.plantas || []).includes(r.entrada) ? r.entrada : null;
  registrar();
  if (!entrada) {
    entrada = p.id; let n = 2;
    while ((z.plantas || []).includes(entrada)) entrada = `${p.id}#${n++}`;
    z.plantas = [...(z.plantas || []), entrada];
  }
  z.plantio = z.plantio || {}; z.plantio[entrada] = new Date().getMonth() + 1;
  z.comeco = z.comeco || {}; z.comeco[entrada] = 'muda';
  r.fim = hojeISO(); r.levadaPara = z.id;
  estado.diario.push(novoRegistro({ tipo: 'nota', zona: z.id, planta: p.id, entrada, passo: 'comprar', texto: 'Mudas da Estufa.' }));
  estado.diario.push(novoRegistro({ tipo: 'plantio', zona: z.id, planta: p.id, entrada, passo: 'plantar', qtd: z.qtd?.[entrada] || null }));
  mudou();
  avisarOk(`🪴 ${p.nome} foi para o ${z.nome} — está em Minhas Plantas › Horta. (Ctrl+Z desfaz)`);
}
async function tirarDaEstufa(rid) {
  const r = estado.diario.find(x => x.id === rid);
  if (!r || !(await perguntar({ titulo: `Tirar ${nomePlanta(r.planta)} da Estufa?`, texto: 'Para bandejas que não vingaram ou que você deu para alguém. O registro da semeadura continua no Diário.', ok: 'Tirar' }))) return;
  registrar();
  r.fim = hojeISO();
  mudou();
  avisar(`${nomePlanta(r.planta)} saiu da Estufa. (Ctrl+Z desfaz)`);
}

// ---------------------------------------------------------------------
//  Tela: Horta
// ---------------------------------------------------------------------

const TXT_FASE = { plantar: 'plantar agora', crescendo: 'crescendo', colher: 'colher agora', florindo: 'florindo' };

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
  const chave = escapar(`${z.id}|${e.entrada}`);
  return `<div class="mp-quadro">
    ${foto ? `<img class="mp-foto" src="${foto.arquivo}" alt="${escapar(p.nome)}" loading="lazy" title="Foto: ${escapar(foto.autor)} (${escapar(foto.licenca)})">` : ''}
    <div class="mp-info">
      ${aceitaMuda(p) ? `<div class="mp-comeco-escolha">Vai para o canteiro como:
        <button class="${comeco === 'semente' ? 'ativo' : ''}" data-mp-comeco="${chave}" data-valor="semente">🌰 Sementes</button>
        <button class="${comeco === 'muda' ? 'ativo' : ''}" data-mp-comeco="${chave}" data-valor="muda">🌱 Mudas</button></div>
        ${comeco === 'semente' && p.forma === 'muda' ? '<p class="nota">Esta planta costuma começar em bandeja; semeada direto no canteiro, a colheita fica mais para frente. Para fazer mudas, use a <button class="link" data-mp-estufa>Estufa</button>.</p>' : ''}` : ''}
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
function htmlItemPlanta({ z, e, comeco, fase }, rotulo) {
  const p = e.p, k = `${z.id}|${e.entrada}`, chave = escapar(k), aberto = abertasMinhas.has(k);
  const passos = passosDaPlanta(p, e.inicio, comeco);
  const proximo = passos.find(ps => !registroDoPasso(z, e.entrada, ps, undefined, undefined, passos[0].mes));
  const sub = `${e.qtd ? `${e.qtd} pés · ` : ''}${proximo ? `próximo: ${escapar(proximo.texto.toLowerCase())} (${MESES_CURTOS[proximo.mes - 1]})` : 'tudo feito ✓'}`;
  return `<li class="mp-item ${aberto ? 'aberto' : ''}">
    <div class="mp-linha">
      <button class="mp-abrir" data-mp-abrir="${chave}" aria-expanded="${aberto}">
        <span class="mp-ic">${p.emoji || '🌱'}</span>
        <span class="mp-texto"><span class="mp-nome">${escapar(rotulo)}</span><span class="mp-sub">${sub}</span></span>
        <span class="mp-fase f-${fase}">${TXT_FASE[fase]}</span>
      </button>
      ${aceitaMuda(p) ? `<button class="mp-comeco" data-mp-comeco="${chave}" title="${comeco === 'muda' ? 'Vai como muda (clique para semear direto)' : 'Vou semear direto (clique para ir como muda)'}">${comeco === 'muda' ? '🌱' : '🌰'}</button>` : '<span class="mp-comeco vazio"></span>'}
    </div>
    ${htmlEtapas(p, e.inicio, comeco, fase)}
    ${aberto ? htmlQuadroPlanta(z, e, comeco) : ''}
  </li>`;
}

function htmlHorta() {
  const m = mesSol + 1, todas = plantacoes(m);
  const noCanteiro = todas.filter(x => x.fase);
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
        <ul>${itens.map(x => htmlItemPlanta(x, rotuloEntrada(z, x.e.entrada))).join('')}</ul></section>`;
    }).join('');
  } else {
    const porPlanta = new Map();
    for (const x of noCanteiro) (porPlanta.get(x.e.p.id) || porPlanta.set(x.e.p.id, []).get(x.e.p.id)).push(x);
    corpo = [...porPlanta].sort((a, b) => a[1][0].e.p.nome.localeCompare(b[1][0].e.p.nome, 'pt')).map(([, itens]) => {
      const p = itens[0].e.p, pes = itens.reduce((s, x) => s + (x.e.qtd || 0), 0);
      return `<section class="mp-cartao"><h3>${p.emoji || '🌱'} ${escapar(p.nome)}<span class="mp-cab">${itens.length} ${itens.length === 1 ? 'canteiro' : 'canteiros'}${pes ? ` · ${pes} pés` : ''}</span></h3>
        <ul>${itens.map(x => htmlItemPlanta(x, x.z.nome)).join('')}</ul></section>`;
    }).join('');
  }
  if (todas.length && !noCanteiro.length) corpo = `<p class="mp-vazio">Nada nos canteiros em ${MESES[mesSol].toLowerCase()}.</p>` + corpo;
  const livres = todas.length ? zonasPlantaveis().filter(z => !noCanteiro.some(x => x.z === z)).sort(ordemNome) : [];
  return `<div class="mp-grade">${corpo}</div>
    ${livres.length ? `<p class="mp-livres">○ Livres em ${MESES[mesSol].toLowerCase()}: ${livres.map(z => `<button class="link" data-mp-horta="${z.id}">${escapar(z.nome)}</button>`).join(', ')} — ${TXT.clique.toLowerCase()} para ver o que plantar.</p>` : ''}`;
}

// ---------------------------------------------------------------------
//  Tela: Estufa
// ---------------------------------------------------------------------

function htmlBandeja(r, hoje) {
  const p = plantaPorId(r.planta);
  if (!p) return '';
  const st = estadoDaBandeja(p, diasEntre(r.data, hoje)), n = r.qtd || 12, mostrar = Math.min(n, 24);
  const celulas = Array.from({ length: mostrar }, () => `<span>${ICONE_BANDEJA[st.etapa]}</span>`).join('') + (n > mostrar ? `<span class="mais">+${n - mostrar}</span>` : '');
  const quando = st.etapa === 'semente' ? `germina em ~${Math.max(1, 7 - st.dias)} ${7 - st.dias === 1 ? 'dia' : 'dias'}`
    : st.semana > st.semanas ? `${st.semana}ª semana — leve logo ao canteiro` : `semana ${st.semana} de ~${st.semanas}`;
  const aviso = st.etapa === 'pronta' ? '<span class="es-tag pronta">✓ pronta para o canteiro</span>'
    : st.etapa === 'aclimatar' ? `<span class="es-tag aclimatar">🌤️ aclimatar: algumas horas por dia ao sol e ao vento · pronta em ~${st.d0 - st.dias} dias</span>` : '';
  const canteiros = zonasPlantaveis().sort(ordemNome);
  const levar = canteiros.length ? `<div class="es-levar"><select data-es-zona="${escapar(r.id)}" aria-label="Canteiro">${canteiros.map(z =>
    `<option value="${z.id}" ${z.id === r.zona ? 'selected' : ''}>${escapar(z.nome)}</option>`).join('')}</select>
    <button class="${st.etapa === 'pronta' ? 'principal' : ''}" data-es-levar="${escapar(r.id)}">Levar ao canteiro ›</button></div>` : '';
  return `<div class="es-bandeja ${st.etapa}">
    <div class="es-cab"><b>${escapar(p.emoji || '🌱')} ${escapar(p.nome)}</b><button class="es-tirar" data-es-tirar="${escapar(r.id)}" title="Tirar da Estufa">×</button></div>
    <div class="es-celulas">${celulas}</div>
    <div class="sub">semeado ${diaMes(r.data)} · ${n} células · ${quando}</div>
    ${aviso}${levar}
  </div>`;
}

function htmlEstufa() {
  const hoje = hojeISO(), m = new Date().getMonth() + 1, bandejas = bandejasNaEstufa(estado.diario, hoje);
  const frio = mesesFrioBandeja().includes(m);
  const naEstufa = new Set(bandejas.map(r => r.planta));
  const sugestoes = bomParaSemear(m).slice(0, 12).sort((a, b) => naEstufa.has(a.id) - naEstufa.has(b.id));
  return `<div class="estufa">
      <div class="es-teto">🪴 Minha estufa</div>
      ${frio && bandejas.length ? '<p class="es-frio">❄️ Noites frias: guarde as bandejas em lugar protegido (dentro de casa ou numa estufinha) — no frio as mudas podem levar 1–2 semanas a mais.</p>' : ''}
      <div class="es-prateleira">${bandejas.length ? bandejas.map(r => htmlBandeja(r, hoje)).join('')
        : '<p class="es-vazia">A estufa está vazia. Escolha embaixo o que semear 🌰</p>'}</div>
    </div>
    <section class="es-semear"><b>🌰 Bom para semear agora (${MESES[m - 1].toLowerCase()})</b> <span class="sub">— ${TXT.clique.toLowerCase()} para começar uma bandeja</span>
      <div class="es-chips">${sugestoes.map(p => naEstufa.has(p.id)
        ? `<button class="na-estufa" data-es-semear="${escapar(p.id)}" title="Já tem uma bandeja na estufa — clique para semear outra leva">✓ ${escapar(p.nome)} <small>na estufa</small></button>`
        : `<button data-es-semear="${escapar(p.id)}">${escapar(p.emoji || '🌱')} ${escapar(p.nome)}${naLista(p.id) ? ' ★' : ''}</button>`).join('')}
        <button class="es-outra" data-es-outra>+ outra planta</button></div>
    </section>`;
}

// Resumo da Estufa no painel de tarefas da aba Horta
function htmlEstufaResumo() {
  const hoje = hojeISO(), bandejas = bandejasNaEstufa(estado.diario, hoje);
  const itens = bandejas.map(r => {
    const p = plantaPorId(r.planta);
    if (!p) return '';
    const st = estadoDaBandeja(p, diasEntre(r.data, hoje));
    const txt = st.etapa === 'pronta' ? '✓ pronta para o canteiro' : st.etapa === 'aclimatar' ? '🌤️ aclimatar esta semana' : st.etapa === 'semente' ? 'germinando' : `semana ${st.semana} de ~${st.semanas}`;
    return `<li data-abrir-estufa><span class="e">${ICONE_BANDEJA[st.etapa]}</span><span><b>${escapar(p.nome)}</b><div class="sub">${txt}</div></span></li>`;
  }).filter(Boolean);
  return `<details class="tarefas" data-chave="estufa" ${estaAberto('estufa', itens.some(x => x.includes('pronta') || x.includes('aclimatar'))) ? 'open' : ''}>
    <summary>🪴 Estufa <span class="qtd">${itens.length}</span></summary>
    ${itens.length ? `<ul>${itens.join('')}</ul>` : '<p class="nota">Nenhuma bandeja de mudas.</p>'}
    <button class="link" data-abrir-estufa>Abrir a Estufa ›</button>
  </details>`;
}

// ---------------------------------------------------------------------
//  Tela da aba
// ---------------------------------------------------------------------

function renderMinhas() {
  const box = $('areaMinhas');
  if (!box || modo !== 'minhas') return;
  const naHorta = lugarMinhas === 'horta';
  box.innerHTML = `<div class="mp-topo">
      <h2>Minhas Plantas</h2>
      <div class="seg mp-lugar"><button class="${naHorta ? 'ativa' : ''}" data-mp-lugar="horta">Horta</button><button class="${naHorta ? '' : 'ativa'}" data-mp-lugar="estufa">Estufa</button></div>
      ${naHorta ? `<div class="seg mp-vista"><button class="${vistaMinhas === 'canteiro' ? 'ativa' : ''}" data-mp-vista="canteiro">Por canteiro</button><button class="${vistaMinhas === 'planta' ? 'ativa' : ''}" data-mp-vista="planta">Por planta</button></div>
      <div class="mp-mes"><button data-mp-mes="-1" title="Mês anterior">‹</button><b>${MESES[mesSol]}</b><button data-mp-mes="1" title="Próximo mês">›</button></div>` : ''}
    </div>
    ${naHorta ? htmlHorta() : htmlEstufa()}`;
}

// "12|alface#2" → [12, "alface#2"] (só o primeiro "|" separa: o nome pode ter outro)
const partirChave = k => { const i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };
function montarMinhas() {
  $('areaMinhas').addEventListener('click', ev => {
    const b = ev.target.closest('[data-mp-abrir], [data-mp-comeco], [data-mp-vista], [data-mp-mes], [data-mp-horta], [data-mp-lugar], [data-mp-estufa], [data-es-semear], [data-es-outra], [data-es-levar], [data-es-tirar]');
    if (!b) return;
    const d = b.dataset;
    if (d.mpAbrir) {
      if (abertasMinhas.has(d.mpAbrir)) abertasMinhas.delete(d.mpAbrir); else abertasMinhas.add(d.mpAbrir);
      renderMinhas();
    } else if (d.mpComeco) {
      const [zonaId, entrada] = partirChave(d.mpComeco), z = zonaPorId(Number(zonaId));
      if (d.valor && z && comecoDe(z, entrada, plantaPorId(idDaEntrada(entrada))) === d.valor) return;   // já está assim
      trocarComeco(Number(zonaId), entrada);
    } else if (d.mpVista) {
      vistaMinhas = d.mpVista;
      try { localStorage.setItem('horta.vistaMinhas', vistaMinhas); } catch { /* só nesta sessão */ }
      renderMinhas();
    } else if (d.mpLugar) { lugarMinhas = d.mpLugar; renderMinhas(); }
    else if (d.mpEstufa !== undefined) abrirEstufa();
    else if (d.mpMes) escolherMes(mesSol + Number(d.mpMes));
    else if (d.mpHorta) abrirNaHorta(Number(d.mpHorta));
    else if (d.esSemear) semearNaEstufa(d.esSemear);
    else if (d.esOutra !== undefined) semearOutra();
    else if (d.esLevar) levarAoCanteiro(d.esLevar, Number($('areaMinhas').querySelector(`[data-es-zona="${CSS.escape(d.esLevar)}"]`)?.value));
    else if (d.esTirar) tirarDaEstufa(d.esTirar);
  });
  $('areaMinhas').addEventListener('change', ev => {
    const c = ev.target.closest('[data-mp-passo]');
    if (!c) return;
    const [zonaId, entrada] = partirChave(c.dataset.mpPasso);
    marcarPasso(Number(zonaId), entrada, c.dataset.passo);
  });
  // "Abrir a Estufa" no painel de tarefas da aba Horta
  document.addEventListener('click', ev => { if (ev.target.closest('[data-abrir-estufa]')) abrirEstufa(); });
}
