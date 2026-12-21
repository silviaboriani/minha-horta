'use strict';

// =====================================================================
//  Minha Horta — Fase 4: o que plantar em cada área
//  Sugestões por sol, época e vizinhança; avisos de plantas que não combinam.
// =====================================================================

const TIPOS_PLANTAVEIS = ['canteiro', 'outro'];
const TIPOS_SEM_VIZINHANCA = ['muro', 'caminho', 'composteira'];
const DISTANCIA_VIZINHA_M = 1.5;   // áreas a até 1,5 m uma da outra (um caminho e um pouco) são "vizinhas"
const DISTANCIA_PLANTAS_M = 1;     // no mesmo canteiro, plantas posicionadas a até 1 m uma da outra estão "perto"

let cacheAnalise = null;
let buscaPlanta = '';
let ultimaAdicionada = null;     // { zona, id } — para mostrar as companheiras


// "set–jan", "mar–mai, ago", "o ano todo"
function faixaMeses(lista) {
  const ms = [...new Set(lista)].sort((a, b) => a - b);
  if (!ms.length) return '—';
  if (ms.length === 12) return 'o ano todo';
  // começa num mês cujo anterior não está na lista, para juntar dez–jan
  const inicio = ms.find(m => !ms.includes(m === 1 ? 12 : m - 1)) ?? ms[0];
  const ordem = [];
  for (let k = 0; k < 12; k++) { const m = (inicio - 1 + k) % 12 + 1; if (ms.includes(m)) ordem.push(m); }
  const faixas = [];
  let a = ordem[0], b = ordem[0];
  for (const m of ordem.slice(1)) {
    if (m === b % 12 + 1) b = m;
    else { faixas.push([a, b]); a = b = m; }
  }
  faixas.push([a, b]);
  return faixas.map(([x, y]) => x === y ? MESES_CURTOS[x - 1] : `${MESES_CURTOS[x - 1]}–${MESES_CURTOS[y - 1]}`).join(', ');
}

// ---------------------------------------------------------------------
//  Análise
// ---------------------------------------------------------------------

function vizinhasDeZonas() {
  const { cols, celulas } = estado;
  const R = Math.round(DISTANCIA_VIZINHA_M * 100 / estado.tamanhoCelulaCm);
  const ignorar = new Set(estado.zonas.filter(z => TIPOS_SEM_VIZINHANCA.includes(z.tipo)).map(z => z.id));
  const viz = {};
  for (let i = 0; i < celulas.length; i++) {
    const a = celulas[i];
    if (!a || ignorar.has(a)) continue;
    const c = i % cols, r = (i - c) / cols;
    // só as bordas da área interessam
    if (celula(c - 1, r) === a && celula(c + 1, r) === a && celula(c, r - 1) === a && celula(c, r + 1) === a) continue;
    for (let dr = -R; dr <= R; dr++) {
      for (let dc = -R; dc <= R; dc++) {
        const b = celula(c + dc, r + dr);
        if (b > 0 && b !== a && !ignorar.has(b)) (viz[a] || (viz[a] = new Set())).add(b);
      }
    }
  }
  return viz;
}

const areaDePe = p => p.esp[0] * p.esp[1] / 10000;   // m² por planta
// Quantidade mínima que vale a pena plantar: miúdas (cebola, cenoura…) 10 pés,
// médias (alface, couve…) 3, grandes (abóbora, tomate…) 1
// (ervas e flores: qualquer quantidade vale a pena)
const minPes = p => (p.cat === 'ervas' || p.cat === 'flores' ? 1 : areaDePe(p) < 0.05 ? 10 : areaDePe(p) < 0.3 ? 3 : 1);

// Em quais OUTRAS áreas esta planta já está, nos mesmos meses
function repetidaEmOutras(an, zonaId, id, ativos) {
  const outras = [];
  for (const z of estado.zonas) {
    if (z.id === zonaId) continue;
    if ((an.entradasPorZona[z.id] || []).some(e => e.id === id && seCruzam(ativos, e.ativos))) outras.push(z);
  }
  return outras;
}
const naEpoca = (p, m) => p.sem.includes(m) || p.tr.includes(m);

// ---- Distâncias reais (plantas posicionadas dentro dos canteiros) ----
// Quadrados da borda de cada área (bastam para medir distâncias)
function bordasDasZonas() {
  const { cols, celulas } = estado;
  const res = {};
  celulas.forEach((id, i) => {
    if (!id) return;
    const c = i % cols, r = (i - c) / cols;
    if (celula(c - 1, r) === id && celula(c + 1, r) === id && celula(c, r - 1) === id && celula(c, r + 1) === id) return;
    (res[id] || (res[id] = [])).push(i);
  });
  return res;
}
// Dois conjuntos de quadrados estão a menos de DISTANCIA_PLANTAS_M um do outro?
function pertoCels(a, b) {
  if (!a.length || !b.length) return false;
  const cols = estado.cols;
  const R = Math.round(DISTANCIA_PLANTAS_M * 100 / estado.tamanhoCelulaCm);
  const caixa = l => {
    let c0 = Infinity, c1 = -1, r0 = Infinity, r1 = -1;
    for (const i of l) { const c = i % cols, r = (i - c) / cols; if (c < c0) c0 = c; if (c > c1) c1 = c; if (r < r0) r0 = r; if (r > r1) r1 = r; }
    return { c0, c1, r0, r1 };
  };
  const ka = caixa(a), kb = caixa(b);
  if (ka.c0 - kb.c1 > R || kb.c0 - ka.c1 > R || ka.r0 - kb.r1 > R || kb.r0 - ka.r1 > R) return false;
  const [menor, maior] = a.length <= b.length ? [a, b] : [b, a];
  const B = new Set(maior);
  for (const i of menor) {
    const c = i % cols, r = (i - c) / cols;
    for (let dr = -R; dr <= R; dr++) for (let dc = -R; dc <= R; dc++) {
      const cc = c + dc, rr = r + dr;
      if (cc >= 0 && rr >= 0 && cc < cols && rr < estado.rows && B.has(rr * cols + cc)) return true;
    }
  }
  return false;
}
// Onde uma planta está: a posição marcada, ou o canteiro inteiro (borda)
const celsDe = (e, zonaId, bordas) => (e.pos && e.pos.length ? e.pos : (bordas[zonaId] || []));

function analiseHorta() {
  if (cacheAnalise && cacheAnalise.mes === mesSol) return cacheAnalise;
  const mes = mesSol + 1;
  const sol = solPorZona();
  const viz = vizinhasDeZonas();
  const cont = contarCelulas();
  const lado = estado.tamanhoCelulaCm / 100;
  const geada = mesesGeada();
  const porZona = {};
  const entradasPorZona = {};
  for (const z of estado.zonas) entradasPorZona[z.id] = entradasDaZona(z);
  const bordas = bordasDasZonas();

  for (const z of estado.zonas) {
    if (!(z.plantas || []).length) continue;
    const ents = entradasPorZona[z.id];
    const area = (cont[z.id] || 0) * lado * lado;
    const horas = sol[z.id] ? sol[z.id].media : null;
    const vizinhas = [...(viz[z.id] || [])].map(zonaPorId).filter(Boolean);
    const plantas = [];
    let mal = 0, atencao = 0;

    // Espaço mês a mês: só contam as plantas que estão no canteiro naquele mês.
    // Plantas com quantidade definida ocupam espaço fixo; o espaço livre é dividido
    // igualmente entre as que estão sem quantidade (sugestão).
    const usoMes = {}, semQtdMes = {};
    for (let m = 1; m <= 12; m++) {
      usoMes[m] = 0; semQtdMes[m] = 0;
      for (const e of ents) {
        if (!e.p || !e.ativos.has(m)) continue;
        if (e.pos.length) usoMes[m] += e.posArea;            // posicionada: reserva a área marcada
        else if (e.qtd) usoMes[m] += e.qtd * areaDePe(e.p); else semQtdMes[m]++;
      }
    }
    const mesesExcesso = Object.keys(usoMes).map(Number).filter(m => usoMes[m] > area + 1e-9);

    for (const e of ents) {
      const { entrada, id, p, inicio, ativos } = e;
      const problemas = [];
      let pes = null, sugestao = null, maximo = null;
      const status = statusNaFaixa(e, mes);
      if (p) {
        const ap = areaDePe(p);
        const ms = [...ativos];
        if (e.pos.length) {
          // Posicionada: cabe o que couber na área marcada
          maximo = Math.floor(e.posArea / ap + 1e-9);
          if (e.qtd) pes = e.qtd; else sugestao = Math.min(maximo, quantidadeAlvo(p));
          if (maximo < 1) problemas.push({ nivel: 'mal', texto: `📍 A área marcada (${fmt(e.posArea, 2)} m²) é pequena demais — cada pé precisa de ~${fmt(ap, 2)} m²` });
          else if (e.qtd && e.qtd > maximo) problemas.push({ nivel: 'mal', texto: `📍 Na área marcada cabem só ${maximo} pés` });
          else if (!e.qtd && maximo < minPes(p)) problemas.push({ nivel: 'atencao', texto: `🔢 Na área marcada cabem só ${maximo} pés — marque mais espaço` });
        } else if (e.qtd) {
          pes = e.qtd;
          maximo = Math.max(0, Math.min(...ms.map(m => Math.floor((area - usoMes[m] + pes * ap) / ap + 1e-9))));
          if (pes < minPes(p)) {
            problemas.push({ nivel: 'atencao', texto: `🔢 Só ${pes} ${pes === 1 ? 'pé' : 'pés'} — para valer a pena, plante pelo menos ${minPes(p)}${maximo >= minPes(p) ? ` (cabem até ${maximo})` : ', ou tire a planta deste canteiro'}` });
          }
        } else {
          const fatia = Math.min(...ms.map(m => Math.max(0, area - usoMes[m]) / Math.max(1, semQtdMes[m])));
          const cabem = Math.floor(fatia / ap + 1e-9);
          sugestao = Math.min(cabem, quantidadeAlvo(p));   // o que a casa precisa, sem passar do que cabe
          if (sugestao < 1) {
            problemas.push({ nivel: 'mal', texto: fatia <= 0
              ? '📏 Não sobra espaço para ela nos meses em que fica no canteiro — diminua outras plantas'
              : `📏 Não cabe: cada pé precisa de ~${fmt(ap, 2)} m² e sobram ~${fmt(fatia, 2)} m² para ela` });
          } else if (cabem < minPes(p) && sugestao < minPes(p) && quantidadeAlvo(p) >= minPes(p)) {
            problemas.push({ nivel: 'atencao', texto: `🔢 Só cabem ~${sugestao} pés aqui — pouco para valer a pena (o ideal é ${minPes(p)} ou mais). Tire outra planta ou mude o mês.` });
          }
        }
        // Sol
        if (horas !== null && horas < p.sol) {
          problemas.push(horas >= p.sol - 1.5
            ? { nivel: 'atencao', texto: `⛅ Sol um pouco abaixo do ideal (${fmt(horas, 1)} h; ideal ${p.sol} h ou mais)` }
            : { nivel: 'mal', texto: `☁️ Pouco sol para ela: ${fmt(horas, 1)} h por dia (precisa de ${p.sol} h ou mais)` });
        }
        // Vizinhas ruins na mesma área — só se ficam no canteiro ao mesmo tempo
        // (se as duas estão posicionadas, só conta se ficarem a menos de 1 m)
        const minhas = celsDe(e, z.id, bordas);
        const ruins = ents.filter(o => o.id && o.id !== id && saoInimigas(id, o.id) && seCruzam(ativos, o.ativos) &&
          (!e.pos.length || !o.pos.length || pertoCels(e.pos, o.pos)));
        if (ruins.length) problemas.push({ nivel: 'mal', texto: `⚠️ Não combina com ${[...new Set(ruins.map(o => nomePlanta(o.id)))].join(', ')} (mesma área, mesma época)` });
        // Vizinhas ruins nas áreas próximas
        for (const v of vizinhas) {
          const ruinsV = (entradasPorZona[v.id] || []).filter(o => o.id && saoInimigas(id, o.id) && seCruzam(ativos, o.ativos) &&
            ((!e.pos.length && !o.pos.length) || pertoCels(minhas, celsDe(o, v.id, bordas))));
          const nomes = [...new Set(ruinsV.map(o => nomePlanta(o.id)))];
          if (nomes.length) problemas.push({ nivel: 'atencao', texto: `⚠️ ${nomes.join(', ')} ${nomes.length > 1 ? 'estão' : 'está'} perto, em ${v.nome}` });
        }
        // Rotação de culturas
        const rot = conflitoRotacao(z.id, p, inicio, ativos, ents, entrada);
        if (rot) problemas.push({ nivel: 'atencao', texto: `🔄 Rotação: ${rot} — melhor alternar com outra família` });
        // Mesma cultura em outro canteiro, nos mesmos meses
        // (flores companheiras, como tagetes e capuchinha, podem — e devem — se repetir)
        const outrasZonas = p.cat === 'flores' ? [] : estado.zonas.filter(o => o.id !== z.id &&
          (entradasPorZona[o.id] || []).some(x => x.id === id && seCruzam(ativos, x.ativos)));
        if (outrasZonas.length) {
          problemas.push({ nivel: 'atencao', texto: `🔁 ${p.nome} também está em ${outrasZonas.map(o => o.nome).join(', ')} na mesma época — que tal outra cultura aqui?` });
        }
        // Época de plantio
        if (!p.perene && !mesesDeIrProCanteiro(p).includes(inicio)) {
          problemas.push({ nivel: 'atencao', texto: `📅 Plantar em ${MESES[inicio - 1].toLowerCase()} está fora de época (época: ${faixaMeses(mesesDeIrProCanteiro(p))})` });
        }
        // Possível, mas não é o melhor mês
        if (!p.perene && temMelhor(p) && mesesDeIrProCanteiro(p).includes(inicio) && !mesesBons(p).includes(inicio)) {
          problemas.push({ nivel: 'info', texto: `📅 ${MESES[inicio - 1]} dá, mas a melhor época é ${faixaMeses(mesesBons(p))}` });
        }
        // Geada
        const frio = geada.filter(m => ativos.has(m));
        if (p.geada && frio.length) {
          problemas.push({ nivel: 'atencao', texto: `❄️ Fica no canteiro em ${faixaMeses(frio)}, época de geada — proteja ou mude o mês de plantio` });
        }
      }
      mal += problemas.filter(x => x.nivel === 'mal').length;
      atencao += problemas.filter(x => x.nivel === 'atencao').length;
      plantas.push({ entrada, id, problemas, pes, sugestao, maximo, inicio, status, ativos, areaPe: p ? areaDePe(p) : 0, pos: e.pos, posArea: e.posArea, comeco: e.comeco });
    }
    if (mesesExcesso.length) mal++;
    const usado = usoMes[mes];
    porZona[z.id] = {
      zonaId: z.id, plantas, mal, atencao, area, horas, vizinhas, usoMes, mesesExcesso,
      usado, livre: area - usado, excesso: usado > area + 1e-9, semQtd: semQtdMes[mes],
    };
  }
  cacheAnalise = { mes: mesSol, porZona, viz, sol, entradasPorZona, cont };
  return cacheAnalise;
}

// Quantos pés contam no espaço: a quantidade escolhida; sem ela, a sugerida ("💡 usar ~N"),
// para a barra não mudar quando a sugestão é aceita; sem sugestão, o mínimo que vale a pena.
function pesQueContam(e, sugestoes) {
  if (e.qtd) return e.qtd;
  const s = sugestoes?.get(e.entrada);
  return s > 0 ? s : minPes(e.p);
}
// Sugestões de quantidade das plantas de uma área (entrada → pés), da análise
const sugestoesDaZona = (an, zonaId) => new Map((an.porZona[zonaId]?.plantas || []).map(x => [x.entrada, x.sugestao]));

// Situação do canteiro no mês: livre, cabe mais ou cheio.
// Plantas sem quantidade contam com a quantidade sugerida (veja pesQueContam).
// Cores: cheio = verde (é o objetivo), cabe mais = amarelo, livre = azul. Vermelho só para problemas.
const SITUACAO = {
  livre:  { icone: '○', nome: 'livre' },
  espaco: { icone: '◐', nome: 'cabe mais' },
  cheio:  { icone: '●', nome: 'cheio' },
};
function situacaoEspaco(zonaId, m = mesSol + 1) {   // m: o mês (1–12); sem ele, o da tela
  const z = zonaPorId(zonaId);
  if (!z || !TIPOS_PLANTAVEIS.includes(z.tipo)) return null;
  const an = analiseHorta();
  const lado = estado.tamanhoCelulaCm / 100;
  const area = (an.cont[zonaId] || 0) * lado * lado;
  const ents = (an.entradasPorZona[zonaId] || []).filter(e => e.p && e.ativos.has(m));
  if (!ents.length) return { tipo: 'livre', ...SITUACAO.livre, livre: area, area };
  const sugs = sugestoesDaZona(an, zonaId);
  const ocupado = ents.reduce((s, e) => s + (e.pos.length ? e.posArea : pesQueContam(e, sugs) * areaDePe(e.p)), 0);
  const livre = Math.max(0, area - ocupado);
  const tipo = livre < area * 0.15 ? 'cheio' : 'espaco';
  return { tipo, ...SITUACAO[tipo], livre, area };
}

// Espaço livre (m²) do canteiro em todos os meses em que uma planta nova ficaria nele.
// Plantas sem quantidade contam com a quantidade sugerida (igual à etiqueta do canteiro).
function livreNosMeses(area, ents, ativos, sugestoes) {
  const uso = m => ents.reduce((s, e) => s + (!e.p || !e.ativos.has(m) ? 0
    : e.pos.length ? e.posArea : pesQueContam(e, sugestoes) * areaDePe(e.p)), 0);
  return Math.max(0, Math.min(...[...ativos].map(m => area - uso(m))));
}
const cabemPes = (livre, p) => Math.floor(livre / areaDePe(p) + 1e-9);
// Não cabe: nem o mínimo de pés que vale a pena plantar
const naoCabe = (livre, p) => cabemPes(livre, p) < Math.max(1, minPes(p));

// O que aparece ao abrir uma planta da lista do canteiro (pura): época, sol, espaço e colheita, cada um com uma explicação curta.
// d = { mes (1–12), inicio, ativos, horas (null = sem medida), livre, area (m²), cabem }
function detalhesDaSugestao(p, d) {
  const mes = MESES[d.mes - 1].toLowerCase(), bons = mesesBons(p), possiveis = mesesDeIrProCanteiro(p);
  const det = [];
  if (bons.includes(d.mes) && temMelhor(p)) det.push({ icone: 'epoca', nivel: 'bem', titulo: 'Melhor época', texto: `${mes} é um dos melhores meses para plantar.` });
  else if (bons.includes(d.mes)) det.push({ icone: 'epoca', nivel: 'bem', titulo: 'Boa época', texto: `dá para plantar em ${mes}.` });
  else if (possiveis.includes(d.mes)) det.push({ icone: 'epoca', nivel: 'info', titulo: 'Época possível', texto: `dá para plantar em ${mes}, mas não é o ideal. Melhor: ${faixaMeses(bons)}.` });
  else det.push({ icone: 'epoca', nivel: 'atencao', titulo: 'Fora de época', texto: `plante em ${faixaMeses(possiveis)}.` });
  if (d.horas === null) det.push({ icone: 'sol', nivel: 'info', titulo: 'Sol', texto: `precisa de ${p.sol} h por dia (o sol deste canteiro ainda não foi medido).` });
  else if (d.horas >= p.sol) det.push({ icone: 'sol', nivel: 'bem', titulo: 'Sol ok', texto: `precisa de ${p.sol} h por dia; aqui bate ≈ ${fmt(d.horas, 1)} h.` });
  else det.push({ icone: 'nuvem', nivel: d.horas >= p.sol - 1.5 ? 'atencao' : 'mal', titulo: d.horas >= p.sol - 1.5 ? 'Sol um pouco curto' : 'Pouco sol', texto: `precisa de ${p.sol} h por dia; aqui bate ≈ ${fmt(d.horas, 1)} h.` });
  const pe = fmt(areaDePe(p), 2);
  if (d.cabem < Math.max(1, minPes(p))) det.push({ icone: 'espaco', nivel: 'mal', titulo: 'Não cabe', texto: `cada pé precisa de ≈ ${pe} m²; sobram ≈ ${fmt(Math.max(0, d.livre), 2)} m² nesses meses.` });
  else det.push({ icone: 'espaco', nivel: 'info', titulo: `Cabem até ${d.cabem} ${d.cabem === 1 ? 'pé' : 'pés'}`, texto: `cada pé precisa de ≈ ${pe} m²${d.livre < d.area ? '; conta só o espaço livre nesses meses' : ''}.` });
  const flor = ehFlor(p), colhe = [...d.ativos].filter(m => statusNoMes(p, d.inicio, m) === 'colher');
  if (colhe.length) det.push({ icone: 'epoca', nivel: 'info', titulo: flor ? 'Flores' : 'Colheita', texto: `plantando em ${MESES[d.inicio - 1].toLowerCase()}, ${flor ? 'floresce' : 'colhe'} em ${faixaMeses(colhe)}.` });
  return det;
}

// Lista de sugestões (ou resultados da busca) para uma área
// opc.mes: avaliar outro mês
function sugestoesPara(z, texto, opc = {}) {
  const an = analiseHorta();
  const mes = opc.mes || mesSol + 1;
  const ids = idsDaZona(z);
  const horas = an.sol[z.id] ? an.sol[z.id].media : null;
  const cont = contarCelulas();
  const lado = estado.tamanhoCelulaCm / 100;
  const area = (cont[z.id] || 0) * lado * lado;
  const vizinhas = [...(an.viz[z.id] || [])].map(zonaPorId).filter(Boolean);
  // Plantas (com seus meses no canteiro) desta área e das vizinhas
  const entsAqui = an.entradasPorZona[z.id] || [], sugsAqui = sugestoesDaZona(an, z.id);
  const entsViz = vizinhas.flatMap(v => (an.entradasPorZona[v.id] || []).map(e => ({ ...e, zona: v })));
  const usoMes = an.porZona[z.id]?.usoMes;
  const t = normalizar(texto);

  let lista = todasPlantas().filter(p => !ids.includes(p.id));
  if (t) lista = lista.filter(p => [p.nome, ...(p.alias || [])].some(n => normalizar(n).includes(t)));

  const res = lista.map(p => {
    let pontos = 0, ok = true;
    const motivos = [];
    // Ela entraria no canteiro no mês planejado (ou no próximo mês bom); para colher em X, no mês que dá colheita em X
    const inicio = inicioPadrao(p, mes), mesEpoca = mes;
    const ativos = mesesAtivos(p, inicio);
    const junto = entsAqui.filter(o => o.id && seCruzam(ativos, o.ativos)).map(o => o.id);
    const juntoViz = entsViz.filter(o => o.id && seCruzam(ativos, o.ativos));
    if (mesesBons(p).includes(mesEpoca)) { pontos += 3; if (temMelhor(p)) motivos.push({ nivel: 'bem', icone: 'epoca', texto: 'melhor época' }); }
    else if (mesesDeIrProCanteiro(p).includes(mesEpoca)) { pontos += 1; motivos.push({ nivel: 'info', icone: 'epoca', texto: 'época possível' }); }
    else { ok = false; motivos.push({ nivel: 'atencao', icone: 'epoca', texto: `época: ${faixaMeses(mesesDeIrProCanteiro(p))}` }); }

    if (horas === null || horas >= p.sol) { pontos += 2; if (horas !== null) motivos.push({ nivel: 'bem', icone: 'sol', texto: 'sol ok' }); }
    else if (horas >= p.sol - 1.5) { pontos -= 1; motivos.push({ nivel: 'atencao', icone: 'nuvem', texto: 'sol um pouco curto' }); }
    else { ok = false; motivos.push({ nivel: 'mal', icone: 'nuvem', texto: `precisa de ${p.sol} h de sol` }); }

    const etiquetas = [];
    const ruins = [...new Set(junto.filter(o => saoInimigas(p.id, o)))];
    if (ruins.length) { pontos -= 6; etiquetas.push({ tipo: 'ruim', icone: 'nao', texto: `não combina com ${ruins.map(nomePlanta).join(', ')}` }); }
    const boas = [...new Set(junto.filter(o => saoAmigas(p.id, o)))];
    if (boas.length) { pontos += 2 * boas.length; motivos.push({ nivel: 'bem', icone: 'combina', combina: true, texto: `combina com ${boas.map(nomePlanta).join(', ')}` }); }

    const ruinsV = [...new Set(juntoViz.filter(v => saoInimigas(p.id, v.id)).map(v => v.id))];
    if (ruinsV.length) { pontos -= 2; etiquetas.push({ tipo: 'perto', icone: 'alerta', texto: `${ruinsV.map(nomePlanta).join(', ')} no canteiro vizinho` }); }
    const boasV = [...new Set(juntoViz.filter(v => saoAmigas(p.id, v.id)).map(v => v.id))].filter(id => !boas.includes(id));
    if (boasV.length) { pontos += Math.min(3, boasV.length); motivos.push({ nivel: 'bem', icone: 'vizinha', texto: `vizinha de ${boasV.slice(0, 3).map(nomePlanta).join(', ')}` }); }

    const livre = livreNosMeses(area, entsAqui, ativos, sugsAqui);
    const cabem = cabemPes(livre, p);
    if (cabem < 1) { ok = false; motivos.push({ nivel: 'mal', icone: 'espaco', texto: livre < area ? 'não cabe no espaço livre' : 'precisa de mais espaço' }); }
    else if (cabem < minPes(p)) { ok = false; motivos.push({ nivel: 'mal', icone: 'espaco', texto: `só cabem ${cabem}` }); }
    else if (livre < area) motivos.push({ nivel: 'info', icone: 'espaco', texto: `cabem até ${cabem}` });
    pontos += pontosDeEspaco(livre, p);
    const rotS = conflitoRotacao(z.id, p, inicio, ativos, entsAqui, null);
    if (rotS) { pontos -= 3; motivos.push({ nivel: 'atencao', icone: 'rotacao', texto: `${rotS.split(' (mesma')[0]} (mesma família)` }); }
    // Evita repetir a mesma cultura em outro canteiro na mesma época
    const repetida = p.cat === 'flores' ? [] : repetidaEmOutras(an, z.id, p.id, ativos);
    if (repetida.length) { pontos -= 4; etiquetas.push({ tipo: 'repetida', icone: 'repetida', texto: `já plantada em ${repetida.slice(0, 2).map(v => v.nome).join(', ')}` }); }
    if (naLista(p.id)) pontos += 1;
    // ao abrir a planta: as explicações, e os avisos (rotação, vizinho, repetida) como estão
    const detalhes = [...detalhesDaSugestao(p, { mes: mesEpoca, inicio, ativos, horas, livre, area, cabem }),
      ...etiquetas.filter(e => e.tipo !== 'ruim').map(e => ({ icone: e.icone, nivel: e.tipo, titulo: '', texto: e.texto })),
      ...motivos.filter(m => m.icone === 'rotacao').map(m => ({ icone: m.icone, nivel: m.nivel, titulo: 'Rotação', texto: `${m.texto}: plantas da mesma família seguidas cansam a terra e passam doenças.` }))];
    return { p, ok, pontos, motivos, etiquetas, detalhes, naoCabe: naoCabe(livre, p), inicio: null, combina: boas.length, naoCombina: ruins.length > 0 };
  });

  const ordem = (t || opc.todas ? res : res.filter(r => r.ok))   // todas: as que servem primeiro, depois as outras (menuzinho do Plano do ano)
    .sort((a, b) => (b.ok - a.ok) || (a.etiquetas.length - b.etiquetas.length) || (b.pontos - a.pontos) || a.p.nome.localeCompare(b.p.nome, 'pt'));
  return (t ? ordem : variedadesNoFim(ordem)).slice(0, t ? 25 : 999);
}

// Quanto do espaço livre o mínimo que vale a pena plantar ocupa: planta grande num canteiro pequeno vai para o fim
// (ex.: abóbora num canteiro de 2 m²); o que cabe folgado ganha um ponto
function pontosDeEspaco(livre, p) {
  if (livre <= 0) return 0;
  const parte = areaDePe(p) * Math.max(1, minPes(p)) / livre;
  return parte > 0.5 ? -3 : parte > 0.25 ? -1 : parte <= 0.1 ? 1 : 0;
}

// Variedades da mesma cultura (abóbora, moranga, cabotiá…) não ocupam o topo juntas:
// a melhor de cada cultura vem primeiro; as outras variedades descem, mas só dentro da mesma faixa
// (as que servem e não têm aviso continuam acima das com aviso, como "não combina com…")
function variedadesNoFim(lista) {
  const vistas = new Set();
  const faixa = r => (r.ok === false ? 1000 : 0) + (r.etiquetas?.length || 0);
  return lista
    .map((r, i) => { const base = r.p.base || r.p.id, repetida = vistas.has(base); vistas.add(base); return { r, i, repetida }; })
    .sort((a, b) => (faixa(a.r) - faixa(b.r)) || (a.repetida - b.repetida) || (a.i - b.i))
    .map(x => x.r);
}

// ---------------------------------------------------------------------
//  Painel "Plantas desta área" (aba Mapa)
// ---------------------------------------------------------------------

// Grupos das sugestões: os mesmos tipos do Catálogo (em todo o app)
const GRUPOS_SUGESTAO = Object.entries(CATEGORIAS).map(([id, c]) => ({ id, nome: c.nome, icone: c.emoji }));
const grupoDaPlanta = p => (CATEGORIAS[p.cat] ? p.cat : 'folhas');

// Ícones de traço (uma cor só, seguem a cor do texto), no lugar dos emojis das informações
const ICONES = {
  sol: 'M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7',
  nuvem: 'M6.657 18c-2.572 0 -4.657 -2.007 -4.657 -4.483c0 -2.475 2.085 -4.482 4.657 -4.482c.393 -1.762 1.794 -3.2 3.675 -3.773c1.88 -.572 3.956 -.193 5.444 1c1.488 1.19 2.162 3.007 1.77 4.769h.99c1.913 0 3.464 1.56 3.464 3.486c0 1.927 -1.551 3.487 -3.465 3.487h-11.878',
  epoca: 'M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2zM16 3v4M8 3v4M4 11h16',
  espaco: 'M3 12h18M3 8v8M21 8v8M8 10.5v3M12 10.5v3M16 10.5v3',
  combina: 'M5 12l5 5l10 -10',
  nao: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M5.7 5.7l12.6 12.6',
  vizinha: 'M4 12h16M8 8l-4 4l4 4M16 8l4 4l-4 4',
  alerta: 'M12 9v4M12 16h.01M10.24 3.957l-8.422 14.06a2 2 0 0 0 1.7 2.983h16.845a2 2 0 0 0 1.7 -2.983l-8.423 -14.06a2 2 0 0 0 -3.4 0z',
  rotacao: 'M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4',
  repetida: 'M8 8m0 2a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2zM16 8v-2a2 2 0 0 0 -2 -2h-8a2 2 0 0 0 -2 2v8a2 2 0 0 0 2 2h2',
};
const icone = nome => ICONES[nome] ? `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONES[nome]}"/></svg>` : '';
const infoSug = (classe, i) => `<span class="info-sug ${classe}">${icone(i.icone)}${escapar(i.texto)}</span>`;
// Quanto combina com o que já está no canteiro: bolinhas ao lado do nome (●○○ a ●●●); uma vermelha se não combina (ganha)
function bolinhasCombina(r) {
  if (r.naoCombina) return '<span class="bolinhas" title="Não combina com algo deste canteiro"><i class="nao"></i></span>';
  if (!r.ok || !r.combina) return '';
  const n = Math.min(3, r.combina);
  return `<span class="bolinhas" title="Combina com ${r.combina} ${r.combina === 1 ? 'planta' : 'plantas'} deste canteiro">${'<i class="sim"></i>'.repeat(n)}${'<i></i>'.repeat(3 - n)}</span>`;
}

// abrir = true: o clique abre a planta (Combinam, Manter longe, + Pôr); senão, põe direto
// No cartão, só o que ajuda a decidir, numa linha separada por |: "não combina" primeiro, "combina", depois os avisos.
// Sem combina nem aviso, uma linha cinza com a época e o espaço (para o cartão não ficar vazio); o resto fica na dica.
const AVISO = new Set(['mal', 'atencao', 'perto', 'repetida']);
function linhaSugestao(r, abrir = false) {
  const ruim = r.etiquetas.filter(t => t.tipo === 'ruim'), bem = r.motivos.filter(m => m.combina);
  const avisos = [...r.etiquetas.filter(t => t.tipo !== 'ruim').map(t => ({ ...t, nivel: t.tipo })), ...r.motivos.filter(m => !m.combina)].filter(i => AVISO.has(i.nivel));
  const destaque = [...ruim.map(t => infoSug('ruim', t)), ...bem.map(m => infoSug('bem', m)), ...avisos.map(i => infoSug(i.nivel, i))];
  const neutras = r.motivos.filter(m => ['epoca', 'espaco'].includes(m.icone)).map(m => infoSug('info', m));
  const infos = (destaque.length ? destaque : neutras).join('<span class="sep-info">|</span>');
  const dica = [r.naoCabe ? 'Não cabe no espaço livre deste canteiro' : '', ...r.etiquetas, ...r.motivos].map(i => i.texto ?? i).filter(Boolean).join(' · ');
  return `<button class="sug ${r.ok ? '' : 'ruim'} ${r.naoCabe ? 'nao-cabe' : ''} ${abrir && sugAberta === r.p.id ? 'aberta' : ''}" ${abrir ? 'data-abrir-sug' : 'data-add-planta'}="${escapar(r.p.id)}"${r.inicio ? ` data-mes="${r.inicio}"` : ''}${dica ? ` title="${escapar(dica)}"` : ''}>
      <span class="e">${escapar(r.p.emoji)}</span>
      <span class="n"><b>${escapar(r.p.nome)}</b>${bolinhasCombina(r)}${naLista(r.p.id) ? ' <span class="estrela">★</span>' : ''}${r.p.nativa ? ' <span class="selo-nativa mini">nativa</span>' : ''}
        ${infos ? `<span class="infos">${infos}</span>` : ''}</span>
      <span class="mais">${abrir ? (sugAberta === r.p.id ? '▾' : '▸') : '+'}</span>
    </button>`;
}

// Planta aberta na lista: com quem combina, de quem manter longe, e o botão de pôr
const POR_GRUPO = 4;                 // quantas aparecem antes do "ver mais"
const gruposAbertos = new Set();     // grupos com "ver mais" aberto
let sugAberta = null;                // id da planta aberta na lista do canteiro
let zonaDaSug = null;                // canteiro da lista (trocar de canteiro fecha a planta aberta)
function htmlSugAberta(z, r) {
  const aqui = new Set(idsDaZona(z));
  const nomes = ids => ids.map(plantaPorId).filter(Boolean).sort((a, b) => aqui.has(b.id) - aqui.has(a.id) || a.nome.localeCompare(b.nome, 'pt'))
    .map(q => `<span class="chip-rel ${aqui.has(q.id) ? 'aqui' : ''}" title="${aqui.has(q.id) ? 'Já está neste canteiro' : ''}">${escapar(q.emoji)} ${escapar(q.nome)}</span>`).join('') || '<span class="nota">—</span>';
  const rel = relacoes(r.p.id);
  const info = (r.detalhes || []).map(i => `<li class="info-sug ${i.nivel}">${icone(i.icone)}<span>${i.titulo ? `<b>${escapar(i.titulo)}</b>: ` : ''}${escapar(i.texto)}</span></li>`).join('');
  return `<div class="sug-detalhe">
      ${info ? `<div class="rel"><span class="rotulo-rel">Neste canteiro</span><ul class="sug-info">${info}</ul></div>` : ''}
      <div class="rel"><span class="rotulo-rel">Combinam</span>${nomes(rel.amigas)}</div>
      <div class="rel mal"><span class="rotulo-rel">Manter longe</span>${nomes(rel.inimigas)}</div>
      <button class="principal" data-add-planta="${escapar(r.p.id)}">+ Pôr no canteiro</button>
    </div>`;
}


function htmlSugestoes(z) {
  if (!buscaPlanta) {
    // Sem busca: as boas para este canteiro no mês, por tipo
    const lista = sugestoesPara(z, '');
    if (!lista.length) return `<p class="nota">Nada serve aqui em ${MESES[mesSol].toLowerCase()}.</p>`;
    let html = `<div class="tit">Plantas de ${MESES[mesSol].toLowerCase()}</div>`;
    for (const g of GRUPOS_SUGESTAO) {
      const doGrupo = lista.filter(r => grupoDaPlanta(r.p) === g.id);
      if (!doGrupo.length) continue;
      const aberto = gruposAbertos.has(g.id);
      const mostrar = aberto ? doGrupo : doGrupo.slice(0, POR_GRUPO);
      html += `<div class="grupo-sug"><div class="grupo-sug-titulo">${g.icone} ${g.nome} <span class="qtd">${doGrupo.length}</span></div>
        ${mostrar.map(r => linhaSugestao(r, true) + (sugAberta === r.p.id ? htmlSugAberta(z, r) : '')).join('')}
        ${doGrupo.length > POR_GRUPO ? `<button class="ver-mais link" data-ver-mais="${g.id}">${aberto ? 'ver menos' : `ver mais ${doGrupo.length - POR_GRUPO}`}</button>` : ''}
      </div>`;
    }
    return html;
  }
  const lista = sugestoesPara(z, buscaPlanta);
  const livre = !lista.some(r => normalizar(r.p.nome) === normalizar(buscaPlanta))
    ? `<button class="sug livre" data-add-texto="${escapar(buscaPlanta)}"><span class="e">✏️</span><span class="n">Adicionar “${escapar(buscaPlanta)}” <span class="motivos"><span class="info">sem dados do catálogo</span></span></span><span class="mais">+</span></button>`
    : '';
  return `<div class="rotulo">Resultados para “${escapar(buscaPlanta)}”</div>${lista.map(r => linhaSugestao(r)).join('')}${livre}`;
}

const outrosMesesAbertos = new Set();   // canteiros com "Nos outros meses" aberto
// Plantas do canteiro por mês de plantar (pura): um grupo por mês, a partir do mês escolhido (0–11), até o último com planta;
// os meses vazios no meio vêm com itens = []
function porMesDePlantar(plantas, mes0) {
  const pos = m => (m - 1 - mes0 + 12) % 12;
  const ordem = [...plantas].sort((a, b) => pos(a.inicio) - pos(b.inicio));
  if (!ordem.length) return [];
  const grupos = [];
  for (let k = pos(ordem[0].inicio); k <= pos(ordem.at(-1).inicio); k++) {
    const mes = (mes0 + k) % 12 + 1;
    grupos.push({ mes, itens: ordem.filter(x => x.inicio === mes) });
  }
  return grupos;
}
const plantasAbertas = new Set(); // "zona|entrada" das plantas abertas (com todos os controles)

// Faixa curta no topo: sol do mês, quanto está ocupado e o botão ✨ Sugerir
function htmlResumoArea(z, info, st, cl) {
  const linhaSol = cl ? `<span>${cl.icone} <b>${estado.norteDefinido ? '' : '≈ '}${fmt(st.media, 1)} h</b> de sol · ${cl.nome}</span>` : '<span></span>';
  // sem o norte, as horas de sol são um chute: avisa e leva direto à bússola
  const semNorte = cl && !estado.norteDefinido
    ? '<button class="sol-aproximado" data-ir-norte title="As horas de sol dependem de onde fica o norte">≈ Aproximado: falta dizer onde fica o norte — definir ›</button>' : '';
  let ocup = '';
  if (info && info.area) {
    const sit = situacaoEspaco(info.zonaId);
    // mesma conta da bolinha: planta sem quantidade ocupa o mínimo que vale a pena (não deixa o canteiro "vazio")
    const ocupado = sit ? info.area - sit.livre : info.usado;
    const pct = Math.round(ocupado / info.area * 100);
    const texto = ocupado <= 1e-9
      ? `${fmt(info.area, 1)} m² · vazio`
      : info.excesso
        ? `⚠️ plantas demais: ${fmt(info.usado, 1)} m² em ${fmt(info.area, 1)} m²`
        : `${pct}% ocupado · ${fmt(info.area - ocupado, 1)} m² livres`;
    ocup = `<div class="barra"><span style="width:${Math.min(100, pct)}%"></span></div>
      <div class="sit-linha ${sit ? sit.tipo : ''}">${sit ? sit.icone + ' ' : ''}${texto}</div>
      ${info.mesesExcesso.length && !info.excesso ? `<div class="mal-txt">⚠️ Passa do espaço em ${faixaMeses(info.mesesExcesso)}</div>` : ''}
      ${info.semQtd > 1 && info.livre > 0 ? '<button class="pequeno" data-preencher>💡 Usar as quantidades sugeridas em todas</button>' : ''}`;
  }
  return `<div class="resumo-area ${info && info.excesso ? 'mal' : ''}"><div class="linha1">${linhaSol}</div>${semNorte}${ocup}</div>`;
}

function definirQuantidade(entrada, n, zonaId = zonaAtiva) {
  const z = zonaPorId(zonaId);
  if (!z) return;
  n = Math.max(0, Math.floor(Number(n) || 0));
  if ((z.qtd[entrada] || 0) === n) return;
  registrar();
  if (n > 0) z.qtd[entrada] = n; else delete z.qtd[entrada];
  mudou();
}

// Sucessão: mais um plantio da mesma planta, no primeiro mês bom depois da última colheita
function plantarDeNovo(entrada) {
  const z = zonaPorId(zonaAtiva);
  const id = idDaEntrada(entrada);
  const p = id && plantaPorId(id);
  if (!z || !p) return;
  const mesmas = entradasDaZona(z).filter(e => e.id === id);
  const ocupados = new Set(mesmas.flatMap(e => [...e.ativos]));
  const ultima = mesmas.find(e => e.entrada === entrada) || mesmas[mesmas.length - 1];
  const fim = mesMais(ultima.inicio, cicloDe(ultima.p).c1);   // a última pode ter sido semeada direto (ciclo mais longo)
  const bons = mesesDeIrProCanteiro(p);
  let mes = null;
  for (let k = 1; k <= 12 && !mes; k++) {
    const m = mesMais(fim, k);
    if (bons.length && !bons.includes(m)) continue;
    if (!seCruzam(mesesAtivos(p, m), ocupados)) mes = m;
  }
  if (!mes) {
    avisarErro(`Não sobra nenhum mês na época de ${p.nome} sem sobrepor os plantios que já estão aqui. Mude o mês de um deles para abrir espaço.`);
    return;
  }
  let n = 2;
  while (z.plantas.includes(`${id}#${n}`)) n++;
  const nova = `${id}#${n}`;
  registrar();
  // entra logo depois do último plantio desta planta na lista
  const ultimoIdx = Math.max(...z.plantas.map((t, i) => idDaEntrada(t) === id ? i : -1));
  z.plantas.splice(ultimoIdx + 1, 0, nova);
  z.plantio[nova] = mes;
  if (z.qtd[ultima.entrada]) z.qtd[nova] = z.qtd[ultima.entrada];
  mudou();
  avisarOk(`${rotuloEntrada(z, nova)}: plantar em ${MESES[mes - 1].toLowerCase()}, ${ehFlor(p) ? 'flores' : 'colher'} em ${faixaMeses([...mesesAtivos(p, mes)].filter(m => statusNoMes(p, mes, m) === 'colher'))}.`);
}

// ---- Posicionar plantas dentro do canteiro ----
let posicionando = null;
let apagandoPos = false;   // 🧽 no painel: apagar posição (no computador, Alt também apaga)   // { zona, entrada } enquanto a pessoa pinta a posição

function htmlPosicao(z, x) {
  if (!x.id) return '';
  const ativo = posicionando && posicionando.zona === z.id && posicionando.entrada === x.entrada;
  const tem = x.pos && x.pos.length;
  return `<div class="pos-linha">
    ${tem ? `<span>📍 ${fmt(x.posArea, 2)} m² marcados</span>` : ''}
    <button class="pos-btn ${ativo ? 'on' : ''}" data-posicionar="${escapar(x.entrada)}" title="Pinte no mapa o lugar desta planta dentro do canteiro">${ativo ? '✓ Concluir' : tem ? '📍 Mudar lugar' : '📍 Marcar no canteiro'}</button>
    ${ativo ? `<button class="pos-btn ${apagandoPos ? 'on' : ''}" data-apagar-pos title="Apagar partes da posição">🧽 ${apagandoPos ? 'apagando' : 'apagar'}</button>` : ''}
    ${tem && !ativo ? `<button class="pos-btn" data-limpar-pos="${escapar(x.entrada)}" title="Tirar a posição">limpar</button>` : ''}
  </div>`;
}

function alternarPosicionar(entrada) {
  const z = zonaPorId(zonaAtiva);
  if (!z) return;
  if (posicionando && posicionando.entrada === entrada && posicionando.zona === z.id) posicionando = null;
  else {
    posicionando = { zona: z.id, entrada };
    if (tamPincel > 3) tamPincel = 2;
    apagandoPos = false;
    avisar(`📍 Pinte no canteiro onde fica ${rotuloEntrada(z, entrada)}. Para apagar, ${TXT.clique.toLowerCase()} em 🧽${TOQUE ? '' : ' (ou segure Alt)'}. “✓ Concluir” para terminar.`);
  }
  atualizarPaineis();
  desenhar();
}

// Pinta (ou apaga) a posição da planta; só dentro do próprio canteiro.
// Um quadrado não pode ter duas plantas ao mesmo tempo: quem estava lá nos mesmos meses perde o quadrado.
function pintarPosicao(c, r, apagar) {
  const z = zonaPorId(posicionando && posicionando.zona);
  if (!z) return false;
  const ent = entradasDaZona(z);
  const eu = ent.find(e => e.entrada === posicionando.entrada);
  if (!eu) return false;
  z.pos = z.pos || {};
  const minha = new Set(z.pos[eu.entrada] || []);
  let alterou = false;
  const off = Math.floor((tamPincel - 1) / 2);
  for (let dr = 0; dr < tamPincel; dr++) {
    for (let dc = 0; dc < tamPincel; dc++) {
      const cc = c - off + dc, rr = r - off + dr;
      if (!dentro(cc, rr) || estado.celulas[idx(cc, rr)] !== z.id) continue;
      const i = idx(cc, rr);
      if (apagar) { if (minha.delete(i)) alterou = true; continue; }
      if (minha.has(i)) continue;
      minha.add(i);
      alterou = true;
      for (const o of ent) {
        if (o.entrada === eu.entrada || !seCruzam(eu.ativos, o.ativos) || !z.pos[o.entrada]) continue;
        z.pos[o.entrada] = z.pos[o.entrada].filter(x => x !== i);
      }
    }
  }
  z.pos[eu.entrada] = [...minha];
  return alterou;
}

// Cor própria de cada planta (sempre a mesma)
function corDaPlanta(id) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

// Desenha as plantas posicionadas: área colorida + o emoji repetido no espaçamento da planta
function desenharPosicoes(g, s, X, Y) {
  const m = mesSol + 1;
  const L = estado.tamanhoCelulaCm;
  const cols = estado.cols;
  for (const z of estado.zonas) {
    if (!TIPOS_PLANTAVEIS.includes(z.tipo) || !z.pos) continue;
    const selZona = posicionando && posicionando.zona === z.id;
    const ents = entradasDaZona(z);
    const sel = selZona ? ents.find(e => e.entrada === posicionando.entrada) : null;
    for (const e of ents) {
      if (!e.p || !e.pos.length) continue;
      const ativo = statusNaFaixa(e, m);
      const eSel = sel && e.entrada === sel.entrada;
      // fora do mês: só aparece (bem clarinha) enquanto se posiciona outra planta da mesma época
      if (!ativo && !eSel && !(sel && seCruzam(sel.ativos, e.ativos))) continue;
      const h = corDaPlanta(e.id);
      g.fillStyle = `hsla(${h}, 55%, 58%, ${eSel ? 0.75 : ativo ? 0.5 : 0.22})`;
      for (const i of e.pos) {
        const c = i % cols, r = (i - c) / cols;
        g.fillRect(X(c), Y(r), X(c + 1) - X(c), Y(r + 1) - Y(r));
      }
      // emojis no espaçamento da planta
      let sx = Math.max(1, Math.round(e.p.esp[0] / L)), sy = Math.max(1, Math.round(e.p.esp[1] / L));
      if (s * sx < 13) sx = Math.ceil(13 / s);
      if (s * sy < 13) sy = Math.ceil(13 / s);
      const tam = Math.min(18, s * Math.min(sx, sy) * 0.8);
      if (tam < 8) continue;
      g.font = `${tam}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.globalAlpha = ativo || eSel ? 1 : 0.35;
      for (const i of e.pos) {
        const c = i % cols, r = (i - c) / cols;
        if (c % sx || r % sy) continue;
        g.fillText(e.p.emoji, (X(c) + X(c + 1)) / 2, (Y(r) + Y(r + 1)) / 2);
      }
      g.globalAlpha = 1;
      g.textAlign = 'left';
    }
  }
}

function definirPlantio(zonaId, entrada, mes) {
  const z = zonaPorId(zonaId);
  if (!z) return;
  registrar();
  z.plantio[entrada] = Number(mes);
  mudou();
}

// Abre a ficha da planta no Catálogo (a ficha fica só lá)
function verNoCatalogo(id) {
  plantaAtiva = id;
  editandoPlanta = false;
  const antes = modo;
  trocarModo('plantas');
  if (antes !== modo) ajustar();
  selecionarPlanta(plantaAtiva);
}
function renderPlantio(z) {
  // trocou de canteiro (ou de aba): para de posicionar
  if (posicionando && (!z || posicionando.zona !== z.id || modo !== 'mapa' || editandoDesenho)) posicionando = null;
  if (z?.id !== zonaDaSug) { sugAberta = null; gruposAbertos.clear(); zonaDaSug = z?.id; }   // outro canteiro: lista fechada
  const box = $('zPlantio');
  if (!z || !TIPOS_PLANTAVEIS.includes(z.tipo)) { box.innerHTML = ''; $('zResumoArea').innerHTML = ''; return; }
  const an = analiseHorta();
  const info = an.porZona[z.id];
  const st = an.sol[z.id];
  const cl = st ? classeSol(st.media) : null;

  // só as que estão no canteiro no mês escolhido; as dos outros meses ficam separadas (fechadas)
  const noMes = x => !x.id || !plantaPorId(x.id) || !!x.status;
  const daquiA = x => (x.inicio - (mesSol + 1) + 12) % 12;   // próximos meses primeiro
  const outras = (info?.plantas || []).filter(x => !noMes(x)).sort((a, b) => daquiA(a) - daquiA(b));
  const linhaPlanta = x => {
    const p = x.id && plantaPorId(x.id);
    const nivel = x.problemas.some(q => q.nivel === 'mal') ? 'mal' : x.problemas.some(q => q.nivel === 'atencao') ? 'atencao' : '';
    const e = escapar(x.entrada);
    // Cartão aberto: o que ela faz no mês, depois uma tabelinha (pés, mês, colheita) e os botões
    let detalheHtml = '';
    if (p) {
      const colheita = [...x.ativos].filter(m => statusNoMes(p, x.inicio, m) === 'colher');
      const st = x.status ? STATUS[statusVisto(p, x.status)] : null;
      const pes = x.pes
        ? `<input type="number" min="0" step="1" class="qtd" data-qtd="${e}" value="${x.pes}" title="Quantos pés você quer plantar">
           <span>${fmt(x.pes * x.areaPe, 2)} m² · <span class="max ${x.pes > x.maximo ? 'mal' : ''}">${x.pes > x.maximo ? `cabem só ${x.maximo}` : `máx. ${x.maximo}`}</span></span>`
        : `<input type="number" min="0" step="1" class="qtd" data-qtd="${e}" placeholder="${x.sugestao || 0}" title="Quantos pés você quer plantar">
           ${x.sugestao > 0 ? `<button class="usar" data-usar-sug="${e}" data-n="${x.sugestao}" title="${semLimite() ? 'Dividindo igualmente o espaço livre entre as plantas sem quantidade' : `Para ${textoPerfil()} (perfil da horta), sem passar do que cabe`}">💡 usar ~${x.sugestao}</button>` : ''}`;
      const mes = `<select data-plantio="${e}" title="Mês em que ela vai para o canteiro (“·” = fora da época)">${MESES_CURTOS.map((m, i) =>
        `<option value="${i + 1}" ${i + 1 === x.inicio ? 'selected' : ''}>${m}${mesesDeIrProCanteiro(p).includes(i + 1) ? '' : ' ·'}</option>`).join('')}</select>`;
      const fim = p.perene ? 'a partir de ' + MESES_CURTOS[mesMais(x.inicio, cicloDe(p).c0) - 1] : faixaMeses(colheita);
      detalheHtml = `
        <div class="agora-st">${st ? `${simbolo(simboloDoStatus({ p, comeco: x.comeco }, x.status))} ${st.nome} em ${MESES[mesSol].toLowerCase()}` : `Fora do canteiro em ${MESES[mesSol].toLowerCase()}`}</div>
        <div class="grade-planta">
          <span class="rot">Pés</span><span class="val">${pes}</span>
          <span class="rot">Ciclo</span><span class="val" title="Mês de plantio → ${ehFlor(p) ? 'flores' : 'colheita'}">${mes} → ${simbolo(ehFlor(p) ? 'flor' : 'cesta')} ${fim}</span>
          ${(c => c ? `<span class="rot">Começo</span><span class="val">${c}</span>` : '')(linhaComeco(z, (an.entradasPorZona[z.id] || []).find(q => q.entrada === x.entrada)))}
        </div>
        <div class="acoes-planta">
          ${p.perene ? '' : `<button class="de-novo" data-sucessao="${e}" title="Adicionar outro plantio desta planta depois da colheita">🔁 Plantar de novo</button>`}
          ${'' /* 📍 Marcar no canteiro: escondido por enquanto (htmlPosicao) */}
        </div>`;
    }
    const chave = `${z.id}|${x.entrada}`;
    const aberta = plantasAbertas.has(chave) || (posicionando && posicionando.zona === z.id && posicionando.entrada === x.entrada);
    let resumo = '';
    if (p) {
      const colheita = [...x.ativos].filter(m => statusNoMes(p, x.inicio, m) === 'colher');
      const fim = p.perene ? 'a partir de ' + MESES_CURTOS[mesMais(x.inicio, cicloDe(p).c0) - 1] : faixaMeses(colheita);
      resumo = `${x.pes ? `${x.pes} ${x.pes === 1 ? 'pé' : 'pés'}` : '<i>sem quantidade</i>'} · ${MESES_CURTOS[x.inicio - 1]} → ${ehFlor(p) ? '🌸' : '🧺'} ${fim}`;
    } else resumo = 'não está no catálogo';
    const aviso = nivel === 'mal' ? '⛔' : nivel === 'atencao' ? '⚠️' : '';
    const probs = x.problemas.filter(q => aberta || q.nivel === 'mal');
    return `<li class="${nivel} ${p && !x.status ? 'inativa' : ''} ${aberta ? 'aberta' : 'fechada'}">
      <span class="e">${p ? escapar(p.emoji) : '✏️'}</span>
      <div class="n">
        <button class="linha-planta" data-abrir-planta="${e}" title="${aberta ? 'Recolher' : 'Mostrar quantidade, mês e posição'}">
          <b>${escapar(rotuloEntrada(z, x.entrada))}</b> ${aviso}${aberta && p ? '' : `<span class="resumo">${resumo}</span>`}<span class="seta">${aberta ? '▾' : '▸'}</span></button>
        ${aberta ? detalheHtml : ''}
        ${probs.map(q => `<div class="prob ${q.nivel}">${escapar(q.texto)}</div>`).join('')}
      </div>
      ${p ? `<button class="ver" data-ver-planta="${escapar(p.id)}" title="Ver no catálogo">ⓘ</button>` : ''}
      <button class="x" data-remover-planta="${escapar(x.entrada)}" title="Tirar desta área">×</button>
    </li>`;
  };
  const linhas = (info?.plantas || []).filter(noMes).map(linhaPlanta).join('');
  const verOutras = outrosMesesAbertos.has(z.id);
  const htmlOutras = outras.length ? `<button class="ver-outros-meses" data-outros-meses>${verOutras ? '▾' : '▸'} Nos outros meses (${outras.length})</button>
      ${verOutras ? `<div class="outros-meses-lista">${porMesDePlantar(outras, mesSol).map(g => `<div class="titulo-mes">${MESES[g.mes - 1]}</div>${g.itens.length
        ? `<ul class="plantas-area outros-meses">${g.itens.map(linhaPlanta).join('')}</ul>` : '<p class="nota nada-mes">Nada para plantar.</p>'}`).join('')}</div>` : ''}` : '';

  box.innerHTML = `
    <div class="plantio">
      <div class="plantio-topo">
        <h4 class="tit">Plantas desta área</h4>
        <span class="mes-plano">em ${MESES[mesSol].toLowerCase()}</span>
      </div>
      ${linhas ? `<ul class="plantas-area">${linhas}</ul>` : `<p class="nota">${outras.length ? `Nada no canteiro em ${MESES[mesSol].toLowerCase()}.` : 'Nenhuma planta ainda.'}</p>`}
      ${htmlOutras}
      <div class="adicionar">
        ${TIPOS_PLANO.includes(z.tipo) ? '<button class="btn-sugerir" data-sugerir-plano="zona"><i class="ico-sug" aria-hidden="true"></i> Sugerir o que plantar aqui</button>' : ''}
        <input type="search" class="busca-planta" data-busca-planta placeholder="Buscar planta pelo nome…" value="${escapar(buscaPlanta)}" autocomplete="off">
        <div class="sugestoes" data-sugestoes>${htmlSugestoes(z)}</div>
      </div>
    </div>`;
  $('zResumoArea').innerHTML = htmlResumoArea(z, info, st, cl);
}

// ---------- Ações do plano (no cartão do canteiro e no Plano do ano) ----------
const CAMPOS_DA_ENTRADA = ['qtd', 'plantio', 'pos', 'origem', 'comeco', 'compra', 'viaEstufa'];
// Nome livre para mais um plantio da planta no canteiro (alface, alface#2…)
function entradaLivre(z, id) {
  let e = id, n = 2;
  while ((z.plantas || []).includes(e)) e = `${id}#${n++}`;
  return e;
}
function tirarPlanta(zonaId, entrada) {
  const z = zonaPorId(zonaId);
  if (!z || !(z.plantas || []).includes(entrada)) return;
  registrar();
  z.plantas = z.plantas.filter(t => t !== entrada);
  for (const k of CAMPOS_DA_ENTRADA) if (z[k]) delete z[k][entrada];
  if (posicionando && posicionando.entrada === entrada) posicionando = null;
  if (ultimaAdicionada && ultimaAdicionada.id === idDaEntrada(entrada)) ultimaAdicionada = null;
  mudou();
}
// Troca a planta por outra no mesmo lugar da lista e no mesmo mês de plantar (a quantidade e o começo voltam ao padrão)
function trocarPlanta(zonaId, entrada, novoId) {
  const z = zonaPorId(zonaId), p = plantaPorId(novoId);
  if (!z || !p || !(z.plantas || []).includes(entrada)) return;
  registrar();
  const mes = (analiseHorta().entradasPorZona[z.id] || []).find(q => q.entrada === entrada)?.inicio || z.plantio?.[entrada], antes = nomePlanta(entrada);   // o mês que aparece na grade
  for (const k of CAMPOS_DA_ENTRADA) if (z[k]) delete z[k][entrada];
  const nova = entradaLivre({ plantas: z.plantas.filter(t => t !== entrada) }, novoId);
  z.plantas = z.plantas.map(t => t === entrada ? nova : t);
  z.plantio = { ...(z.plantio || {}), [nova]: mes || inicioPadrao(p, mesSol + 1) };
  mudou();
  avisarOk(`${antes} → ${p.nome}. (Ctrl+Z desfaz)`);
}
// Mais uma planta no canteiro, no mês escolhido (Plano do ano: "+ planta")
function plantarNoPlano(zonaId, id, mes) {
  const z = zonaPorId(zonaId), p = plantaPorId(id);
  if (!z || !p) return;
  registrar();
  const entrada = entradaLivre(z, id);
  z.plantas = [...(z.plantas || []), entrada];
  for (const k of CAMPOS_DA_ENTRADA) if (z[k]) delete z[k][entrada];
  z.plantio = { ...(z.plantio || {}), [entrada]: mes };
  mudou();
  avisarOk(`${p.nome} no ${z.nome}, plantar em ${MESES[mes - 1].toLowerCase()}. (Ctrl+Z desfaz)`);
}

function adicionarPlanta(entrada, mes = null) {
  const z = zonaPorId(zonaAtiva);
  if (!z || (z.plantas || []).includes(entrada)) return;
  registrar();
  z.plantas = [...(z.plantas || []), entrada];
  for (const k of ['comeco', 'compra', 'viaEstufa', 'origem', 'pos', 'qtd']) if (z[k]) delete z[k][entrada];   // restos de uma planta antiga com o mesmo nome
  const id = idDaEntrada(entrada);
  // Mês de plantio: o escolhido (ex.: para colher em tal mês), o mês planejado, ou o próximo mês bom para ela
  if (id) z.plantio[entrada] = mes || inicioPadrao(plantaPorId(id), mesSol + 1);
  ultimaAdicionada = id ? { zona: z.id, id } : null;
  plantasAbertas.add(`${z.id}|${entrada}`);
  buscaPlanta = '';
  mudou();
  // Avisa na hora se a escolha tem problema
  const x = analiseHorta().porZona[z.id]?.plantas.find(q => q.entrada === entrada);
  const serios = (x?.problemas || []).filter(q => q.nivel !== 'info');
  if (serios.length) avisarErro(`${nomePlanta(entrada)}: ${serios.map(q => q.texto).join(' · ')}`);
}

function montarPlano() {
  const box = $('zPlantio');
  const aoClicar = ev => {
    const ab = ev.target.closest('[data-abrir-planta]');
    if (ab) {
      const k = `${zonaAtiva}|${ab.dataset.abrirPlanta}`;
      if (plantasAbertas.has(k)) plantasAbertas.delete(k); else plantasAbertas.add(k);
      renderPlantio(zonaPorId(zonaAtiva));
      return;
    }
    if (ev.target.closest('[data-outros-meses]')) {
      if (outrosMesesAbertos.has(zonaAtiva)) outrosMesesAbertos.delete(zonaAtiva); else outrosMesesAbertos.add(zonaAtiva);
      renderPlantio(zonaPorId(zonaAtiva));
      return;
    }
    const add = ev.target.closest('[data-add-planta]');
    if (add) { sugAberta = null; adicionarPlanta(add.dataset.addPlanta, Number(add.dataset.mes) || null); return; }
    const abrirSug = ev.target.closest('[data-abrir-sug]');
    if (abrirSug) { sugAberta = sugAberta === abrirSug.dataset.abrirSug ? null : abrirSug.dataset.abrirSug; renderPlantio(zonaPorId(zonaAtiva)); return; }
    const verMais = ev.target.closest('[data-ver-mais]');
    if (verMais) { const g = verMais.dataset.verMais; if (gruposAbertos.has(g)) gruposAbertos.delete(g); else gruposAbertos.add(g); renderPlantio(zonaPorId(zonaAtiva)); return; }   // planta aberta escondida: some junto
    const addT = ev.target.closest('[data-add-texto]');
    if (addT) { adicionarPlanta(addT.dataset.addTexto.trim()); return; }
    const rem = ev.target.closest('[data-remover-planta]');
    if (rem) { tirarPlanta(zonaAtiva, rem.dataset.removerPlanta); return; }
    const ver = ev.target.closest('[data-ver-planta]');
    if (ver) {
      verNoCatalogo(ver.dataset.verPlanta);
      return;
    }
    const pos = ev.target.closest('[data-posicionar]');
    if (pos) { alternarPosicionar(pos.dataset.posicionar); return; }
    if (ev.target.closest('[data-apagar-pos]')) { apagandoPos = !apagandoPos; atualizarPaineis(); return; }
    const lp = ev.target.closest('[data-limpar-pos]');
    if (lp) { const z = zonaPorId(zonaAtiva); if (z && z.pos) { registrar(); delete z.pos[lp.dataset.limparPos]; mudou(); } return; }
    const suc = ev.target.closest('[data-sucessao]');
    if (suc) { plantarDeNovo(suc.dataset.sucessao); return; }
    const usar = ev.target.closest('[data-usar-sug]');
    if (usar) { definirQuantidade(usar.dataset.usarSug, usar.dataset.n); return; }
    if (ev.target.closest('[data-preencher]')) {
      const z = zonaPorId(zonaAtiva);
      const info = z && analiseHorta().porZona[z.id];
      if (!info) return;
      registrar();
      for (const x of info.plantas) if (x.sugestao > 0) z.qtd[x.entrada] = x.sugestao;
      mudou();
      return;
    }
  };
  box.addEventListener('click', aoClicar);
  $('zResumoArea').addEventListener('click', aoClicar);   // botões da faixa do topo
  box.addEventListener('input', ev => {
    if (!ev.target.matches('[data-busca-planta]')) return;
    buscaPlanta = ev.target.value;
    box.querySelector('[data-sugestoes]').innerHTML = htmlSugestoes(zonaPorId(zonaAtiva));
  });
  box.addEventListener('keydown', ev => {
    if (ev.target.matches('[data-busca-planta]') && ev.key === 'Enter' && buscaPlanta.trim()) {   // sem busca, Enter não abre nada
      const primeiro = box.querySelector('[data-sugestoes] .sug');
      if (primeiro) primeiro.click();
    }
  });
  box.addEventListener('change', ev => {
    if (ev.target.matches('[data-qtd]')) { definirQuantidade(ev.target.dataset.qtd, ev.target.value); return; }
    if (ev.target.matches('[data-plantio]')) { definirPlantio(zonaAtiva, ev.target.dataset.plantio, ev.target.value); return; }
    if (ev.target.matches('[data-mes-plano]')) { mesSol = Number(ev.target.value); atualizarPaineis(); desenhar(); }
  });
}
