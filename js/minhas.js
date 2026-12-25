'use strict';

// =====================================================================
//  Minha Horta — aba "Minhas Plantas", com duas partes:
//  • Horta: o que está nos canteiros, mês a mês (por canteiro ou por planta).
//    Cada planta abre um quadro com foto, informações, "começo com sementes
//    ou mudas" e um checklist (marcar registra no Diário; desmarcar tira).
//  • Estufa (aba própria no menu do alto; as bandejas também aparecem em Minhas Plantas): as bandejas de mudas — semear, acompanhar as semanas, aclimatar
//    e levar ao canteiro quando a muda fica pronta. As bandejas são as
//    semeaduras do Diário que ainda não foram para um canteiro.
//    No painel da direita, as sementes (as que tenho, os favoritos ou todas), pelo mês
//    de semear, com onde semear (estufa ou direto no canteiro).
//  O plano dos canteiros não conta mais a bandeja: a planta vai para o
//  canteiro como semente (semeada direto) ou como muda (comprada ou da Estufa).
// =====================================================================

let vistaMinhas = (() => { try { return localStorage.getItem('horta.vistaMinhas') === 'planta' ? 'planta' : 'canteiro'; } catch { return 'canteiro'; } })();
let ordemPlanoEstufa = (() => { try { return localStorage.getItem('horta.ordemPlanoEstufa') === 'tempo' ? 'tempo' : 'planta'; } catch { return 'planta'; } })();   // Estufa › Ano
let filtroSementes = null;         // painel da Estufa: 'sugestao' | 'tenho' | 'favoritos' | 'todos' (null: decide ao abrir)
let buscaSementes = '';
let plantaMinhas = null;           // planta escolhida, mostrada no painel da direita ("zonaId|entrada")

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
      lista.push({ z, e, comeco: comecoDe(z, e.entrada, e.p), fase: (st => (st ? statusVisto(e.p, st) : null))(statusNaFaixa(e, m)) });
    }
  }
  return lista;
}

// ---------------------------------------------------------------------
//  Estufa (puras sobre os dados)
// ---------------------------------------------------------------------

// As bandejas na Estufa: semeaduras do Diário (até 150 dias) que ainda não foram para um canteiro nem foram tiradas
// Já plantada no canteiro (zona) depois de semeada a bandeja r?
// plantio vindo de OUTRA bandeja (q.bandeja) não conta: duas bandejas iguais para o mesmo canteiro vão cada uma na sua vez
const plantadaDepois = (r, zona, diario = estado.diario) => diario.some(q => q.tipo === 'plantio' && q.planta === r.planta && q.zona === zona && q.data >= r.data && (!q.bandeja || q.bandeja === r.id));
function bandejasNaEstufa(diario = estado.diario, hoje = hojeISO()) {
  return diario
    .filter(r => r.tipo === 'semeadura' && r.planta && !r.fim && diasEntre(r.data, hoje) >= 0 && diasEntre(r.data, hoje) <= 150)
    // semeaduras antigas (feitas para um canteiro): já plantadas nele; com vários canteiros, só quando todos já foram
    .filter(r => !(r.destinos?.length ? r.destinos.every(d => plantadaDepois(r, d.zona, diario)) : r.zona && plantadaDepois(r, r.zona, diario)))
    .sort((a, b) => a.data.localeCompare(b.data));
}
// Em que ponto está uma bandeja semeada há "dias" dias (pura)
function estadoDaBandeja(p, dias) {
  const [d0, d1] = diasBandeja(p);
  const etapa = dias < 7 ? 'semente' : dias >= d0 ? 'pronta' : dias >= d0 - 7 ? 'aclimatar' : 'broto';
  return { etapa, dias, d0, d1, semana: Math.max(1, Math.ceil(dias / 7)), semanas: Math.ceil(d1 / 7) };
}
// O próximo mês bom para semear a planta, a contar do mês de agora (ou null, sem época no Catálogo)
function proximoMesDeSemear(p, mesHoje) {
  for (let k = 0; k < 12; k++) if ((p.sem || []).includes(mesMais(mesHoje, k))) return mesMais(mesHoje, k);
  return null;
}
// Onde semear (pura): 'estufa' (planta de muda), 'canteiro' (direto) ou 'ambos'; null se não nasce de semente
const ONDE_SEMEAR = { muda: 'estufa', direto: 'canteiro', ambos: 'ambos' };
const ondeSemear = p => (!p.perene && ONDE_SEMEAR[p.forma]) || null;   // perene: planta-se uma vez, fica fora
const TXT_ONDE = { estufa: '🪴 na estufa', canteiro: '🌱 direto no canteiro', ambos: '🪴 estufa ou 🌱 canteiro' };
const temSemente = (id, e = estado) => (e.sementes || []).includes(id);
const comecaNaBandeja = p => ['estufa', 'ambos'].includes(ondeSemear(p));
const quantasTenho = (e = estado) => (e.sementes || []).filter(id => plantaPorId(id)).length;   // "🌰 tenho para plantar"

// As plantas da lista da Estufa (pura): todas (semente, dente, rama… tudo dá para começar na bandeja), pelo filtro e pela busca,
// em ordem do próximo mês bom de semear (a começar de agora), depois pelo nome; cada uma com o título do mês
function listaDeSementes(filtro, busca, mesHoje, plantas = todasPlantas(), e = estado) {
  const palavras = normalizar(busca || '').split(' ').filter(Boolean);
  const epoca = p => (p.sem || []).includes(mesHoje);   // boa para semear agora
  return plantas.filter(p => (filtro === 'tenho' ? temSemente(p.id, e) : filtro === 'favoritos' ? (e.minhaLista || []).includes(p.id) : true)
      && palavras.every(w => normalizar(`${p.nome} ${(p.alias || []).join(' ')}`).includes(w)))
    .sort((a, b) => epoca(b) - epoca(a) || a.nome.localeCompare(b.nome, 'pt'))
    .map(p => ({ p, grupo: epoca(p) ? 'Boas para esta época' : 'Outras' }));   // os meses de semear ficam só no Catálogo
}
// As sementes que tenho e que estão na época de semear no mês m (para as tarefas do mês)
const sementesParaAgora = (m, e = estado) => todasPlantas(e).filter(p => temSemente(p.id, e) && ondeSemear(p) && (p.sem || []).includes(m));

// Não dá mais tempo de fazer a muda (pura): semeando hoje, ela só fica pronta (dias mínimos de bandeja)
// depois do fim do mês de plantar. Aí é comprar a muda pronta.
function semTempoDeMuda(p, inicio, hoje = hojeISO()) {
  const [a, m, d] = hoje.split('-').map(Number);
  const fim = new Date(a + (inicio < m ? 1 : 0), inicio, 0);   // último dia do mês de plantar
  return Math.round((fim - new Date(a, m - 1, d)) / 864e5) < diasBandeja(p)[0];
}
// Meses que a muda leva na bandeja (mín. 1)
const mesesNaBandeja = p => Math.max(1, Math.round((diasBandeja(p)[0] + diasBandeja(p)[1]) / 60 - 0.1));   // como mesesBandeja (ciclo.js)

// O que semear na bandeja agora para o plano dos canteiros (pura).
// Entra cada planta que vai para um canteiro como muda, com plantio daqui a 0…6 meses. "agora": o plantio é daqui a
// 0…(meses de bandeja) meses — semeando agora, a muda fica pronta perto do plantio (0 = já está atrasada);
// as outras são para mais adiante, com o mês de semear (semearEm).
// Fica de fora o que já tem bandeja na estufa e o que já foi plantado. A mesma planta em vários canteiros, no mesmo mês, vira uma linha só.
// Já foi plantada no canteiro há pouco (pura): um plantio no Diário nos últimos 90 dias
const plantadaHaPouco = (p, z, diario, hoje) => diario.some(r => r.tipo === 'plantio' && r.data && diasEntre(r.data, hoje) <= 90
  && r.planta === p.id && (r.zona === z.id || !r.zona));
function semearParaOPlano(zonas, entradasPorZona, mesHoje, naEstufa, diario = [], hoje = hojeISO(), pes = e => e.qtd || 1) {
  const porPlanta = new Map();
  for (const z of zonas) {
    for (const e of entradasPorZona[z.id] || []) {
      if (!e.p || e.comeco !== 'muda' || e.compra || !comecaNaBandeja(e.p) || naEstufa.has(e.p.id)) continue;
      const faltam = (e.inicio - mesHoje + 12) % 12;
      if (faltam > 6) continue;
      if (faltam === 0 && !(z.plantio?.[e.entrada] >= 1)) continue;   // sem mês escolhido: não está "atrasada"
      if (plantadaHaPouco(e.p, z, diario, hoje)) continue;
      if (faltam < mesesNaBandeja(e.p) && semTempoDeMuda(e.p, e.inicio, hoje)) continue;   // atrasada sem tempo: vai para 🛒 comprar mudas
      const chave = e.p.id + '|' + e.inicio;   // a mesma planta no mesmo mês de plantar
      const x = porPlanta.get(chave) || { p: e.p, zonas: [], pes: 0, faltam, mesPlantar: e.inicio };
      x.zonas.push(z); x.pes += pes(e, z);
      porPlanta.set(chave, x);
    }
  }
  return [...porPlanta.values()].map(x => ({ ...x, celulas: celulasPara(x.pes), atrasada: x.faltam === 0,
      agora: x.faltam <= mesesNaBandeja(x.p), semearEm: mesMais(x.mesPlantar, -mesesNaBandeja(x.p)) }))
    .sort((a, b) => a.faltam - b.faltam || a.p.nome.localeCompare(b.p.nome, 'pt'));
}
// Boas para semear agora (pura): todas as de bandeja na época deste mês (com ou sem semente), favoritas ★ primeiro;
// sem as do plano e as da estufa. Cada uma com o mês em que a muda vai para o canteiro.
// Plano da Estufa (puro): os plantios dos canteiros que começam como muda feita na bandeja
// → [{ z, e, p, semear, inicio, pes, celulas }]
function planoDaEstufa(zonas, entradasPorZona, pes = e => e.qtd || 1) {
  const l = [];
  for (const z of zonas) {
    for (const e of entradasPorZona[z.id] || []) {
      if (!e.p || e.p.perene || e.comeco !== 'muda' || e.compra || !(comecaNaBandeja(e.p) || e.viaEstufa)) continue;
      const n = pes(e, z);
      l.push({ z, e, p: e.p, semear: mesMais(e.inicio, -mesesNaBandeja(e.p)), inicio: e.inicio, pes: n, celulas: celulasPara(n) });
    }
  }
  return l;
}

function boasParaSemearAgora(mesHoje, fora, plantas = todasPlantas(), e = estado) {
  const peso = p => ((e.minhaLista || []).includes(p.id) ? 0 : 1);
  return plantas.filter(p => comecaNaBandeja(p) && (p.sem || []).includes(mesHoje) && !fora.has(p.id))
    .sort((a, b) => peso(a) - peso(b) || a.nome.localeCompare(b.nome, 'pt'))
    .map(p => ({ p, mesPlantar: mesDePlantarAMuda(p, mesHoje) }));
}
// Mês em que a muda semeada em mesHoje vai para o canteiro: depois do tempo de bandeja, no primeiro mês de transplante (pura)
function mesDePlantarAMuda(p, mesHoje) {
  const ok = mesesDeIrProCanteiro(p), mb = mesesNaBandeja(p);
  for (let k = mb; k < mb + 3; k++) if (ok.includes(mesMais(mesHoje, k))) return mesMais(mesHoje, k);   // até 2 meses de folga
  return mesMais(mesHoje, mb);
}
// As duas listas com os dados de agora; manterSemeadas: a lista ao lado mostra também as que já têm bandeja (com a plantinha marcada)
function sugestoesDaEstufa(manterSemeadas = false) {
  const m = new Date().getMonth() + 1, an = analiseHorta(), bandejas = bandejasNaEstufa();
  const naEstufa = manterSemeadas ? new Set() : new Set(bandejas.map(r => r.planta));
  const plano = semearParaOPlano(zonasPlantaveis().sort(ordemNome), an.entradasPorZona, m, naEstufa, estado.diario, hojeISO(), (e, z) => pesDaEntrada(an, z, e));
  const compradas = zonasPlantaveis().flatMap(z => (an.entradasPorZona[z.id] || []).filter(e => e.p && e.compra).map(e => e.p.id));
  const boas = boasParaSemearAgora(m, new Set([...naEstufa, ...plano.map(x => x.p.id), ...compradas]));   // [{ p, mesPlantar }]
  return { plano, boas };
}
const textoParaOPlano = x => `${x.atrasada ? 'já devia ter começado — semeie logo ou compre mudas' : `para plantar em ${MESES[x.mesPlantar - 1].toLowerCase()}`} · ${x.zonas.map(z => z.nome).join(', ')}`;

const ICONE_BANDEJA = { semente: 'estufa', broto: 'estufa', aclimatar: 'estufa', pronta: 'broto' };   // símbolo de cada etapa (pronta: vai como muda)

// ---------------------------------------------------------------------
//  Ações (eventos chamam estas)
// ---------------------------------------------------------------------

function trocarComeco(zonaId, entrada) {
  const z = zonaPorId(zonaId), p = plantaPorId(idDaEntrada(entrada));
  if (!z || !aceitaMuda(p)) return;
  registrar();
  z.comeco = z.comeco || {};
  z.comeco[entrada] = comecoDe(z, entrada, p) === 'muda' ? 'semente' : 'muda';
  if (z.compra) delete z.compra[entrada];   // escolha à mão: comprada ou da Estufa
  if (z.viaEstufa) delete z.viaEstufa[entrada];
  mudou();
  avisarOk(`${nomePlanta(entrada)}: ${z.comeco[entrada] === 'muda' ? '🌱 vai como muda (comprada ou da Estufa)' : '🌰 vou semear direto no canteiro'}.`);
}

// Escolha no menuzinho do calendário do canteiro: semear no canteiro, muda da Estufa ou muda comprada
function escolherComeco(zonaId, entrada, como) {
  const z = zonaPorId(zonaId);
  if (!z) return;
  registrar();
  z.comeco = { ...(z.comeco || {}), [entrada]: como === 'direto' ? 'semente' : 'muda' };
  z.compra = { ...(z.compra || {}) }; z.viaEstufa = { ...(z.viaEstufa || {}) };
  if (como === 'comprada') z.compra[entrada] = true; else delete z.compra[entrada];
  if (como === 'estufa') z.viaEstufa[entrada] = true; else delete z.viaEstufa[entrada];
  mudou();
  const p = plantaPorId(idDaEntrada(entrada)), e = (analiseHorta().entradasPorZona[z.id] || []).find(q => q.entrada === entrada);
  if (como === 'estufa' && p && e) {
    const msg = `${p.nome}: adicionada à Estufa — semear em ${MESES[mesMais(e.inicio, -mesesNaBandeja(p)) - 1].toLowerCase()}.`;
    avisarOk(msg);
  }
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
  if (modo !== 'estufa') trocarModo('estufa'); else renderMinhas();
  abrirPainelDetalhe();   // tela estreita: mostra a lista de sementes
}

// Estufa: semear uma bandeja (vira uma semeadura no Diário)
async function semearNaEstufa(id, celulas, mesPlantar = null, variedade = '') {
  const p = plantaPorId(id);
  if (!p) return;
  const v = await perguntar({ titulo: `Semear ${p.nome}`, texto: (mesPlantar || (p.sem || []).includes(new Date().getMonth() + 1) || !p.sem?.length ? '' : `⚠️ Melhor semear em ${faixaMeses(p.sem)}.<br>`) + 'Quantas células?' + (celulas > 0 ? `<br><small>Para seguir o plano: ${celulas} células.</small>` : ''), ok: '🌰 Semear', campo: { valor: String(celulas > 0 ? celulas : 12) } });
  if (v === null) return false;
  const n = Math.round(Number(String(v).replace(',', '.')));
  if (!(n > 0)) { avisarErro('Escreva quantas células, por exemplo 12.'); return false; }
  registrar();
  estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: p.id, qtd: n, unidade: 'células', estufa: true, ...destinoDoPlano(p.id, mesPlantar), ...(variedade ? { variedade } : {}) }));
  if (!temSemente(p.id)) estado.sementes = [...(estado.sementes || []), p.id];   // semeou: tem a semente
  mudou();
  avisarOk(`🌰 ${p.nome}: ${n} células na Estufa. Fica pronta em ${diasBandeja(p).join('–')} dias. (Ctrl+Z desfaz)`);
  return true;
}
// Ícones de traço (como a lupa da busca): 📋 planejados · 🌱 na estufa
const ICONE_PLANO = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="2"/><path d="M9 12h.01M13 12h2M9 16h.01M13 16h2"/></svg>';
const ICONE_SEMENTE = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c-3.5 3.5-6 7.5-6 11a6 6 0 0 0 12 0c0-3.5-2.5-7.5-6-11z"/><path d="M12 9v9"/></svg>';
const ICONE_ESTUFA = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10l9-6 9 6v10H3z"/><path d="M12 4v16M3 15h18"/></svg>';   // casinha de estufa (contorno)
// 📋 da lista: planejar a planta para o mês que está na tela 
// Botõezinhos para escolher o canteiro (cabem 2 ou 40: quebram linha e rolam); o escolhido fica em .pl-canteiro
// com o mês (1–12) em que a muda vai: bolinha de ocupação (○ livre ◐ cabe mais ● cheio) em cada canteiro
const htmlEscolherCanteiro = (zonas, atual = '', mes = null, naoSei = true) => `<div class="pl-escolha"><input type="hidden" class="pl-canteiro" value="${escapar(String(atual))}">
  <div class="pl-cants" role="radiogroup" aria-label="Canteiro">${[...(naoSei ? [{ id: '', nome: 'Ainda não sei', cor: '' }] : []), ...zonas].map(z =>
    `<button type="button" role="radio" class="${String(z.id) === String(atual) ? 'on' : ''}" aria-checked="${String(z.id) === String(atual)}" data-pl-cant="${z.id}">${z.cor ? `<span class="pl-cor" style="background:${escapar(z.cor)}"></span>` : ''}${escapar(z.nome)}${mes && z.id ? htmlOcupacao(z.id, mes) : ''}</button>`).join('')}</div>${mes ? `<div class="pl-legenda">${SVG_SITUACAO.livre} livre · ${SVG_SITUACAO.espaco} cabe mais · ${SVG_SITUACAO.cheio} cheio — em ${MESES[mes - 1].toLowerCase()}</div>` : ''}</div>`;
const htmlOcupacao = (zid, mes) => { const s = situacaoEspaco(zid, mes); return s ? `<span class="pl-sit ${s.tipo}" title="${s.nome}">${SVG_SITUACAO[s.tipo]}</span>` : ''; };
// Plantios postos num canteiro pela 📋 (origem 'prancheta') para semear no mês (1–12): [{ z, entrada }]
const daPrancheta = mes => planoDoMes(mes, bandejasNaEstufa()).semear.flatMap(g => g.falta).filter(x => x.z.origem?.[x.e.entrada] === 'prancheta');
// 📋 da lista: planejar a planta para o mês da tela. Pergunta o canteiro: com canteiro, entra nele como muda
// (o mesmo plano da Horta e do ✨); "Ainda não sei" fica só na Estufa. Pode repetir (outro canteiro); cada pacotinho tem ✕.
async function planejarPlanta(id, mes) {
  const p = plantaPorId(id);
  if (!p) return;
  const nomeMes = MESES[mes - 1].toLowerCase();
  const mesPl = mesMais(mes, mesesNaBandeja(p)), zonas = zonasPlantaveis().sort(ordemNome);
  const v = await perguntar({ titulo: `📋 Planejar ${p.nome}`, ok: '📋 Planejar',
    texto: `Para qual canteiro? A muda vai para lá em ${MESES[mesPl - 1].toLowerCase()}.`,
    corpo: htmlEscolherCanteiro(zonas, '', mesPl),
    ler: box => box.querySelector('.pl-canteiro').value });
  if (v === null) return;
  const z = v && zonaPorId(Number(v));
  registrar();
  if (z) {
    const entrada = chaveLivre(z, p.id);
    z.plantas = [...(z.plantas || []), entrada];
    for (const k of ['plantio', 'comeco', 'origem']) z[k] = z[k] || {};
    z.plantio[entrada] = mesPl; z.comeco[entrada] = 'muda'; z.origem[entrada] = 'prancheta';
  } else {
    estado.semearPlanejado = [...(estado.semearPlanejado || []), { id: 's' + Date.now().toString(36), planta: id, mes, ano: anoDoMes(mes) }];
  }
  mudou();
  avisarOk(`📋 ${p.nome}: planejada para ${nomeMes}${z ? `, vai ao ${z.nome}` : ''}. (Ctrl+Z desfaz)`);
}
// ✕ de um pacotinho planejado pela 📋 num canteiro: sai do plano e do canteiro
function tirarDaPrancheta(chave) {
  const [zonaId, entrada] = partirChave(chave), z = zonaPorId(Number(zonaId));
  if (!z || !(z.plantas || []).includes(entrada)) return;
  registrar(); tirarPlantio(z, entrada); mudou();
  avisarOk(`${nomePlanta(entrada)}: saiu do plano e do ${z.nome}. (Ctrl+Z desfaz)`);
}
// ✎ Nome da variedade de uma bandeja (vai para o Diário e para o plantio no canteiro); vazio tira
const perguntarVariedade = (p, atual) => perguntar({ titulo: `Variedade de ${p.nome}`, texto: 'Ex.: Cereja Preto. Deixe vazio para tirar.', ok: 'Salvar', campo: { valor: atual || '', placeholder: 'Nome da variedade' } });
async function nomearVariedade(rid) {
  const r = estado.diario.find(q => q.id === rid), p = r && plantaPorId(r.planta);
  if (!p) return;
  const v = await perguntarVariedade(p, r.variedade);
  if (v === null) return;
  const atual = estado.diario.find(q => q.id === rid);   // a horta pode ter sido trocada (nuvem) com a janela aberta
  if (!atual) return;
  const nome = v.trim().slice(0, 40);
  if (nome === (atual.variedade || '')) return;
  registrar();
  if (nome) atual.variedade = nome; else delete atual.variedade;
  mudou();
}
// ✎ Variedade de um pacotinho (ainda não semeado): "zona|entrada" (plantio do canteiro) ou "mao|id" (planejada à mão).
// Ao semear, vai para a bandeja.
const variedadeDoPacote = k => { const [a, b] = partirChave(k);
  return a === 'mao' ? (estado.semearPlanejado || []).find(s => s.id === b)?.variedade || '' : zonaPorId(Number(a))?.variedade?.[b] || ''; };
async function nomearVariedadePacote(k) {
  const [a, b] = partirChave(k), s = a === 'mao' && (estado.semearPlanejado || []).find(q => q.id === b), z = a !== 'mao' && zonaPorId(Number(a));
  const p = s ? plantaPorId(s.planta) : z && plantaPorId(idDaEntrada(b));
  if (!p) return;
  const v = await perguntarVariedade(p, variedadeDoPacote(k));
  if (v === null) return;
  const nome = v.trim().slice(0, 40);
  if (nome === variedadeDoPacote(k)) return;
  registrar();
  const alvo = s ? (estado.semearPlanejado || []).find(q => q.id === b) : zonaPorId(Number(a));   // de novo: a horta pode ter mudado (nuvem)
  if (!alvo) return;
  if (s) { if (nome) alvo.variedade = nome; else delete alvo.variedade; }
  else { alvo.variedade = { ...(alvo.variedade || {}) }; if (nome) alvo.variedade[b] = nome; else delete alvo.variedade[b]; }
  mudou();
}
function tirarPlanejada(id) {
  registrar();
  estado.semearPlanejado = (estado.semearPlanejado || []).filter(s => s.id !== id);
  mudou();
}
// Semear uma planejada à mão: pergunta as células, vira bandeja e sai do plano
async function semearPlanejada(id) {
  const s = (estado.semearPlanejado || []).find(q => q.id === id);
  if (!s || !(await semearNaEstufa(s.planta, 0, mesDePlantarAMuda(plantaPorId(s.planta), s.mes), s.variedade))) return;
  estado.semearPlanejado = estado.semearPlanejado.filter(q => q.id !== id);
  mudou();
}
// O canteiro do plano para uma bandeja nova desta planta: o grupo (mesmo mês de ir ao canteiro) mais próximo ainda sem bandeja
// (ou o do mês escolhido na linha da lista) e ainda não plantado
function destinoDoPlano(id, mesPlantar = null) {
  const an = analiseHorta(), m = new Date().getMonth() + 1, bandejas = bandejasNaEstufa(), hoje = hojeISO();
  const soltas = soltasPorPlanta(bandejas);
  const l = planoDaEstufa(zonasPlantaveis().sort(ordemNome), an.entradasPorZona).filter(x => x.p.id === id && !jaSemeado(x, bandejas, estado.diario, hoje, soltas)
    && !plantadaHaPouco(x.p, x.z, estado.diario, hoje) && (!mesPlantar || x.inicio === mesPlantar));
  if (!l.length) return {};
  const falta = x => (x.inicio - m + 12) % 12, perto = Math.min(...l.map(falta)), g = l.filter(x => falta(x) === perto);
  return { zona: g[0].z.id, entrada: g[0].e.entrada };   // uma bandeja por canteiro
}
// Plano da Estufa → bandeja de verdade: as células do plano, já ligadas ao canteiro e ao plantio
async function semearDoPlano(chaves) {
  const an = analiseHorta(), grupos = new Map();
  for (const k of chaves) {
    if (k.startsWith('mao|')) {   // planejada pela 📋 sem canteiro: bandeja solta
      const s = (estado.semearPlanejado || []).find(q => q.id === k.slice(4)), p = s && plantaPorId(s.planta);
      if (p) grupos.set(k, [{ mao: s, p, pes: 0 }]);
      continue;
    }
    const [zonaId, entrada] = partirChave(k), z = zonaPorId(Number(zonaId));
    const e = z && (an.entradasPorZona[z.id] || []).find(q => q.entrada === entrada);
    if (!e?.p) continue;
    const g = k;   // uma bandeja por canteiro
    if (!grupos.has(g)) grupos.set(g, []);
    grupos.get(g).push({ z, e, pes: pesDaEntrada(an, z, e) });
  }
  if (!grupos.size) return;
  // pergunta as células de cada bandeja, já com as do plano
  const lista = [...grupos.values()].map(l => ({ l, p: l[0].p || l[0].e.p, plano: l[0].mao ? 12 : celulasPara(l.reduce((s, x) => s + x.pes, 0)), onde: l[0].z?.nome || '', sug: !l[0].mao && daSugestao(l[0]) }));
  const zonas = zonasPlantaveis().sort(ordemNome);
  // sem canteiro (da 📋 com "Ainda não sei"): dá para escolher aqui
  const escolha = x => x.l[0].mao && zonas.length ? `<div class="pl-onde"><button type="button" class="link" data-pl-abrir>➜ Ainda não sei ✎</button></div>${htmlEscolherCanteiro(zonas, '', mesDePlantarAMuda(x.p, x.l[0].mao.mes)).replace('<div class="pl-escolha">', '<div class="pl-escolha" hidden>')}` : '';
  const um = lista.length === 1;
  const v = await perguntar({ titulo: um ? `Semear ${lista[0].p.nome}` : `Semear ${lista.length} bandejas`, ok: '🌰 Semear',
    texto: um ? `Quantas células?${lista[0].l[0].mao ? '' : `<br><small>Para seguir o plano: ${lista[0].plano} células.</small>`}` : `Quantas células em cada uma?<br><small>Já vem o que o plano pede.${lista.some(x => x.sug) ? ` ${MARCA_SUG} = do Sugerir plano.` : ''}</small>`,
    corpo: `<div class="pl-celulas">${lista.map((x, i) => `<div class="pl-linha" data-pl-i="${i}"><label>${um ? '' : `<span>${escapar(x.p.emoji || '🌱')} ${escapar(x.p.nome)}${x.sug ? ' ' + MARCA_SUG : ''}</span>`}<input type="number" min="1" step="1" value="${x.plano}" data-pl-cel="${i}" aria-label="Células de ${escapar(x.p.nome)}"></label>${x.onde ? `<div class="pl-onde">➜ ${escapar(x.onde)}</div>` : escolha(x)}</div>`).join('')}</div>`,
    ler: box => lista.map((x, i) => ({ n: Math.round(Number(box.querySelector(`[data-pl-cel="${i}"]`).value)), cant: Number(box.querySelector(`[data-pl-i="${i}"] .pl-canteiro`)?.value) || null })) });
  if (!v) return;
  if (v.some(o => !(o.n > 0))) { avisarErro('Escreva quantas células, por exemplo 12.'); return; }
  registrar();
  const feitas = [];
  for (const [i, { l, p }] of lista.entries()) {
    const { n, cant } = v[i];
    if (l[0].mao) {
      estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: p.id, qtd: n, unidade: 'células', estufa: true, ...(cant ? { destino: cant } : {}), ...(l[0].mao.variedade ? { variedade: l[0].mao.variedade } : {}) }));
      estado.semearPlanejado = estado.semearPlanejado.filter(q => q !== l[0].mao);
    } else estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: p.id, qtd: n, unidade: 'células', estufa: true, zona: l[0].z.id, entrada: l[0].e.entrada,
      ...(l[0].z.variedade?.[l[0].e.entrada] ? { variedade: l[0].z.variedade[l[0].e.entrada] } : {}),
      ...(l.length > 1 ? { destinos: l.map(x => ({ zona: x.z.id, entrada: x.e.entrada })) } : {}) }));
    if (!temSemente(p.id)) estado.sementes = [...(estado.sementes || []), p.id];
    feitas.push({ p, n, zonas: cant ? [zonaPorId(cant).nome] : l.map(x => x.z?.nome).filter(Boolean) });
  }
  mudou();
  avisarOk(feitas.length === 1 ? `🌰 ${feitas[0].p.nome}: ${feitas[0].n} células na Estufa${feitas[0].zonas.length ? `, para ${feitas[0].zonas.join(', ')}` : ''}. (Ctrl+Z desfaz)`
    : `🌰 ${feitas.length} bandejas na Estufa. (Ctrl+Z desfaz)`);
}
// Bandejas soltas (sem canteiro do plano) por planta: id → quantas (pura)
const soltasPorPlanta = bandejas => bandejas.filter(r => !r.zona && !r.destino).reduce((mp, r) => mp.set(r.planta, (mp.get(r.planta) || 0) + 1), new Map());
// Já tem bandeja para este plantio? A semeada pelo plano para ele; ou uma bandeja solta da mesma planta —
// cada solta vale para UM plantio só (gasta de "soltas"), e nunca para o que você planejou pela 📋 depois
function jaSemeado(x, bandejas, diario = estado.diario, hoje = hojeISO(), soltas = soltasPorPlanta(bandejas)) {
  const deste = d => d.zona === x.z.id && d.entrada === x.e.entrada;
  // tirada da estufa (não vingou) não conta; levada ao canteiro conta
  const praCa = d => !d.zona && d.destino === x.z.id && d.planta === x.p.id;   // solta com este canteiro escolhido
  if (diario.some(r => r.tipo === 'semeadura' && (!r.fim || r.levadaPara) && diasEntre(r.data, hoje) <= 150 && (deste(r) || praCa(r) || (r.destinos || []).some(deste)))) return true;
  if (x.z.origem?.[x.e.entrada] === 'prancheta') return false;
  const n = soltas.get(x.p.id) || 0;
  if (n) soltas.set(x.p.id, n - 1);
  return n > 0;
}

// "Tenho semente": marca ou desmarca
// Plano da Estufa: quantos pés (no canteiro) e para qual canteiro vai
function quantidadeDoPlantio(zonaId, entrada, n) {
  const z = zonaPorId(zonaId);
  n = Math.floor(Number(n) || 0);
  if (!z) return;
  if (n < 1 || z.qtd?.[entrada] === n) { renderMinhas(); return; }   // inválida ou igual: volta ao número certo
  registrar();
  z.qtd = { ...(z.qtd || {}), [entrada]: n };
  mudou();
}
// Chave livre para a planta id no canteiro d: sem planta nem anotação antiga no diário com ela
function chaveLivre(d, id) {
  const usada = c => (d.plantas || []).includes(c) || estado.diario.some(r => (r.zona === d.id && (r.entrada || r.planta) === c) || (r.destinos || []).some(q => q.zona === d.id && q.entrada === c));
  let chave = id, k = 2;
  while (usada(chave)) chave = `${id}#${k++}`;
  return chave;
}
function moverPlantio(zonaId, entrada, destinoId) {
  const z = zonaPorId(zonaId), d = zonaPorId(destinoId);
  if (!z || !d || z === d || !(z.plantas || []).includes(entrada)) return;
  registrar();
  const id = idDaEntrada(entrada), chave = chaveLivre(d, id);
  d.plantas = [...(d.plantas || []), chave];
  for (const campo of ['plantio', 'qtd', 'origem', 'comeco', 'compra', 'viaEstufa', 'pos']) {
    if (d[campo]) delete d[campo][chave];   // restos antigos
    if (campo !== 'pos' && z[campo] && entrada in z[campo]) d[campo] = { ...(d[campo] || {}), [chave]: z[campo][entrada] };
  }
  // o que já foi anotado (semeada, levada ao canteiro…) vai junto
  for (const r of estado.diario) {
    if (r.zona === z.id && (r.entrada === entrada || (!r.entrada && r.planta === id && entrada === id))) { r.zona = d.id; r.entrada = chave; }
    for (const q of r.destinos || []) if (q.zona === z.id && q.entrada === entrada) { q.zona = d.id; q.entrada = chave; }
  }
  z.plantas = z.plantas.filter(t => t !== entrada);
  for (const campo of ['plantio', 'qtd', 'origem', 'comeco', 'compra', 'viaEstufa', 'pos']) if (z[campo]) delete z[campo][entrada];   // a posição marcada não vale no outro canteiro
  mudou();
  avisarOk(`${plantaPorId(id)?.nome || id} vai para ${d.nome}.`);
}

function alternarSemente(id) {
  const p = plantaPorId(id);
  if (!p) return;
  registrar();
  estado.sementes = temSemente(id) ? estado.sementes.filter(x => x !== id) : [...(estado.sementes || []), id];
  mudou();
  avisar(temSemente(id) ? `🌰 ${p.nome}: anotado que você tem sementes.` : `${p.nome}: tirado das suas sementes.`);
}
// Estufa: a muda vai para um canteiro — entra no plano dele como muda, neste mês, e o plantio vai para o Diário
// Uma bandeja (registro r) vai para o canteiro z: usa o plantio já planejado nele (preferida, ou o da mesma planta
// ainda não plantado) ou cria um. Sem registrar()/mudou(): quem chama faz.
function plantarDaBandeja(r, p, z, preferida) {
  let entrada = preferida && (z.plantas || []).includes(preferida) ? preferida : null;
  entrada ||= (z.plantas || []).find(x => idDaEntrada(x) === p.id
    && !estado.diario.some(q => q.tipo === 'plantio' && q.zona === z.id && q.entrada === x && diasEntre(q.data, hojeISO()) <= 150)) || null;
  if (!entrada) {
    entrada = p.id; let n = 2;
    while ((z.plantas || []).includes(entrada)) entrada = `${p.id}#${n++}`;
    z.plantas = [...(z.plantas || []), entrada];
  }
  z.plantio = z.plantio || {}; z.plantio[entrada] = new Date().getMonth() + 1;
  z.comeco = z.comeco || {}; z.comeco[entrada] = 'muda';
  if (z.compra) delete z.compra[entrada];   // veio da Estufa
  estado.diario.push(novoRegistro({ tipo: 'nota', zona: z.id, planta: p.id, entrada, passo: 'comprar', texto: 'Mudas da Estufa.' }));
  estado.diario.push(novoRegistro({ tipo: 'plantio', zona: z.id, planta: p.id, entrada, passo: 'plantar', qtd: z.qtd?.[entrada] || null, bandeja: r.id, ...(r.variedade ? { variedade: r.variedade } : {}) }));
}
// Para onde vai uma bandeja: o canteiro do plano (r.zona) ou o escolhido no ✎ (r.destino)
const destinoDaBandeja = r => [r.zona, r.destino].find(id => id && zonaPorId(id)) || null;
// ✎ da bandeja: escolher o canteiro nos botõezinhos. Do plano: o plantio muda de canteiro (o diário vai junto)
async function escolherDestino(rid, ok = 'Escolher') {
  const r = estado.diario.find(x => x.id === rid), p = r && plantaPorId(r.planta);
  if (!p) return null;
  const v = await perguntar({ titulo: `Levar ${p.nome}`, texto: 'Para qual canteiro?', ok,
    corpo: htmlEscolherCanteiro(zonasPlantaveis().sort(ordemNome), destinoDaBandeja(r) || '', new Date().getMonth() + 1, ok !== '🪴 Levar'), ler: box => box.querySelector('.pl-canteiro').value });
  if (v === null) return null;
  if (!v && ok === '🪴 Levar') { avisarErro('Escolha um canteiro.'); return null; }
  const atual = estado.diario.find(x => x.id === rid), novo = Number(v) || null;
  if (!atual || novo === destinoDaBandeja(atual)) return novo;
  const z = zonaPorId(atual.zona);
  if (novo && z && (z.plantas || []).includes(atual.entrada)) { moverPlantio(z.id, atual.entrada, novo); return novo; }
  registrar();
  if (novo) atual.destino = novo; else delete atual.destino;
  mudou();
  return novo;
}
// Levar: sempre mostra os canteiros (o do plano já marcado) para confirmar ou trocar
async function levarDaBandeja(rid) {
  const r = estado.diario.find(x => x.id === rid), antes = r && destinoDaBandeja(r);
  const z = await escolherDestino(rid, '🪴 Levar');
  if (z) levarAoCanteiro(rid, z, z === antes);   // trocou o canteiro: o Ctrl+Z da troca já desfaz tudo
}
function levarAoCanteiro(rid, zonaId, marcar = true) {
  const r = estado.diario.find(x => x.id === rid), z = zonaPorId(zonaId), p = r && plantaPorId(r.planta);
  if (!r || !z || !p) return;
  if (marcar) registrar();
  plantarDaBandeja(r, p, z, r.zona === z.id ? r.entrada : null);   // semeada para este canteiro: o plantio dela
  r.fim = hojeISO(); r.levadaPara = z.id;
  mudou();
  avisarOk(`🪴 ${p.nome} foi para o ${z.nome} — está em Minhas Plantas. (Ctrl+Z desfaz)`);
}
// Bandeja feita para vários canteiros (destinos): os que ainda existem
// os que ainda têm o plantio no canteiro e ainda não foram plantados
const destinosDaBandeja = r => (r.destinos || []).filter(d => (zonaPorId(d.zona)?.plantas || []).includes(d.entrada) && !plantadaDepois(r, d.zona));
function levarAosCanteiros(rid) {
  const r = estado.diario.find(x => x.id === rid), p = r && plantaPorId(r.planta), ds = r ? destinosDaBandeja(r) : [];
  if (!p || !ds.length) return;
  registrar();
  for (const d of ds) plantarDaBandeja(r, p, zonaPorId(d.zona), d.entrada);
  r.fim = hojeISO(); r.levadaPara = ds[0].zona;
  mudou();
  avisarOk(`🪴 ${p.nome} foi para ${ds.map(d => zonaPorId(d.zona).nome).join(', ')} — está em Minhas Plantas. (Ctrl+Z desfaz)`);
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
  const p = e.p;
  const passos = passosDaPlanta(p, e.inicio, comeco), primeiro = passos[0].mes;
  const chave = escapar(`${z.id}|${e.entrada}`);
  return `<div class="d-topo"><span class="d-emoji">${escapar(p.emoji || '🌱')}</span>
      <div><h3>${escapar(rotuloEntrada(z, e.entrada))}</h3><div class="d-cat">${escapar(z.nome)}${e.qtd ? ` · ${e.qtd} pés` : ''}</div></div></div>
    <div class="mp-quadro">
    <div class="mp-info">
      ${aceitaMuda(p) ? `<div class="mp-comeco-escolha">Vai para o canteiro como:
        <button class="${comeco === 'semente' ? 'ativo' : ''}" data-mp-comeco="${chave}" data-valor="semente">🌰 Sementes</button>
        <button class="${comeco === 'muda' ? 'ativo' : ''}" data-mp-comeco="${chave}" data-valor="muda">🌱 Mudas</button></div>
        ${comeco === 'semente' && p.forma === 'muda' ? '<p class="nota">Esta planta costuma começar em bandeja; semeada direto no canteiro, a colheita fica mais para frente. Para fazer mudas, use a <button class="link" data-mp-estufa>Estufa</button>.</p>' : ''}` : ''}
      <button class="link" data-ver-planta="${escapar(p.id)}">📖 Ficha de ${escapar(p.nome)} no Catálogo ›</button>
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

// As bandejas da Estufa como linhas de Minhas Plantas (rotulo: o nome da planta ou "Estufa")
const TXT_ETAPA_BANDEJA = { semente: 'germinando', broto: 'crescendo', aclimatar: 'aclimatar', pronta: 'pronta' };
function htmlItemBandeja(r, rotulo, hoje = hojeISO()) {
  const p = plantaPorId(r.planta), k = `estufa|${r.id}`, st = estadoDaBandeja(p, diasEntre(r.data, hoje));
  const sub = `${r.qtd || 12} células · ${st.etapa === 'semente' ? `semeado ${diaMes(r.data)}` : `semana ${st.semana} de ~${st.semanas}`}`;
  return `<li class="mp-item ${plantaMinhas === k ? 'escolhida' : ''}"><div class="mp-linha">
      <button class="mp-abrir" data-mp-abrir="${escapar(k)}"  aria-pressed="${plantaMinhas === k}">
        <span class="mp-ic">${escapar(p.emoji || '🌱')}</span>
        <span class="mp-texto"><span class="mp-nome">${escapar(rotulo)}</span><span class="mp-sub">${sub}</span></span>
        <span class="mp-fase f-bandeja">${simbolo(ICONE_BANDEJA[st.etapa])} ${TXT_ETAPA_BANDEJA[st.etapa]}</span>
      </button><span class="mp-comeco vazio"></span></div></li>`;
}
// Seção "Estufa" (em cima, na largura toda, a lista em colunas)
function htmlCartaoEstufa(bandejas) {
  return `<div class="mp-secao"><h3>🪴 Estufa</h3><span class="mp-cab">${bandejas.length} ${bandejas.length === 1 ? 'bandeja' : 'bandejas'} · <button class="link" data-mp-estufa>abrir a Estufa ›</button></span></div>
    <section class="mp-cartao mp-bandeja"><ul>${bandejas.map(r => htmlItemBandeja(r, plantaPorId(r.planta).nome)).join('')}</ul></section>`;
}
// A bandeja escolhida, no painel da direita: a própria bandeja (levar ao canteiro, tirar)
function htmlPainelBandeja(r) {
  const p = plantaPorId(r.planta);
  return `<div class="d-topo"><span class="d-emoji">${escapar(p.emoji || '🌱')}</span>
      <div><h3>${escapar(p.nome)}</h3><div class="d-cat">Estufa · bandeja semeada ${diaMes(r.data)}</div></div></div>
    ${htmlBandeja(r, hojeISO())}
    ${p.dica ? `<p class="nota">${escapar(p.dica)}</p>` : ''}
    <button class="link" data-mp-estufa>Abrir a Estufa ›</button>`;
}

// Uma linha de planta (rotulo: o nome da planta na vista por canteiro, o canteiro na vista por planta)
function htmlItemPlanta({ z, e, comeco, fase }, rotulo) {
  const p = e.p, k = `${z.id}|${e.entrada}`, chave = escapar(k), aberto = plantaMinhas === k;
  const passos = passosDaPlanta(p, e.inicio, comeco);
  const proximo = passos.find(ps => !registroDoPasso(z, e.entrada, ps, undefined, undefined, passos[0].mes));
  const sub = `${e.qtd ? `${e.qtd} pés · ` : ''}${proximo ? `próximo: ${escapar(proximo.texto.toLowerCase())} (${MESES_CURTOS[proximo.mes - 1]})` : 'tudo feito ✓'}`;
  return `<li class="mp-item ${aberto ? 'escolhida' : ''}">
    <div class="mp-linha">
      <button class="mp-abrir" data-mp-abrir="${chave}"  aria-pressed="${aberto}">
        <span class="mp-ic">${p.emoji || '🌱'}</span>
        <span class="mp-texto"><span class="mp-nome">${escapar(rotulo)}</span><span class="mp-sub">${sub}</span></span>
        <span class="mp-fase f-${fase}">${TXT_FASE[fase]}</span>
      </button>
      ${aceitaMuda(p) ? `<button class="mp-comeco" data-mp-comeco="${chave}" title="${comeco === 'muda' ? 'Vai como muda (clique para semear direto)' : 'Vou semear direto (clique para ir como muda)'}">${comeco === 'muda' ? '🌱' : '🌰'}</button>` : '<span class="mp-comeco vazio"></span>'}
    </div>
    ${htmlEtapas(p, e.inicio, comeco, fase)}
  </li>`;
}

// Minhas Plantas › Ano: o ano inteiro de cada canteiro, só para ver (mudar é no Plano do ano, na Horta)
function htmlAnoMinhas() {
  const zonas = zonasPlantaveis().filter(z => (z.plantas || []).length).sort(ordemNome);
  if (!zonas.length) return '<p class="mp-vazio">Ainda não há plantas nos canteiros.</p>';
  return `<p class="nota">O ano inteiro, a partir de agora. Para mudar o plano, abra a <b>Horta</b> em <b>Ano</b>.</p>
    <div class="legenda-st">${legendaGrade()}</div>${tabelaAno(zonas, 'leitura')}`;
}

function htmlHorta() {
  const m = mesSol + 1, todas = plantacoes(m);
  const noCanteiro = todas.filter(x => x.fase);
  // as bandejas são de agora: aparecem no mês de agora
  const bandejas = m === new Date().getMonth() + 1 ? bandejasNaEstufa().filter(r => plantaPorId(r.planta)) : [];
  const sol = solPorZona();
  let corpo, estufa = '';
  if (!todas.length && !bandejas.length) {
    corpo = `<p class="mp-vazio">Ainda não há plantas nos canteiros. Na aba <b>Horta</b>, ${TXT.clique.toLowerCase()} num canteiro para escolher o que plantar — ou use <i class="ico-sug" aria-hidden="true"></i> Sugerir plano.</p>`;
  } else if (vistaMinhas === 'canteiro') {
    const porZona = new Map();
    for (const x of noCanteiro) (porZona.get(x.z) || porZona.set(x.z, []).get(x.z)).push(x);
    corpo = [...porZona].map(([z, itens]) => {
      const s = situacaoEspaco(z.id), h = sol[z.id]?.media;
      return `<section class="mp-cartao"><h3>${escapar(z.nome)}<span class="mp-cab">${h != null ? `☀ ${fmt(h, 1)} h` : ''}${s ? ` · ${s.icone} ${s.nome}` : ''}</span></h3>
        <ul>${itens.map(x => htmlItemPlanta(x, rotuloEntrada(z, x.e.entrada))).join('')}</ul></section>`;
    }).join('');
    if (bandejas.length) estufa = htmlCartaoEstufa(bandejas) + '<div class="mp-secao"><h3>🌱 Horta</h3></div>';
  } else {
    const porPlanta = new Map();
    for (const x of noCanteiro) (porPlanta.get(x.e.p.id) || porPlanta.set(x.e.p.id, []).get(x.e.p.id)).push(x);
    for (const r of bandejas) (porPlanta.get(r.planta) || porPlanta.set(r.planta, []).get(r.planta)).push({ bandeja: r });
    const plantaDe = itens => itens[0].e?.p || plantaPorId(itens[0].bandeja.planta);
    corpo = [...porPlanta].sort((a, b) => plantaDe(a[1]).nome.localeCompare(plantaDe(b[1]).nome, 'pt')).map(([, itens]) => {
      const p = plantaDe(itens), nc = itens.filter(x => x.z).length, pes = itens.reduce((s, x) => s + (x.e?.qtd || 0), 0);
      const onde = [nc ? `${nc} ${nc === 1 ? 'canteiro' : 'canteiros'}` : '', itens.some(x => x.bandeja) ? 'estufa' : ''].filter(Boolean).join(' + ');
      return `<section class="mp-cartao"><h3><button class="link mp-ficha" data-ver-planta="${escapar(p.id)}" title="Ver a ficha no Catálogo">${escapar(p.emoji || '🌱')} ${escapar(p.nome)}</button><span class="mp-cab">${onde}${pes ? ` · ${pes} pés` : ''}</span></h3>
        <ul>${itens.map(x => x.bandeja ? htmlItemBandeja(x.bandeja, 'Estufa') : htmlItemPlanta(x, x.z.nome)).join('')}</ul></section>`;
    }).join('');
  }
  if (todas.length && !noCanteiro.length) corpo = `<p class="mp-vazio">Nada nos canteiros em ${MESES[mesSol].toLowerCase()}.</p>` + corpo;
  const livres = todas.length ? zonasPlantaveis().filter(z => !noCanteiro.some(x => x.z === z)).sort(ordemNome) : [];
  return `${estufa}<div class="mp-grade">${corpo}</div>
    ${livres.length ? `<p class="mp-livres">○ Livres em ${MESES[mesSol].toLowerCase()}: ${livres.map(z => `<button class="link" data-mp-horta="${z.id}">${escapar(z.nome)}</button>`).join(', ')} — ${TXT.clique.toLowerCase()} para ver o que plantar.</p>` : ''}`;
}

// ---------------------------------------------------------------------
//  Tela: Estufa
// ---------------------------------------------------------------------

// As 8 células desenhadas da bandeja (pura): 'muda', '' (vazia) ou '+N'. Menos de 8: espalhadas, sempre no mesmo lugar para a mesma bandeja (semente = id)
function celulasDaBandeja(n, semente = '') {
  if (n >= 8) return Array.from({ length: 8 }, (_, i) => (i === 7 && n > 8 ? `+${n - 7}` : 'muda'));
  let h = [...String(semente)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
  const ordem = [0, 1, 2, 3, 4, 5, 6, 7].map(i => { h = (h * 1103515245 + 12345) >>> 0; return [h, i]; }).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const cheias = new Set(ordem.slice(0, Math.max(0, n)));
  return Array.from({ length: 8 }, (_, i) => (cheias.has(i) ? 'muda' : ''));
}
// O nome em duas linhas (pura): [planta, detalhe]. "Tomate (outros tipos)" → ["Tomate", "outros tipos"];
// nome comprido sem parênteses: a 1ª palavra em cima ("Espinafre", "da Nova Zelândia"); curto: ["Couve", ""]
function partesDoNome(nome, max = 14) {
  const par = nome.match(/^(.*?)\s*\((.+)\)\s*$/);
  if (par) return [par[1], par[2]];
  const k = nome.indexOf(' ');
  return nome.length > max && k > 0 ? [nome.slice(0, k), nome.slice(k + 1)] : [nome, ''];
}
// A linha da variedade (bandeja e pacotinho): o nome escrito (ou o do Catálogo) com ✎; sem nenhum, só o ✎
const htmlVariedade = (attr, escrita, detalhe) => `<button class="es-variedade${escrita ? ' escrita' : detalhe ? '' : ' vazia'}" ${attr} title="Escrever a variedade" aria-label="Escrever a variedade">${escrita || detalhe ? `${escapar(escrita || detalhe)} ` : ''}<span class="lapis">✎</span></button>`;
const ICONE_BROTO = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 10a6 6 0 0 0-6-6H3v2a6 6 0 0 0 6 6h3"/><path d="M12 14a6 6 0 0 1 6-6h3v1a6 6 0 0 1-6 6h-3"/><path d="M12 20V10"/></svg>';
function htmlBandeja(r, hoje) {
  const p = plantaPorId(r.planta);
  if (!p) return '';
  const st = estadoDaBandeja(p, diasEntre(r.data, hoje)), n = r.qtd || 12, [nome, detalhe] = partesDoNome(p.nome);
  const ico = st.etapa === 'semente' ? ICONE_SEMENTE : ICONE_BROTO;
  const celulas = celulasDaBandeja(n, r.id).map(c => (c === 'muda' ? `<span>${ico}</span>` : c ? `<span class="mais">${c}</span>` : '<span class="vazia"></span>')).join('');
  const quando = st.etapa === 'semente' ? `germina em ~${Math.max(1, 7 - st.dias)} ${7 - st.dias === 1 ? 'dia' : 'dias'}`
    : st.semana > st.semanas ? `${st.semana}ª semana — leve logo ao canteiro` : `semana ${st.semana} de ~${st.semanas}`;
  const aviso = st.etapa === 'pronta' ? '<span class="es-tag pronta">✓ pronta para o canteiro</span>'
    : st.etapa === 'aclimatar' ? `<span class="es-tag aclimatar">🌤️ aclimatar: algumas horas por dia ao sol e ao vento · pronta em ~${st.d0 - st.dias} dias</span>` : '';
  const canteiros = zonasPlantaveis().sort(ordemNome), destinos = destinosDaBandeja(r);
  const levar = destinos.length > 1 ? `${destinos.map(d => htmlLinhaPlantio(d.zona, d.entrada, zonaPorId(d.zona).qtd?.[d.entrada] || 1, canteiros)).join('')}
    <div class="es-levar"><button class="${st.etapa === 'pronta' ? 'principal' : ''}" data-es-levar-todos="${escapar(r.id)}">Levar aos canteiros ›</button></div>`
    : canteiros.length ? `<div class="es-levar"><button class="${st.etapa === 'pronta' ? 'principal' : ''}" data-es-levar="${escapar(r.id)}" title="Escolher o canteiro e levar">Levar ao ${destinoDaBandeja(r) ? escapar(zonaPorId(destinoDaBandeja(r)).nome) : 'canteiro'} ›</button></div>` : '';
  return `<div class="es-bandeja es-muda ${st.etapa} cat-${grupoDaPlanta(p)}" draggable="true" data-arrastar="bancada|${escapar(r.id)}">
    <div class="es-plaquinha"><button class="es-tirar" data-es-tirar="${escapar(r.id)}" title="Tirar da Estufa" aria-label="Tirar ${escapar(p.nome)} da Estufa">×</button>
      <div class="es-pac-nome" title="${escapar(p.nome)}">${escapar(p.emoji || '🌱')} ${escapar(nome)}</div>
      ${htmlVariedade(`data-es-variedade="${escapar(r.id)}"`, r.variedade, detalhe)}
      <div class="sub">semeado ${diaMes(r.data)}</div></div>
    <div class="es-celulas es-tray">${celulas}</div>
    <div class="sub">${n} células · ${quando}</div>
    ${aviso}${levar}
  </div>`;
}

// A lista de sementes da lateral (só a lista: a busca não é redesenhada, para não perder o foco)
// Filtro ao abrir: sempre Todos
const filtroPadraoSementes = () => 'todos';

// Uma linha da lista de sementes (detalhe e células: as da sugestão)
function htmlItemSemente(p, m, naEstufa, detalheHtml = null, celulas = 0, atrasada = false, mesPlantar = null, planejadas = planejadasNaTela()) {
  const nb = naEstufa.has(p.id) ? bandejasNaEstufa().filter(r => r.planta === p.id).length : 0;   // quantas bandejas já tem (pode pôr mais)
  const pl = planejadas.get(p.id), mesTela = MESES[mesSol].toLowerCase();
  return `<li class="es-item${naEstufa.has(p.id) ? ' na-estufa' : ''}${atrasada ? ' atrasada' : ''}"${naEstufa.has(p.id) ? ' title="Já tem bandeja na estufa"' : ''}>
      <span class="e">${escapar(p.emoji || '🌱')}</span>
      <span class="n"><b>${escapar(p.nome)}</b>${naLista(p.id) ? ' <span class="estrela">★</span>' : ''}
        ${detalheHtml != null ? `<small>${detalheHtml}</small>` : ''}</span>
      <button class="es-tenho ${temSemente(p.id) ? 'on' : ''}" data-es-tenho="${escapar(p.id)}" title="${temSemente(p.id) ? 'Tenho para plantar (clique para tirar)' : 'Marcar que tenho para plantar (semente, dente, rama…)'}" aria-label="Tenho ${escapar(p.nome)} para plantar" aria-pressed="${temSemente(p.id)}">${ICONE_SEMENTE}</button>
      <button class="es-mais es-plan${pl ? ' on' : ''}" data-es-planejar-planta="${escapar(p.id)}" title="${pl ? `Planejada para ${mesTela}: ${pl} ${plural(pl, 'pacotinho', 'pacotinhos')} — clique para planejar mais um` : `Planejar para ${mesTela}`}" aria-label="Planejar ${escapar(p.nome)} para ${mesTela}" aria-pressed="${!!pl}">${ICONE_PLANO}${pl ? `<span class="es-nb">${pl}</span>` : ''}</button>
      <button class="es-mais es-pl${naEstufa.has(p.id) ? ' on' : ''}" data-es-semear="${escapar(p.id)}" ${celulas ? `data-celulas="${celulas}"` : ''}${mesPlantar ? ` data-mes-plantar="${mesPlantar}"` : ''} aria-pressed="${naEstufa.has(p.id)}" title="${naEstufa.has(p.id) ? `Na estufa: ${nb} ${plural(nb, 'bandeja', 'bandejas')} — clique para pôr mais uma` : celulas ? `Pôr na estufa: bandeja com ${celulas} células` : `Pôr na estufa agora${(p.sem || []).includes(m) ? '' : ' (fora da época de semear)'}`}" aria-label="Pôr ${escapar(p.nome)} na estufa">${ICONE_ESTUFA}${nb ? `<span class="es-nb">${nb}</span>` : ''}</button>
    </li>`;
}
// 📋 Do plano: o que semear agora para o plano dos canteiros, e as boas da época que você tem ou são favoritas
function htmlListaSugestao(m, naEstufa) {
  const { plano, boas } = sugestoesDaEstufa(true);
  const palavras = normalizar(buscaSementes || '').split(' ').filter(Boolean);
  const casa = p => palavras.every(w => normalizar(`${p.nome} ${(p.alias || []).join(' ')}`).includes(w));
  const pl = plano.filter(x => casa(x.p)), bo = boas.filter(x => casa(x.p));
  if (!pl.length && !bo.length) {
    return `<p class="nota">${buscaSementes ? 'Nada com esse nome nas sugestões.' : 'Nada para semear em bandeja neste mês.'}</p>`;
  }
  const planejadas = planejadasNaTela();   // uma vez para a lista toda
  // já na estufa: continua na lista (plantinha marcada), mas sem as células do plano já prontas para semear de novo
  // uma linha por planta, sem detalhe (como em Todos); as células do plano vão no 🪴
  // por mês de semear: "Semear agora", depois cada mês até o último com plantas (os vazios dizem que não há nada)
  const grupo = (titulo, l) => `<li class="es-mes">${titulo}</li>${l.length ? l.map(x => htmlItemSemente(x.p, m, naEstufa,
    null, naEstufa.has(x.p.id) ? 0 : x.celulas, x.atrasada, naEstufa.has(x.p.id) ? null : x.mesPlantar, planejadas)).join('') : '<li class="es-nada">Nada planejado para a estufa.</li>'}`;
  const depois = x => (x.semearEm - m + 12) % 12, ultimo = Math.max(0, ...pl.filter(x => !x.agora).map(depois));
  return (pl.length ? grupo('Semear agora', pl.filter(x => x.agora)) : '')
    + Array.from({ length: ultimo }, (_, k) => k + 1).map(k => grupo(MESES[mesMais(m, k) - 1], pl.filter(x => !x.agora && depois(x) === k))).join('')
    + (bo.length ? `<li class="es-mes">Boas para semear agora</li>${bo.map(x => htmlItemSemente(x.p, m, naEstufa, null, 0, false, null, planejadas)).join('')}` : '');
}
function htmlListaSementes() {
  const m = new Date().getMonth() + 1, naEstufa = new Set(bandejasNaEstufa().map(r => r.planta));
  const filtro = filtroSementes ||= filtroPadraoSementes();
  if (filtro === 'sugestao') return htmlListaSugestao(m, naEstufa);
  const lista = listaDeSementes(filtro, buscaSementes, m);
  if (!lista.length) {
    return `<p class="nota">${buscaSementes ? 'Nada com esse nome.'
      : filtro === 'tenho' ? 'Nada marcado. Em <b>Todos</b>, toque no 🌰 do que você tem para plantar.'
      : filtro === 'favoritos' ? 'Nenhum favorito. Marque ★ no Catálogo.' : 'Nada aqui.'}</p>`;
  }
  const pl = planejadasNaTela();
  return lista.map(({ p, grupo }, i) => `${grupo !== lista[i - 1]?.grupo ? `<li class="es-mes">${escapar(grupo)}</li>` : ''}${htmlItemSemente(p, m, naEstufa, null, 0, false, null, pl)}`).join('');
}
function htmlLateralSementes() {
  const filtro = filtroSementes ||= filtroPadraoSementes();
  const tenho = quantasTenho();
  return `<div class="d-topo"><span class="d-emoji">🌰</span><div><h3>Sementes e mudas</h3><div class="d-cat">${
      tenho ? `você tem ${tenho}` : `marque ${ICONE_SEMENTE} as que você tem`}</div></div></div>
    <div class="es-lateral">
    <div class="seg es-filtro">${[['todos', 'Todos'], ['tenho', '🌰 Tenho'], ['favoritos', '★ Favoritos'], ['sugestao', `${ICONE_PLANO} Do plano`]].map(([v, txt]) =>
      `<button class="${filtro === v ? 'ativa' : ''}" data-es-filtro="${v}">${txt}</button>`).join('')}</div>
    <input class="es-busca" data-es-busca type="search" placeholder="Buscar…" value="${escapar(buscaSementes)}" aria-label="Buscar semente">
    <p class="nota">${filtro === 'sugestao' ? 'Primeiro o que o plano pede, depois as boas da época.<br>' : ''}${ICONE_PLANO} planejar · ${ICONE_ESTUFA} pôr na estufa — os dois podem repetir</p>
    <ul class="es-lista">${htmlListaSementes()}</ul>
    ${htmlAcoesHorta()}
  </div>`;
}

function htmlEstufa() {
  const hoje = hojeISO(), m = new Date().getMonth() + 1, bandejas = bandejasNaEstufa(estado.diario, hoje);
  if (vistaCal === 'ano') return htmlAnoEstufa();   // a faixa de meses (Mês · Ano) fica no alto do app
  const sel = mesSol + 1, agora = sel === m, nomeMes = MESES[sel - 1].toLowerCase();
  const { semear, levar, comprar } = planoDoMes(sel, bandejas);
  const paraSemear = agora ? semear.filter(g => g.falta.length) : semear;
  const mao = planejadasNoMes(estado.semearPlanejado, sel);
  const frio = agora && mesesFrioBandeja().includes(m) && bandejas.length;
  const chavesTodas = agora ? [...paraSemear.flatMap(g => g.falta.map(chaveDoPlantio)), ...mao.filter(s => plantaPorId(s.planta)).map(s => 'mao|' + s.id)] : [];
  const todas = chavesTodas.length > 1
    ? `<button class="principal" data-es-semear-plano="${escapar(chavesTodas.join('\n'))}">🌰 Semear todos (${chavesTodas.length})</button>` : '';
  // vão ao canteiro no mês: no mês de hoje, só as que não têm bandeja (as que têm estão na prateleira, com o botão)
  const praComprar = new Set(comprar.map(g => `${g.p.id}|${g.inicio}|${chaveDoPlantio(g.itens[0])}`));
  const vao = agora ? levar.filter(g => g.falta.length && !praComprar.has(`${g.p.id}|${g.inicio}|${chaveDoPlantio(g.itens[0])}`)) : levar;
  const vaoHtml = vao.length ? `<p class="es-vao">➜ Vão ao canteiro em ${nomeMes}: ${vao.map(g => `<b>${escapar(g.p.nome)}</b> (${escapar(g.itens.map(x => x.z.nome).join(', '))})`).join(' · ')}${agora ? ' — sem bandeja: semeie logo ou compre mudas' : ''}</p>` : '';
  // uma vez cada planta (e mês), com os canteiros: "Tomate ➜ Canteiro 2, Canteiro 3"; o mês só se não é este
  const porPlanta = [...comprar.reduce((mp, g) => { const k = g.p.id + '|' + g.inicio, c = mp.get(k) || { p: g.p, inicio: g.inicio, zonas: [] };
    c.zonas.push(...g.falta.map(x => x.z.nome)); return mp.set(k, c); }, new Map()).values()];
  const compraHtml = porPlanta.length ? `<p class="es-vao es-comprar" title="Não dá mais tempo de fazer a muda na estufa">🛒 Comprar mudas: ${porPlanta.map(c =>
    `<b>${escapar(c.p.nome)}</b> ➜ ${escapar([...new Set(c.zonas)].join(', '))}${c.inicio === sel ? '' : ` em ${MESES_CURTOS[c.inicio - 1].toLowerCase()}`}`).join(' · ')}</p>` : '';
  return `<div class="estufa">
      <div class="es-vidro"><div class="es-placa">Minha estufa${agora ? '' : ` · ${nomeMes}`}</div></div>
      ${frio ? '<p class="es-frio">❄️ Noites frias: guarde as bandejas em lugar protegido (dentro de casa ou numa estufinha) — no frio as mudas podem levar 1–2 semanas a mais.</p>' : ''}
      ${agora ? `<div class="es-dentro"><div class="es-rot">${ICONE_ESTUFA} Na estufa${bandejas.length ? '<button class="link es-limpar" data-limpar-estufa>🧹 Limpar estufa</button>' : ''}</div>
      <div class="es-prateleira">${bandejas.length ? naOrdem(bandejas, r => r.id, estado.ordemEstufa?.bancada).map(r => htmlBandeja(r, hoje)).join('')
        : '<p class="es-vazia">Nenhuma bandeja semeada. Semeie as de baixo, ou escolha na lista de sementes (painel da direita) 🌰</p>'}</div></div>` : ''}
      <div class="es-chao"><div class="es-rot">${ICONE_PLANO} Planejados para ${nomeMes}${todas}${paraSemear.length || mao.length ? `<button class="link es-limpar" data-limpar-planejados="${sel}">🧹 Limpar planejados</button>` : ''}</div>
      <div class="es-prateleira vazia">${naOrdem([...paraSemear.map(g => ({ k: `${g.p.id}|${g.inicio}`, html: () => htmlBandejaPlano(g, agora) })), ...mao.map(s => ({ k: 'mao|' + s.id, html: () => htmlPacotePlanejado(s, agora) }))],
        x => x.k, estado.ordemEstufa?.chao).map(x => x.html()).join('')}
        ${paraSemear.length || mao.length ? '' : `<p class="es-vazia">${semear.length ? '✓ Tudo semeado.' : `Nada para semear em ${nomeMes}.`} Use <b><i class="ico-sug" aria-hidden="true"></i> Sugerir plano</b> ou ${ICONE_PLANO} na lista ao lado.</p>`}</div>
      ${compraHtml}${vaoHtml}</div>
    </div>`;
}
// O plano do mês (mês 1–12): grupos por planta e mês de ir ao canteiro (a mesma bandeja para vários canteiros)
// → { semear: [{ p, semear, inicio, itens, falta }], levar: [...] }; falta = plantios ainda sem bandeja
function planoDoMes(mes, bandejas) {
  const an = analiseHorta();
  const plano = planoDaEstufa(zonasPlantaveis().sort(ordemNome), an.entradasPorZona, (e, z) => pesDaEntrada(an, z, e));
  const juntar = l => [...l.reduce((mp, x) => {
    const k = x.p.id + '|' + x.inicio + '|' + chaveDoPlantio(x);   // um pacotinho (e uma bandeja) por canteiro
    if (!mp.has(k)) mp.set(k, { p: x.p, semear: x.semear, inicio: x.inicio, itens: [] });
    mp.get(k).itens.push(x);
    return mp;
  }, new Map()).values()];
  const comFalta = (gs, soltas = soltasPorPlanta(bandejas)) => gs.map(g => ({ ...g, falta: g.itens.filter(x => !jaSemeado(x, bandejas, estado.diario, hojeISO(), soltas)) }));
  // no mês de hoje, também as atrasadas: o mês de semear passou, mas ainda dá tempo de ir ao canteiro (como no painel da direita)
  const hoje = hojeISO();
  const atrasadaTodas = x => mes === new Date().getMonth() + 1 && x.semear !== mes && (x.inicio - mes + 12) % 12 < mesesNaBandeja(x.p)
    && (x.inicio !== mes || x.z.plantio?.[x.e.entrada] >= 1) && !plantadaHaPouco(x.p, x.z, estado.diario, hoje);
  // sem tempo de fazer a muda: sai do semear e vira 🛒 comprar mudas
  // (também as que vão ao canteiro neste mês sem bandeja, mesmo sem mês escolhido à mão)
  const semTempo = x => (atrasadaTodas(x) || (mes === new Date().getMonth() + 1 && x.inicio === mes && !plantadaHaPouco(x.p, x.z, estado.diario, hoje)))
    && semTempoDeMuda(x.p, x.inicio, hoje);
  const atrasada = x => atrasadaTodas(x) && !semTempoDeMuda(x.p, x.inicio, hoje);
  const semear = comFalta(juntar(plano.filter(x => x.semear === mes || atrasada(x)))).map(g => ({ ...g, atrasada: g.semear !== mes && g.inicio === mes }));
  const comprar = comFalta(juntar(plano.filter(semTempo))).filter(g => g.falta.length);
  return { semear, levar: comFalta(juntar(plano.filter(x => x.inicio === mes))), comprar };
}
const chaveDoPlantio = x => `${x.z.id}|${x.e.entrada}`;

function htmlAnoEstufa() {
  const an = analiseHorta(), ordem = ordemMeses(new Date().getMonth() + 1);
  const plano = planoDaEstufa(zonasPlantaveis().sort(ordemNome), an.entradasPorZona, (e, z) => pesDaEntrada(an, z, e));
  const cab = `<tr><th></th>${ordem.map(i => `<th class="${ordem[0] !== 0 && i === 0 ? 'virada' : ''}">${MESES_CURTOS[i]}</th>`).join('')}</tr>`;
  return `<div class="es-plano bloco-estufa">
    <div class="es-plano-topo"><b>📅 Plano da estufa</b><span class="nota">o ano todo, a partir de agora — 🌰 semear (células) · ➜ vai ao canteiro</span>
      ${plano.length ? `<div class="seg mp-vista"><button class="${ordemPlanoEstufa === 'planta' ? 'ativa' : ''}" data-es-ordem="planta" title="As bandejas da mesma planta juntas">Por planta</button><button class="${ordemPlanoEstufa === 'tempo' ? 'ativa' : ''}" data-es-ordem="tempo" title="Na ordem de semear, a partir de agora">Por tempo</button></div>` : ''}</div>
    ${plano.length ? tabelaBandejas(plano.map(x => ({ x: { id: x.p.id, p: x.p, semear: x.semear, inicio: x.inicio }, qtd: x.pes, zona: x.z.nome })), ordem, cab, ordemPlanoEstufa === 'tempo').html
      : '<p class="nota">Nenhuma planta dos canteiros começa na estufa. Use <b><i class="ico-sug" aria-hidden="true"></i> Sugerir plano</b> (no painel da direita) ou, num canteiro, escolha começar com 🌱 muda.</p>'}
  </div>`;
}
// Um plantio do plano: semear · transplantar · colher · canteiro, com quantidade e canteiro trocáveis
// Um plantio de uma bandeja: pés e canteiro trocáveis (mudar o canteiro leva o plantio e a bandeja junto)
function htmlLinhaPlantio(zonaId, entrada, pes, canteiros) {
  const k = escapar(`${zonaId}|${entrada}`);
  return `<div class="es-linha"><input type="number" min="1" step="1" value="${pes}" data-es-qtd="${k}" aria-label="Pés"> pés <span class="es-seta">➜</span>
    <select data-es-mover="${k}" aria-label="Canteiro">${canteiros.map(z => `<option value="${z.id}" ${z.id === zonaId ? 'selected' : ''}>${escapar(z.nome)}</option>`).join('')}</select></div>`;
}
// Pacotinho de sementes (no chão da Estufa): emoji, nome, canteiro e Semear (a ordem é a que se arrasta); a cor é a do tipo de planta
// marca da sugestão: o plantio veio do Sugerir plano (origem 'plano')
const MARCA_SUG = '<i class="ico-sug marca" title="Veio do Sugerir plano" aria-label="Do Sugerir plano"></i>';
const daSugestao = x => x.z.origem?.[x.e.entrada] === 'plano';
function htmlPacote({ p, canteiroEm, canteiro = '', chave, semearAttr = '', extra = '', attrs = '', tirar = '', sug = false, varChave = '' }) {
  const [nome, detalhe] = partesDoNome(p.nome);
  return `<div class="es-bandeja plano es-pacote cat-${grupoDaPlanta(p)}" draggable="true" data-arrastar="chao|${escapar(chave)}" ${attrs}>
    <span class="es-aba"></span>${tirar}
    <div class="es-pac-emoji">${escapar(p.emoji || '🌱')}</div>
    <div class="es-pac-nome" title="${escapar(p.nome)}">${sug ? MARCA_SUG : ''}${escapar(nome)}</div>
    ${htmlVariedade(`data-es-var-pacote="${escapar(varChave)}"`, variedadeDoPacote(varChave), detalhe)}
    ${canteiroEm ? `<div class="sub">${canteiro ? escapar(canteiro) : 'canteiro'} em ${MESES_CURTOS[canteiroEm - 1].toLowerCase()}</div>` : ''}
    ${extra}
    ${semearAttr ? `<button class="principal" ${semearAttr}>🌰 Semear</button>` : ''}
  </div>`;
}
// Do plano (ainda não semeada); pés e canteiro só se mudam na bandeja já semeada (bancada)
function htmlBandejaPlano(g, podeSemear) {
  const { p, inicio } = g, itens = g.falta.length ? g.falta : g.itens;
  const k = `${p.id}|${inicio}|${chaveDoPlantio(g.itens[0])}`;
  return htmlPacote({ p, canteiroEm: inicio, canteiro: g.itens[0].z.nome, chave: k, sug: daSugestao(g.itens[0]), varChave: chaveDoPlantio(g.itens[0]),
    semearAttr: podeSemear ? `data-es-semear-plano="${escapar(itens.map(chaveDoPlantio).join('\n'))}"` : '',
    extra: g.atrasada ? '<span class="es-tag atrasada">⚠️ atrasada</span>' : '',
    tirar: g.itens[0].z.origem?.[g.itens[0].e.entrada] === 'prancheta' ? `<button class="es-pac-tirar" data-es-tirar-prancheta="${escapar(chaveDoPlantio(g.itens[0]))}" title="Tirar do plano (e do canteiro)" aria-label="Tirar ${escapar(p.nome)} do plano">✕</button>` : '' });
}
// Planejada à mão: tem ✕ para tirar; o canteiro só se escolhe ao levar a muda
function htmlPacotePlanejado(s, podeSemear) {
  const p = plantaPorId(s.planta);
  if (!p) return '';
  return htmlPacote({ p, canteiroEm: mesDePlantarAMuda(p, s.mes), chave: 'mao|' + s.id, varChave: 'mao|' + s.id,
    semearAttr: podeSemear ? `data-es-semear-planejada="${escapar(s.id)}"` : '',
    tirar: `<button class="es-pac-tirar" data-es-tirar-planejada="${escapar(s.id)}" title="Tirar do plano" aria-label="Tirar ${escapar(p.nome)} do plano">✕</button>` });
}
// O ano da próxima vez do mês (1–12): este ano, ou o que vem se o mês já passou (pura)
const anoDoMes = (mes, hoje = new Date()) => hoje.getFullYear() + (mes < hoje.getMonth() + 1 ? 1 : 0);
// Tira as planejadas de meses que já passaram sem semear (pura)
const planejadasValidas = (lista, hoje = new Date()) => (lista || []).filter(s => !s.ano || s.ano * 12 + s.mes >= hoje.getFullYear() * 12 + hoje.getMonth() + 1);
// Ordem escolhida à mão (arrastando): quem está em "ordem" vem primeiro, nessa ordem; os outros depois, como vieram (pura)
function naOrdem(lista, chave, ordem = []) {
  const pos = new Map(ordem.map((k, i) => [k, i]));
  return lista.map((x, i) => [x, pos.has(chave(x)) ? pos.get(chave(x)) : ordem.length + i]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
}
// Nova ordem ao soltar "de" antes (ou depois) de "para"; chaves = as de agora, na ordem da tela (pura)
function moverNaOrdem(chaves, de, para, depois = false) {
  if (de === para || !chaves.includes(de) || !chaves.includes(para)) return chaves;
  const l = chaves.filter(k => k !== de);
  l.splice(l.indexOf(para) + (depois ? 1 : 0), 0, de);
  return l;
}
// O retângulo mais perto do ponto: primeiro a fileira, depois o lado → índice, ou -1 sem nenhum (pura)
function maisPerto(caixas, x, y) {
  const fora = (v, a, b) => Math.max(a - v, 0, v - b);
  let melhor = -1, dy = Infinity, dx = Infinity;
  caixas.forEach((c, i) => {
    const cy = fora(y, c.top, c.bottom), cx = fora(x, c.left, c.right);
    if (cy < dy || (cy === dy && cx < dx)) { melhor = i; dy = cy; dx = cx; }
  });
  return melhor;
}
// Arrastar um cartão da Estufa: onde = 'bancada' (bandejas) ou 'chao' (pacotinhos)
function moverCartaoEstufa(onde, de, para, depois) {
  const chaves = [...document.querySelectorAll(`#areaMinhas [data-arrastar^="${onde}|"]`)].map(el => el.dataset.arrastar.slice(onde.length + 1));
  const nova = moverNaOrdem(chaves, de, para, depois);
  if (nova === chaves) return;
  registrar();
  // as chaves que não estão na tela (pacotinhos de outros meses) mantêm a ordem que já tinham
  const fora = onde === 'chao' ? (estado.ordemEstufa?.chao || []).filter(k => !chaves.includes(k)) : [];
  estado.ordemEstufa = { ...(estado.ordemEstufa || {}), [onde]: [...nova, ...fora] };
  mudou();
}
// Quantos pacotinhos de cada planta no mês (1–12): id → n (do ✨, da 📋 com canteiro e sem canteiro)
function planejadasNaTela(mes = mesSol + 1) {
  const r = new Map(), mais = id => r.set(id, (r.get(id) || 0) + 1);
  for (const g of planoDoMes(mes, bandejasNaEstufa()).semear) mais(g.p.id);
  for (const s of planejadasNoMes(estado.semearPlanejado, mes)) mais(s.planta);
  return r;
}
// As semeaduras planejadas à mão para o mês (1–12), na ordem em que foram feitas (pura)
const planejadasNoMes = (lista, mes) => (lista || []).filter(s => s.mes === mes);

// Resumo da Estufa no painel de tarefas da aba Horta
function htmlEstufaResumo() {
  const hoje = hojeISO(), bandejas = bandejasNaEstufa(estado.diario, hoje);
  const itens = bandejas.map(r => {
    const p = plantaPorId(r.planta);
    if (!p) return '';
    const st = estadoDaBandeja(p, diasEntre(r.data, hoje));
    const txt = st.etapa === 'pronta' ? '✓ pronta para o canteiro' : st.etapa === 'aclimatar' ? '🌤️ aclimatar esta semana' : st.etapa === 'semente' ? 'germinando' : `semana ${st.semana} de ~${st.semanas}`;
    return `<li data-abrir-estufa><span class="e">${simbolo(ICONE_BANDEJA[st.etapa])}</span><span><b>${escapar(p.nome)}</b><div class="sub">${txt}</div></span></li>`;
  }).filter(Boolean);
  const comBandeja = new Set([...bandejas.map(r => r.planta),   // já semeada (bandeja ou canteiro) há pouco: sem lembrete
    ...estado.diario.filter(r => (r.tipo === 'semeadura' || r.tipo === 'plantio') && diasEntre(r.data, hoje) <= 30).map(r => r.planta)]);
  const doPlano = sugestoesDaEstufa().plano.filter(x => x.agora);
  const aMao = planejadasNoMes(estado.semearPlanejado, new Date().getMonth() + 1).filter(s => plantaPorId(s.planta));
  const pedidas = doPlano.map(x => `<li data-abrir-estufa><span class="e">${simbolo('semente')}</span><span><b>Semear ${escapar(x.p.nome)} na bandeja</b><div class="sub">${escapar(textoParaOPlano(x))} · ${x.celulas} células</div></span></li>`)
    .concat(aMao.map(s => `<li data-abrir-estufa><span class="e">${simbolo('semente')}</span><span><b>Semear ${escapar(plantaPorId(s.planta).nome)} na bandeja</b><div class="sub">planejada por você</div></span></li>`));
  const semear = pedidas.concat(sementesParaAgora(new Date().getMonth() + 1).filter(p => !comBandeja.has(p.id) && !doPlano.some(x => x.p.id === p.id) && !aMao.some(s => s.planta === p.id)).map(p => `<li ${comecaNaBandeja(p) ? 'data-abrir-estufa' : ''}><span class="e">${simbolo('semente')}</span><span><b>Semear ${escapar(p.nome)}</b><div class="sub">${
    { estufa: 'na estufa (bandeja)', canteiro: 'direto no canteiro', ambos: 'na estufa ou direto no canteiro' }[ondeSemear(p)]} — você tem as sementes</div></span></li>`));
  return `<details class="tarefas" data-chave="estufa" ${estaAberto('estufa', semear.length > 0 || itens.some(x => x.includes('pronta') || x.includes('aclimatar'))) ? 'open' : ''}>
    <summary>🪴 Estufa e sementes <span class="qtd">${itens.length + semear.length}</span></summary>
    ${semear.length ? `<ul>${semear.join('')}</ul>` : ''}
    ${itens.length ? `<ul>${itens.join('')}</ul>` : '<p class="nota">Nenhuma bandeja de mudas.</p>'}
    <button class="link" data-abrir-estufa>Abrir a Estufa ›</button>
  </details>`;
}

// ---------------------------------------------------------------------
//  Tela da aba
// ---------------------------------------------------------------------

// Painel da direita: na Horta, a planta escolhida; na Estufa, as sementes
function htmlPainelMinhas() {
  if (modo === 'estufa') return htmlLateralSementes();
  if (plantaMinhas?.startsWith('estufa|') && mesSol === new Date().getMonth()) {
    const r = bandejasNaEstufa().find(b => b.id === plantaMinhas.slice(7));
    if (r && plantaPorId(r.planta)) return htmlPainelBandeja(r);
  }
  const x = plantaMinhas && plantacoes(mesSol + 1).find(q => q.fase && `${q.z.id}|${q.e.entrada}` === plantaMinhas);
  if (!x) return `<h2>Planta</h2><p class="vazio">${TXT.clique} numa planta para ver o que fazer com ela. A ficha (época, sol, dicas) fica no Catálogo.</p>`;
  return htmlQuadroPlanta(x.z, x.e, x.comeco) + htmlEtapas(x.e.p, x.e.inicio, x.comeco, x.fase);
}

function renderMinhas() {
  const box = $('areaMinhas');
  if (!box || (modo !== 'minhas' && modo !== 'estufa')) return;
  const painel = $('painelMinhas');
  const buscando = modo === 'estufa' && painel.contains(document.activeElement) && document.activeElement.matches('[data-es-busca]');
  if (!buscando) painel.innerHTML = htmlPainelMinhas();
  else painel.querySelector('.es-lista').innerHTML = htmlListaSementes();   // não tira o foco de quem está digitando na busca
  if (modo === 'estufa') { box.innerHTML = htmlEstufa(); return; }
  box.innerHTML = `<div class="mp-topo">
      <h2>Minhas Plantas</h2>
      <div class="seg mp-vista"><button class="${vistaMinhas === 'canteiro' ? 'ativa' : ''}" data-mp-vista="canteiro">Por canteiro</button><button class="${vistaMinhas === 'planta' ? 'ativa' : ''}" data-mp-vista="planta">Por planta</button></div>
    </div>
    ${vistaCal === 'ano' ? htmlAnoMinhas() : htmlHorta()}`;
}

// "12|alface#2" → [12, "alface#2"] (só o primeiro "|" separa: o nome pode ter outro)
const partirChave = k => { const i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };
function montarMinhas() {
  for (const lugar of [$('areaMinhas'), $('painelMinhas')]) montarEventosMinhas(lugar);
  // "Abrir a Estufa" no painel de tarefas da aba Horta
  document.addEventListener('click', ev => { if (ev.target.closest('[data-abrir-estufa]')) abrirEstufa(); });
  // escolher o canteiro (janela da 📋): marca o botão e guarda em .pl-canteiro
  document.addEventListener('click', ev => {
    const b = ev.target.closest('.pl-cants [data-pl-cant]');
    if (!b) return;
    const w = b.closest('.pl-escolha');
    w.querySelectorAll('.pl-cants [data-pl-cant]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    w.querySelector('.pl-canteiro').value = b.dataset.plCant;
    // na janela de semear várias: o nome escolhido aparece na linha, e a escolha fecha
    const linha = w.closest('.pl-linha');
    if (linha) { linha.querySelector('[data-pl-abrir]').textContent = `➜ ${b.dataset.plCant ? zonaPorId(Number(b.dataset.plCant))?.nome : 'Ainda não sei'} ✎`; w.hidden = true; }
  });
  // abre/fecha os botõezinhos de uma linha
  document.addEventListener('click', ev => {
    const b = ev.target.closest('#dialogoCaixa [data-pl-abrir]');
    if (b) { const w = b.closest('.pl-linha').querySelector('.pl-escolha'); w.hidden = !w.hidden; }
  });
}
// A imagem que segue o mouse: uma cópia só do cartão, fora da tela (o cartão de verdade desenha a prateleira de ponta a ponta)
function copiaParaArrastar(el) {
  const caixa = document.createElement('div'), copia = el.cloneNode(true);
  caixa.className = `foto-arrastar ${el.closest('.es-chao') ? 'es-chao' : ''}`;
  copia.style.width = el.offsetWidth + 'px'; copia.style.boxSizing = 'border-box';
  caixa.append(copia); document.body.append(caixa);
  return caixa;
}
function montarEventosMinhas(lugar) {
  lugar.addEventListener('click', ev => {
    const b = ev.target.closest('[data-mp-abrir], [data-mp-comeco], [data-mp-vista], [data-es-ordem], [data-mp-horta], [data-mp-estufa], [data-es-semear], [data-es-tenho], [data-es-filtro], [data-es-levar], [data-es-tirar], [data-es-variedade], [data-es-var-pacote], [data-es-semear-plano], [data-es-levar-todos], [data-es-planejar-planta], [data-es-tirar-planejada], [data-es-tirar-prancheta], [data-es-semear-planejada], [data-mes-cal], [data-mes-passo], [data-vista], [data-ver-planta]');
    if (!b) return;
    const d = b.dataset;
    if (d.verPlanta) { verNoCatalogo(d.verPlanta); return; }
    if (d.mpAbrir) {
      plantaMinhas = plantaMinhas === d.mpAbrir ? null : d.mpAbrir;
      renderMinhas();
      if (plantaMinhas) abrirPainelDetalhe();   // tela estreita: o painel abre por cima
      else if (telaEstreita.matches) definirPainel('dir', true);
    } else if (d.mpComeco) {
      const [zonaId, entrada] = partirChave(d.mpComeco), z = zonaPorId(Number(zonaId));
      if (d.valor && z && comecoDe(z, entrada, plantaPorId(idDaEntrada(entrada))) === d.valor) return;   // já está assim
      trocarComeco(Number(zonaId), entrada);
    } else if (d.mpVista) {
      vistaMinhas = d.mpVista;
      try { localStorage.setItem('horta.vistaMinhas', vistaMinhas); } catch { /* só nesta sessão */ }
      renderMinhas();
    }
    else if (d.esOrdem) {
      ordemPlanoEstufa = d.esOrdem;
      try { localStorage.setItem('horta.ordemPlanoEstufa', ordemPlanoEstufa); } catch { /* só nesta sessão */ }
      renderMinhas();
    }
    else if (d.mpEstufa !== undefined) abrirEstufa();
    else if (d.mpHorta) abrirNaHorta(Number(d.mpHorta));
    else if (d.esSemear) semearNaEstufa(d.esSemear, Number(d.celulas) || 0, Number(d.mesPlantar) || null);
    else if (d.esTenho) alternarSemente(d.esTenho);
    else if (d.esFiltro) { filtroSementes = d.esFiltro; $('painelMinhas').innerHTML = htmlPainelMinhas(); }
    else if (d.esLevar) levarDaBandeja(d.esLevar);
    else if (d.esTirar) tirarDaEstufa(d.esTirar);
    else if (d.esVariedade) nomearVariedade(d.esVariedade);
    else if (d.esVarPacote) nomearVariedadePacote(d.esVarPacote);
    else if (d.esSemearPlano) semearDoPlano(d.esSemearPlano.split('\n'));
    else if (d.esLevarTodos) levarAosCanteiros(d.esLevarTodos);
    else if (d.esPlanejarPlanta) planejarPlanta(d.esPlanejarPlanta, mesSol + 1);
    else if (d.esTirarPrancheta) tirarDaPrancheta(d.esTirarPrancheta);
    else if (d.esTirarPlanejada) tirarPlanejada(d.esTirarPlanejada);
    else if (d.esSemearPlanejada) semearPlanejada(d.esSemearPlanejada);
  });
  // Arrastar cartões da Estufa (bancada ou chão); a linha verde mostra onde cai
  let arrastando = null;
  const limparAlvo = () => lugar.querySelectorAll('.soltar-antes, .soltar-depois').forEach(el => el.classList.remove('soltar-antes', 'soltar-depois'));
  // em cima de um cartão ou no vazio da prateleira (ex.: depois do último): vale o mais perto
  const alvo = ev => {
    const parte = arrastando && ev.target.closest?.('.es-dentro, .es-chao');
    if (!parte) return null;
    const els = [...parte.querySelectorAll(`[data-arrastar^="${arrastando.split('|')[0]}|"]`)], caixas = els.map(el => el.getBoundingClientRect());
    const i = maisPerto(caixas, ev.clientX, ev.clientY);
    return i < 0 ? null : { el: els[i], depois: ev.clientX > caixas[i].left + caixas[i].width / 2 };
  };
  // num campo (pés, canteiro), o cartão deixa de ser arrastável para dar para selecionar o texto
  lugar.addEventListener('pointerdown', ev => {
    const el = ev.target.closest?.('.estufa [data-arrastar]');
    if (el) el.draggable = !ev.target.closest('input, select, textarea');
  });
  lugar.addEventListener('dragstart', ev => {
    const el = ev.target.closest?.('.estufa [data-arrastar]');
    if (!el) return;
    arrastando = el.dataset.arrastar;
    ev.dataTransfer.setData('text/plain', arrastando); ev.dataTransfer.effectAllowed = 'move';
    const foto = copiaParaArrastar(el), b = el.getBoundingClientRect();
    ev.dataTransfer.setDragImage(foto.firstChild, ev.clientX - b.left, ev.clientY - b.top);
    setTimeout(() => foto.remove());   // o navegador já copiou
    el.classList.add('arrastando');
  });
  lugar.addEventListener('dragover', ev => {
    const a = alvo(ev);
    limparAlvo();   // fora do lugar: sem linha verde
    if (!a) return;
    ev.preventDefault(); ev.dataTransfer.dropEffect = 'move';
    if (a.el.dataset.arrastar !== arrastando) a.el.classList.add(a.depois ? 'soltar-depois' : 'soltar-antes');
  });
  lugar.addEventListener('dragleave', ev => { if (!lugar.contains(ev.relatedTarget)) limparAlvo(); });
  lugar.addEventListener('drop', ev => {
    const a = alvo(ev);
    if (!a) return;
    ev.preventDefault();
    const [onde, ...de] = arrastando.split('|'), para = a.el.dataset.arrastar.slice(onde.length + 1);
    limparAlvo(); arrastando = null;
    moverCartaoEstufa(onde, de.join('|'), para, a.depois);
  });
  lugar.addEventListener('dragend', () => { arrastando = null; limparAlvo(); lugar.querySelectorAll('.arrastando').forEach(el => el.classList.remove('arrastando')); });
  lugar.addEventListener('input', ev => {
    if (!ev.target.matches('[data-es-busca]')) return;
    buscaSementes = ev.target.value;
    $('painelMinhas').querySelector('.es-lista').innerHTML = htmlListaSementes();   // só a lista: a busca continua com o foco
  });
  lugar.addEventListener('change', ev => {
    const q = ev.target.closest('[data-es-qtd], [data-es-mover]');
    if (q) {
      const [zonaId, entrada] = partirChave(q.dataset.esQtd || q.dataset.esMover);
      if (q.dataset.esQtd) quantidadeDoPlantio(Number(zonaId), entrada, q.value);
      else moverPlantio(Number(zonaId), entrada, Number(q.value));
      return;
    }
    const c = ev.target.closest('[data-mp-passo]');
    if (!c) return;
    const [zonaId, entrada] = partirChave(c.dataset.mpPasso);
    marcarPasso(Number(zonaId), entrada, c.dataset.passo);
  });
}
