'use strict';

// =====================================================================
//  Minha Horta — Fase 2: localização, norte, sombras e horas de sol
// =====================================================================

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho',
  'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const DIA_DO_MES = [15, 46, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349]; // dia 15 de cada mês
const RAD = Math.PI / 180;
const PASSO_HORARIO = 5;          // graus de ângulo horário (5° = 20 minutos)
const ALTURA_MINIMA_SOL = 5;      // graus: sol mais baixo que isso quase não esquenta
const ALTURA_PLANTA = 0.2;        // m: altura (acima do chão) onde medimos o sol
const FATOR_SOMBRA_MANUAL = [1, 0.5, 0.15]; // nada / meia-sombra / sombra pintada à mão
const TIPOS_COM_ALTURA = ['muro', 'composteira', 'outro'];

// (árvores, construções e o norte ficam no desenho da aba Horta)
// Sombra pintada à mão: para o que faz sombra e o app não conhece (cerca viva, toldo, prédio do outro lado da rua…)
const FERRAMENTAS_SOMBRA = [
  { id: 'meiaSombra', icone: '🌥️', nome: 'Meia-sombra', tecla: 'M',
    dica: 'Pinte onde algo que não está no desenho (cerca viva, toldo…) faz sombra parte do dia: ali o sol conta pela metade, de manhã e à tarde.' },
  { id: 'sombraTotal', icone: '☁️', nome: 'Sombra', tecla: 'S',
    dica: 'Pinte onde quase nunca bate sol por causa de algo que não está no desenho.' },
  { id: 'limparSombra', icone: '🧽', nome: 'Apagar sombra', tecla: '',
    dica: 'Apague a sombra pintada à mão.' },
];

let mesSol = new Date().getMonth();
let mostrarSol = false;   // filtro "☀️ Sol e sombra" da aba Horta
let horaSol = null;       // hora do sol na barra "hora a hora" (null = o dia inteiro)
let objetoAtivo = null;
let cacheSol = null;
const cacheAfeta = new Map();     // id do objeto → faz sombra nos canteiros? (limpo a cada mudança)
let cachePontosCanteiros = null;  // centros (em metros) dos quadrados de canteiro, e a caixa deles

// Chamado sempre que algo muda: limpa o cálculo do sol e a análise dos canteiros (plano.js)
function invalidarSol() { cacheSol = null; cacheAnalise = null; cacheAfeta.clear(); cachePontosCanteiros = null; }
const objetoPorId = id => estado.objetos.find(o => o.id === id);
const ladoM = () => estado.tamanhoCelulaCm / 100;
const arred = (v, passo = 0.1) => Number((Math.round(v / passo) * passo).toFixed(2));

// ---------------------------------------------------------------------
//  Posição do sol
// ---------------------------------------------------------------------

function declinacao(diaDoAno) {
  return 23.44 * RAD * Math.sin(2 * Math.PI * (284 + diaDoAno) / 365);
}

// Lista de posições do sol ao longo de um dia típico do mês.
// Cada amostra traz a direção do sol já "girada" para o mapa (ux, uy),
// a inclinação (k = tangente da altura do sol) e quantas horas ela representa.
// O sol numa hora do dia (hora do sol: 12 = meio-dia): direção no mapa (ux, uy), inclinação (k) e altura em graus (pura)
function posicaoDoSol(lat, dia, hora, norteGraus) {
  const phi = lat * RAD, d = declinacao(dia), hDeg = (hora - 12) * 15, h = hDeg * RAD;
  const alt = Math.asin(Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(h));
  // Azimute medido a partir do norte, no sentido horário
  const az = Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(phi) - Math.tan(d) * Math.cos(phi)) + Math.PI;
  const b = az + norteGraus * RAD;   // direção do sol no mapa (0 = topo do mapa)
  return { ux: Math.sin(b), uy: -Math.cos(b), k: Math.tan(alt), alt: alt / RAD, manha: hDeg < 0, hora };
}
function amostrasDoSol(mes) {
  const lista = [];
  for (let hDeg = -180 + PASSO_HORARIO / 2; hDeg < 180; hDeg += PASSO_HORARIO) {
    const a = posicaoDoSol(estado.local.lat, DIA_DO_MES[mes], 12 + hDeg / 15, estado.norteGraus);
    if (a.alt < ALTURA_MINIMA_SOL) continue;
    lista.push({ ...a, horas: PASSO_HORARIO / 15 });
  }
  return lista;
}
// Do nascer ao pôr do sol (horas do sol), para a barra "hora a hora"
function horasComSol(mes) {
  const a = amostrasDoSol(mes);
  if (!a.length) return { de: 12, ate: 12 };
  const meio = PASSO_HORARIO / 30;
  return { de: Math.ceil((a[0].hora - meio) * 4) / 4, ate: Math.floor((a[a.length - 1].hora + meio) * 4) / 4 };
}
// "14:15" (pura)
const textoHora = h => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

// Direção do sol ao meio-dia (azimute a partir do norte)
function azimuteMeioDia(mes) {
  const phi = estado.local.lat * RAD;
  const d = declinacao(DIA_DO_MES[mes]);
  return Math.sin(phi) - Math.tan(d) * Math.cos(phi) < 0 ? 0 : Math.PI;
}

// ---------------------------------------------------------------------
//  Sombras
// ---------------------------------------------------------------------

function raioBateCaixa(px, py, a, b) {
  let tin = -Infinity, tout = Infinity;
  if (Math.abs(a.ux) < 1e-9) {
    if (px < b.x0 || px > b.x1) return false;
  } else {
    let t1 = (b.x0 - px) / a.ux, t2 = (b.x1 - px) / a.ux;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tin = Math.max(tin, t1); tout = Math.min(tout, t2);
  }
  if (Math.abs(a.uy) < 1e-9) {
    if (py < b.y0 || py > b.y1) return false;
  } else {
    let t1 = (b.y0 - py) / a.uy, t2 = (b.y1 - py) / a.uy;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tin = Math.max(tin, t1); tout = Math.min(tout, t2);
  }
  if (tout <= Math.max(tin, 0)) return false;
  return ALTURA_PLANTA + Math.max(tin, 0) * a.k < b.h;
}

// Copa da árvore = cilindro entre "base" e "topo"
function raioBateArvore(px, py, a, t) {
  const dx = t.x - px, dy = t.y - py;
  const t0 = dx * a.ux + dy * a.uy;
  const perp2 = dx * dx + dy * dy - t0 * t0;
  if (perp2 >= t.r * t.r) return false;
  const meio = Math.sqrt(t.r * t.r - perp2);
  const t2 = t0 + meio;
  if (t2 <= 0) return false;
  const t1 = Math.max(0, t0 - meio);
  return ALTURA_PLANTA + t1 * a.k < t.topo && ALTURA_PLANTA + t2 * a.k > t.base;
}

// Muro de tela, grade ou alambrado deixa o sol passar
const fazSombra = z => TIPOS_COM_ALTURA.includes(z.tipo) && !(z.tipo === 'muro' && z.material === 'tela');
// Árvore = cilindro da copa; construção = caixa (em metros)
const formaArvore = (o, semFolhas) => ({ x: o.x, y: o.y, r: o.diametro / 2, topo: o.altura, base: o.altura * 0.3,
  bloqueio: o.folhas === 'caduca' && semFolhas ? 0.3 : 0.85 });
const formaPredio = o => ({ x0: o.x, y0: o.y, x1: o.x + o.largura, y1: o.y + o.profundidade, h: o.altura });

function pontosDosCanteiros() {
  if (cachePontosCanteiros) return cachePontosCanteiros;
  const { cols, celulas } = estado;
  const L = ladoM();
  const plantaveis = new Set(estado.zonas.filter(z => TIPOS_PLANTAVEIS.includes(z.tipo)).map(z => z.id));
  const pts = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  celulas.forEach((v, i) => {
    if (!plantaveis.has(v)) return;
    const x = (i % cols + 0.5) * L, y = (Math.floor(i / cols) + 0.5) * L;
    pts.push([x, y]);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  });
  return (cachePontosCanteiros = { pts, x0, y0, x1, y1 });
}
// A árvore ou construção faz sombra em algum canteiro, em alguma época do ano?
// true / false; null sem canteiros (não dá para saber); 'semNorte' enquanto o norte não foi definido.
// Testa março, junho, setembro e dezembro (equinócios e solstícios: os extremos do caminho do sol).
function objetoSombreiaHorta(o) {
  if (!estado.norteDefinido) return 'semNorte';
  if (cacheAfeta.has(o.id)) return cacheAfeta.get(o.id);
  const { pts, x0, y0, x1, y1 } = pontosDosCanteiros();
  let res = null;
  if (pts.length) {
    // Longe demais: a sombra mais comprida (sol a 5° de altura) não chega nem perto dos canteiros
    const ox0 = o.tipo === 'arvore' ? o.x - o.diametro / 2 : o.x, ox1 = o.tipo === 'arvore' ? o.x + o.diametro / 2 : o.x + o.largura;
    const oy0 = o.tipo === 'arvore' ? o.y - o.diametro / 2 : o.y, oy1 = o.tipo === 'arvore' ? o.y + o.diametro / 2 : o.y + o.profundidade;
    const dist = Math.hypot(Math.max(0, x0 - ox1, ox0 - x1), Math.max(0, y0 - oy1, oy0 - y1));
    if (dist > o.altura / Math.tan(ALTURA_MINIMA_SOL * RAD)) res = false;
    else {
      const arv = o.tipo === 'arvore' ? formaArvore(o, false) : null, caixa = arv ? null : formaPredio(o);
      res = [2, 5, 8, 11].some(mes => amostrasDoSol(mes).some(a =>
        pts.some(([px, py]) => (arv ? raioBateArvore(px, py, a, arv) : raioBateCaixa(px, py, a, caixa)))));
    }
  }
  cacheAfeta.set(o.id, res);
  return res;
}
const TXT_AFETA = {
  true: '☁️ Faz sombra em canteiros em parte do ano.',
  false: '✓ Não afeta a horta: a sombra não chega aos canteiros em nenhuma época.',
  null: 'Desenhe os canteiros para ver se a sombra chega neles.',
  semNorte: 'Defina onde fica o norte para saber se a sombra chega aos canteiros.',
};

// O que faz sombra no mês: altura de cada quadrado (muros etc.), árvores e construções
function obstaculos(mes) {
  const { cols, rows, celulas } = estado;
  const n = cols * rows;

  // Altura de cada quadrado (muros etc. desenhados no mapa)
  const alturaZona = {};
  for (const z of estado.zonas) alturaZona[z.id] = fazSombra(z) ? (z.altura || 0) : 0;
  const alt = new Float32Array(n);
  let maxParede = 0;
  for (let i = 0; i < n; i++) {
    alt[i] = alturaZona[celulas[i]] || 0;
    if (alt[i] > maxParede) maxParede = alt[i];
  }

  // Árvores de folhas caducas deixam passar mais sol no inverno
  const mesesSemFolhas = estado.local.lat < 0 ? [5, 6, 7] : [11, 0, 1];
  const semFolhas = mesesSemFolhas.includes(mes);
  const arvores = estado.objetos.filter(o => o.tipo === 'arvore').map(o => formaArvore(o, semFolhas));
  const predios = estado.objetos.filter(o => o.tipo === 'construcao').map(formaPredio);
  return { alt, maxParede, arvores, predios };
}
// Quanto do sol (0 a 1) chega no ponto (em metros) com o sol na posição a
function luzNoPonto(px, py, a, ob) {
  const { cols, rows } = estado, L = ladoM();
  let luz = 1;
  for (const b of ob.predios) if (raioBateCaixa(px, py, a, b)) return 0;
  for (const tr of ob.arvores) if (raioBateArvore(px, py, a, tr)) luz *= 1 - tr.bloqueio;
  if (luz > 0.01 && ob.maxParede > ALTURA_PLANTA) {
    const tMax = Math.min(60, (ob.maxParede - ALTURA_PLANTA) / a.k);
    for (let s = L / 2; s <= tMax; s += L / 2) {
      const cc = Math.floor((px + a.ux * s) / L), rr = Math.floor((py + a.uy * s) / L);
      if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) break;
      const hh = ob.alt[rr * cols + cc];
      if (hh > 0 && hh > ALTURA_PLANTA + s * a.k) return 0;
    }
  }
  return luz;
}

// Calcula as horas de sol direto em cada quadrado num dia típico do mês
function calcularSol(mes) {
  const { cols, rows } = estado;
  const L = ladoM();
  const n = cols * rows;
  const horas = new Float32Array(n), manha = new Float32Array(n), tarde = new Float32Array(n);
  const amostras = amostrasDoSol(mes);
  const ob = obstaculos(mes), alt = ob.alt;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (alt[i] > 0) { horas[i] = manha[i] = tarde[i] = NaN; continue; }
      const px = (c + 0.5) * L, py = (r + 0.5) * L;
      let m = 0, t = 0;
      for (const a of amostras) {
        const luz = luzNoPonto(px, py, a, ob);
        if (a.manha) m += luz * a.horas; else t += luz * a.horas;
      }
      const f = FATOR_SOMBRA_MANUAL[estado.sombra[i] || 0];
      manha[i] = m * f; tarde[i] = t * f; horas[i] = (m + t) * f;
    }
  }
  return { mes, horas, manha, tarde, dia: amostras.length * PASSO_HORARIO / 15 };
}

function obterSol() {
  if (!cacheSol || cacheSol.mes !== mesSol) cacheSol = calcularSol(mesSol);
  return cacheSol;
}
// Sol e sombra perto de uma hora (barra "hora a hora"): luz de 0 a 1 em cada quadrado; null com o sol abaixo do horizonte.
// Para a borda da sombra ficar suave (como no dia inteiro): média de 1 h antes a 1 h depois (mais peso na hora escolhida)
// e cada quadrado mistura um pouco com os vizinhos.
const JANELA_HORA = [[-1, 1], [-0.5, 2], [0, 3], [0.5, 2], [1, 1]];
function suavizar(v, cols, rows) {   // média com os 8 vizinhos (pura); muros e construções (NaN) ficam de fora
  const out = new Float32Array(v.length);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    if (Number.isNaN(v[i])) { out[i] = NaN; continue; }
    let s = v[i] * 2, n = 2;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if ((dr || dc) && rr >= 0 && cc >= 0 && rr < rows && cc < cols && !Number.isNaN(v[rr * cols + cc])) { s += v[rr * cols + cc]; n++; }
    }
    out[i] = s / n;
  }
  return out;
}
function luzNaHora(mes, hora) {
  const chave = mes + ':' + hora;
  if (cacheSol?.hora?.chave === chave) return cacheSol.hora.res;
  const a = posicaoDoSol(estado.local.lat, DIA_DO_MES[mes], hora, estado.norteGraus);
  let res = null;
  if (a.alt > 0.5) {
    const { cols, rows } = estado, L = ladoM(), ob = obstaculos(mes);
    const amostras = JANELA_HORA.map(([d, peso]) => ({ a: posicaoDoSol(estado.local.lat, DIA_DO_MES[mes], hora + d, estado.norteGraus), peso }))
      .filter(x => x.a.alt > 0.5);
    const total = amostras.reduce((s, x) => s + x.peso, 0);
    const bruta = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (ob.alt[i] > 0) { bruta[i] = NaN; continue; }
      const px = (c + 0.5) * L, py = (r + 0.5) * L;
      let s = 0;
      for (const x of amostras) s += luzNoPonto(px, py, x.a, ob) * x.peso;
      bruta[i] = s / total * FATOR_SOMBRA_MANUAL[estado.sombra[i] || 0];
    }
    res = { luz: suavizar(bruta, cols, rows), a };
  }
  obterSol().hora = { chave, res };   // guardado junto com o mês (o invalidarSol apaga os dois)
  return res;
}

function classeSol(h) {
  if (Number.isNaN(h)) return null;
  if (h >= 6) return { id: 'pleno', nome: 'Sol pleno', icone: '☀️' };
  if (h >= 3) return { id: 'meia', nome: 'Meia-sombra', icone: '⛅' };
  return { id: 'sombra', nome: 'Sombra', icone: '☁️' };
}

const ESCALA_SOL = [
  [0, [40, 58, 115]], [3, [118, 148, 205]], [4.5, [205, 218, 190]],
  [6, [255, 226, 110]], [9, [255, 184, 64]], [13, [240, 128, 40]],
];
function corHoras(h) {
  if (h <= ESCALA_SOL[0][0]) return `rgb(${ESCALA_SOL[0][1]})`;
  for (let i = 1; i < ESCALA_SOL.length; i++) {
    const [h1, c1] = ESCALA_SOL[i];
    if (h <= h1) {
      const [h0, c0] = ESCALA_SOL[i - 1];
      const f = (h - h0) / (h1 - h0);
      return `rgb(${c0.map((v, k) => Math.round(v + (c1[k] - v) * f))})`;
    }
  }
  return `rgb(${ESCALA_SOL[ESCALA_SOL.length - 1][1]})`;
}

function solPorZona() {
  const s = obterSol();
  const acc = {};
  estado.celulas.forEach((id, i) => {
    if (!id || Number.isNaN(s.horas[i])) return;
    const a = acc[id] || (acc[id] = { n: 0, soma: 0, manha: 0, tarde: 0, min: Infinity, max: -Infinity });
    const h = s.horas[i];
    a.n++; a.soma += h; a.manha += s.manha[i]; a.tarde += s.tarde[i];
    if (h < a.min) a.min = h;
    if (h > a.max) a.max = h;
  });
  for (const a of Object.values(acc)) {
    a.media = a.soma / a.n; a.manha /= a.n; a.tarde /= a.n;
  }
  return acc;
}

// ---------------------------------------------------------------------
//  Desenho no mapa
// ---------------------------------------------------------------------

function desenharCamadaSol(g, X, Y, c0, c1, r0, r1) {
  const cols = estado.cols;
  if (mostrarSol && horaSol !== null) {
    // perto de uma hora: as mesmas cores do dia inteiro (laranja = sol, azul-claro = sombra, degradê nas bordas e embaixo das copas)
    const h = luzNaHora(mesSol, horaSol);
    g.globalAlpha = 0.62;
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        const l = h ? h.luz[r * cols + c] : 0;
        if (Number.isNaN(l)) continue;
        g.fillStyle = corHoras(3 + l * 9);   // sombra no azul-claro da escala do dia, sol no laranja
        g.fillRect(X(c), Y(r), X(c + 1) - X(c), Y(r + 1) - Y(r));
      }
    }
    g.globalAlpha = 1;
  } else if (mostrarSol) {
    const sol = obterSol();
    g.globalAlpha = 0.62;
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        const h = sol.horas[r * cols + c];
        if (Number.isNaN(h)) continue;
        g.fillStyle = corHoras(h);
        g.fillRect(X(c), Y(r), X(c + 1) - X(c), Y(r + 1) - Y(r));
      }
    }
    g.globalAlpha = 1;
  }
  // Sombra pintada à mão: um véu escuro (mais forte na sombra) e listras diagonais, para dar para ver com e sem o sol no mapa
  const p = new Path2D();
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      const v = estado.sombra[r * cols + c];
      if (!v) continue;
      g.fillStyle = v === 2 ? 'rgba(25,35,80,.32)' : 'rgba(25,35,80,.16)';
      g.fillRect(X(c), Y(r), X(c + 1) - X(c), Y(r + 1) - Y(r));
      p.moveTo(X(c), Y(r + 1)); p.lineTo(X(c + 1), Y(r));
      if (v === 2) { p.moveTo(X(c), Y(r)); p.lineTo(X(c + 1), Y(r + 1)); }
    }
  }
  g.strokeStyle = 'rgba(25,35,80,.55)';
  g.lineWidth = 1.2;
  g.stroke(p);
}

function rotuloObjeto(g, txt, x, y) {
  g.font = '600 12px system-ui, sans-serif';
  const w = g.measureText(txt).width + 10;
  g.fillStyle = 'rgba(255,255,255,.88)';
  g.fillRect(x - w / 2, y, w, 18);
  g.fillStyle = corDe('texto');
  g.textAlign = 'center';
  g.textBaseline = 'top';
  g.fillText(txt, x, y + 3);
  g.textAlign = 'left';
}

// Largura da copa ao arrastar a partir do centro (pura): o dobro da distância; null quando foi só um clique
function copaDoArraste(ini, fim) {
  const r = Math.hypot(fim.x - ini.x, fim.y - ini.y);
  return r < 0.3 ? null : Math.max(1, arred(2 * r, 0.2));
}
function caixaMetros(a, b) {
  const x0 = arred(Math.min(a.x, b.x), 0.2), y0 = arred(Math.min(a.y, b.y), 0.2);
  const x1 = arred(Math.max(a.x, b.x), 0.2), y1 = arred(Math.max(a.y, b.y), 0.2);
  return { x: x0, y: y0, largura: arred(x1 - x0, 0.2), profundidade: arred(y1 - y0, 0.2) };
}

// Pinta por cima de uma árvore ou construção (ex.: vermelho quando a borracha vai apagar)
function marcarObjeto(g, v, o, cor) {
  const L = ladoM(), sd = d => d / L * v.zoom;
  g.fillStyle = cor;
  g.beginPath();
  if (o.tipo === 'arvore') g.arc(v.ox + sd(o.x), v.oy + sd(o.y), Math.max(5, sd(o.diametro / 2)), 0, 2 * Math.PI);
  else g.rect(v.ox + sd(o.x), v.oy + sd(o.y), sd(o.largura), sd(o.profundidade));
  g.fill();
}

// O objeto fica todo dentro do terreno?
function objetoDentroDoTerreno(o) {
  const L = ladoM(), W = estado.cols * L, H = estado.rows * L;
  const [x0, y0, x1, y1] = o.tipo === 'arvore'
    ? [o.x - o.diametro / 2, o.y - o.diametro / 2, o.x + o.diametro / 2, o.y + o.diametro / 2]
    : [o.x, o.y, o.x + o.largura, o.y + o.profundidade];
  return x0 >= 0 && y0 >= 0 && x1 <= W && y1 <= H;
}

// soDentro: fora do desenho, o nome só aparece nos objetos que estão todos dentro do terreno
// A árvore ou construção cobre (ao menos em parte) o terreno?
function objetoTocaTerreno(o) {
  const L = ladoM(), W = estado.cols * L, H = estado.rows * L;
  const [x0, y0, x1, y1] = o.tipo === 'arvore' ? [o.x - o.diametro / 2, o.y - o.diametro / 2, o.x + o.diametro / 2, o.y + o.diametro / 2]
    : [o.x, o.y, o.x + o.largura, o.y + o.profundidade];
  return x1 > 0 && y1 > 0 && x0 < W && y0 < H;
}
function desenharObjetosSol(g, v, soDentro = false) {
  const L = ladoM();
  const sx = x => v.ox + x / L * v.zoom, sy = y => v.oy + y / L * v.zoom, sd = d => d / L * v.zoom;

  for (const o of estado.objetos) {
    if (o.oculto) continue;   // escondido pelo 👁 da lista
    // fora do desenho (aba Horta): transparentes para não tapar os canteiros; os de fora do terreno quase sumidos
    g.globalAlpha = soDentro ? (o.id === objetoAtivo ? 0.5 : objetoTocaTerreno(o) ? 0.15 : 0.07) : 1;   // fortes só no desenho
    const ativo = o.id === objetoAtivo, comNome = !soDentro || objetoDentroDoTerreno(o);
    g.setLineDash(ativo ? [6, 4] : []);
    g.lineWidth = ativo ? 3 : 1.5;
    if (o.tipo === 'arvore') {
      const cx = sx(o.x), cy = sy(o.y), r = Math.max(5, sd(o.diametro / 2));
      g.beginPath();
      g.arc(cx, cy, r, 0, 2 * Math.PI);
      g.fillStyle = o.folhas === 'caduca' ? 'rgba(185,201,147,.5)' : 'rgba(94,123,58,.38)';   // oliva / verde do Caderno
      g.fill();
      g.strokeStyle = ativo ? corDe('terracota') : corDe('verde-escuro');
      g.stroke();
      g.setLineDash([]);
      g.beginPath();
      g.arc(cx, cy, Math.max(2.5, sd(0.15)), 0, 2 * Math.PI);
      g.fillStyle = corDe('terra-escuro');
      g.fill();
      if (comNome) rotuloObjeto(g, `🌳 ${o.nome} · ${fmt(o.altura, 1)} m`, cx, cy + r + 3);
    } else {
      const x = sx(o.x), y = sy(o.y), w = sd(o.largura), h = sd(o.profundidade);
      g.fillStyle = 'rgba(169,130,90,.45)';   // terra do Caderno
      g.fillRect(x, y, w, h);
      g.strokeStyle = ativo ? corDe('terracota') : corDe('terra-escuro');
      g.strokeRect(x, y, w, h);
      g.setLineDash([]);
      if (comNome) rotuloObjeto(g, `🏠 ${o.nome} · ${fmt(o.altura, 1)} m`, x + w / 2, y + h + 3);
    }
  }
  g.setLineDash([]);

  const copa = ponteiro && ponteiro.modo === 'novaArvore' && copaDoArraste(ponteiro.m, ponteiro.fim);
  if (copa) {   // árvore nova sendo aberta: a copa acompanha o mouse
    const x = sx(ponteiro.m.x), y = sy(ponteiro.m.y), r = sd(copa / 2);
    g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI);
    g.fillStyle = 'rgba(56,142,60,.3)'; g.fill();
    g.setLineDash([5, 4]); g.strokeStyle = corDe('terracota'); g.lineWidth = 2; g.stroke(); g.setLineDash([]);
    rotuloObjeto(g, `copa de ${fmt(copa)} m`, x, y - r - 22);
  }
  if (ponteiro && ponteiro.modo === 'novaConstrucao') {
    const k = caixaMetros(ponteiro.ini, ponteiro.fim);
    const x = sx(k.x), y = sy(k.y), w = sd(k.largura), h = sd(k.profundidade);
    g.fillStyle = 'rgba(121,85,72,.3)';
    g.fillRect(x, y, w, h);
    g.setLineDash([5, 4]);
    g.strokeStyle = corDe('terracota');
    g.lineWidth = 2;
    g.strokeRect(x, y, w, h);
    g.setLineDash([]);
    rotuloObjeto(g, `${fmt(k.largura)} m × ${fmt(k.profundidade)} m`, x + w / 2, y - 22);
  }
}

// Rosa dos ventos (usada no mapa e no painel)
function desenharRosa(g, cx, cy, r, comSol, norteGraus = estado.norteGraus) {
  const th = norteGraus * RAD;
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, 2 * Math.PI);
  g.fillStyle = '#fff';
  g.shadowColor = 'rgba(0,0,0,.18)';
  g.shadowBlur = 8;
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = corDe('borda-forte');
  g.lineWidth = 1;
  g.stroke();

  // Marcas a cada 45°
  for (let a = 0; a < 360; a += 45) {
    const ang = th + a * RAD;
    const r1 = r - 3, r2 = a % 90 === 0 ? r - 7 : r - 5;
    g.beginPath();
    g.moveTo(cx + Math.sin(ang) * r1, cy - Math.cos(ang) * r1);
    g.lineTo(cx + Math.sin(ang) * r2, cy - Math.cos(ang) * r2);
    g.strokeStyle = corDe('apagado');
    g.stroke();
  }

  // Agulha
  const tip = r * 0.62, base = Math.max(4, r * 0.12);
  const ux = Math.sin(th), uy = -Math.cos(th), px = -uy, py = ux;
  g.beginPath();
  g.moveTo(cx + ux * tip, cy + uy * tip);
  g.lineTo(cx + px * base, cy + py * base);
  g.lineTo(cx - px * base, cy - py * base);
  g.closePath();
  g.fillStyle = corDe('tijolo');
  g.fill();
  g.beginPath();
  g.moveTo(cx - ux * tip, cy - uy * tip);
  g.lineTo(cx + px * base, cy + py * base);
  g.lineTo(cx - px * base, cy - py * base);
  g.closePath();
  g.fillStyle = corDe('apagado');
  g.fill();

  // Letras
  const fs = Math.max(10, Math.round(r * 0.27));
  g.font = `700 ${fs}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [l, a] of [['N', 0], ['L', 90], ['S', 180], ['O', 270]]) {
    const ang = th + a * RAD, rr = r - 7 - fs * 0.75;
    g.fillStyle = l === 'N' ? corDe('tijolo') : corDe('suave');
    g.fillText(l, cx + Math.sin(ang) * rr, cy - Math.cos(ang) * rr);
  }

  // Sol do meio-dia
  if (comSol) {
    const sa = azimuteMeioDia(mesSol) + th;
    const rs = r + 13;
    g.font = `${fs + 3}px system-ui, sans-serif`;
    g.fillText('☀️', cx + Math.sin(sa) * rs, cy - Math.cos(sa) * rs);
  }
  g.restore();
}

let bussolaMapa = null;   // onde a bússola do mapa está (para clicar e arrastar a agulha)
// No passo do norte do desenho guiado, a bússola fica grande, no centro do mapa (o resto do mapa fica apagado)
// (depois de soltar a agulha, o norte fica salvo e a bússola volta para o canto)
let norteConfirmadoNoGuia = false;
let definindoNorte = false;   // "Definir o norte" fora do guia: a mesma bússola grande, até soltar a agulha
const bussolaNoCentro = () => modo === 'mapa' && editandoDesenho && ((guiaAtiva() && etapaGuia().id === 'norte' && !norteConfirmadoNoGuia) || definindoNorte);
// O norte só se muda no desenho: "Definir o norte" abre o desenho com a bússola grande no centro
function definirNorte() {
  if (modo !== 'mapa') trocarModo('mapa');
  if (vistaCal !== 'mes') { vistaCal = 'mes'; renderCalendario(); }
  if (!editandoDesenho) alternarDesenho(true);
  definindoNorte = true;
  atualizarFerramentas(); atualizarPaineis(); desenhar();
}
function desenharBussolaMapa(g, W, H) {
  const centro = bussolaNoCentro();
  // sem o norte, só a bússola grande do centro (no guia ou em "Definir o norte"); a do canto não aparece
  if (!estado.norteDefinido && !centro) { bussolaMapa = null; return; }
  const r =centro ? Math.max(60, Math.min(110, Math.min(W, H) * 0.2)) : 42;
  const cx = centro ? W / 2 : W - 72, cy = centro ? H / 2 : modo === 'mapa' ? 120 : 72;   // no canto: na aba Horta, abaixo da barra dos meses
  bussolaMapa = { cx, cy, r };
  if (centro) { g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(0, 0, W, H); }   // foco na bússola
  if (estado.norteDefinido) desenharRosa(g, cx, cy, r, true);
  else {
    // sem o norte: uma bússola em branco com "?" (não aponta para lugar nenhum)
    g.save();
    g.beginPath(); g.arc(cx, cy, r, 0, 2 * Math.PI);
    g.fillStyle = 'rgba(255,255,255,.95)'; g.fill();
    g.setLineDash([4, 4]); g.strokeStyle = corDe('apagado'); g.lineWidth = 1.5; g.stroke();
    g.fillStyle = corDe('apagado'); g.font = `700 ${Math.round(r * 0.6)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('?', cx, cy + 1);
    g.restore();
  }
  g.font = centro ? '600 15px system-ui, sans-serif' : '11px system-ui, sans-serif';
  g.fillStyle = centro ? corDe('texto') : corDe('suave');
  g.textAlign = 'center';
  g.textBaseline = 'top';
  if (centro) {
    const comFundo = (txt, y, fonte, cor) => {
      g.font = fonte;
      const w = g.measureText(txt).width + 16;
      g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(cx - w / 2, y - 4, w, 24);
      g.fillStyle = cor; g.fillText(txt, cx, y);
    };
    comFundo('Onde fica o norte?', cy - r - 32, '600 15px system-ui, sans-serif', corDe('texto'));
    comFundo(estado.norteDefinido ? 'Arraste para ajustar. Pronto? Siga na lista à esquerda.' : 'Arraste até o lado onde fica o norte', cy + r + 10, '13px system-ui, sans-serif', corDe('suave'));
  } else {
    g.fillText(estado.norteDefinido ? '☀️ = sol ao meio-dia' : 'Arraste até o norte', cx, cy + 50);
    if (estado.norteDefinido && editandoDesenho) g.fillText('arraste para girar', cx, cy + 64);   // fora do desenho, só mostra
  }
  g.textAlign = 'left';
}

// A bússola do mapa: clicar ou arrastar dentro dela aponta o norte para onde está o ponteiro (de 5 em 5 graus)
const naBussolaMapa = p => !!bussolaMapa && Math.hypot(p.x - bussolaMapa.cx, p.y - bussolaMapa.cy) <= bussolaMapa.r + 6;
const anguloNaBussolaMapa = p => {
  const a = Math.atan2(p.x - bussolaMapa.cx, -(p.y - bussolaMapa.cy)) / RAD;
  return (Math.round(((a + 360) % 360) / 5) * 5) % 360;
};
// Soltou a agulha: salva, diz para onde ficou o norte e, no desenho guiado, a bússola grande fecha (volta para o canto)
function soltarNorte(pt) {
  if (pt.antes !== JSON.stringify(estado)) { registrar(pt.antes); mudou(); }
  if (!estado.norteDefinido) return;
  const noGuia = bussolaNoCentro() && !definindoNorte;
  if (definindoNorte) { definindoNorte = false; atualizarFerramentas(); desenhar(); }
  if (noGuia) { norteConfirmadoNoGuia = true; renderGuia(); desenhar(); }
  avisarOk(`✓ Norte salvo: ${textoDoNorte(estado.norteGraus)}.` +
    (noGuia ? ` Para ajustar, arraste a bússola do canto. Tudo certo? ${TXT.clique} em “Pronto: ir para a minha horta”.` : ''));
}
function girarNorteNoMapa(p) {
  const g = anguloNaBussolaMapa(p);
  if (estado.norteDefinido && estado.norteGraus === g) return;
  estado.norteGraus = g; estado.norteDefinido = true;
  invalidarSol(); atualizarPaineisSol(); renderGuia(); desenhar();
}

// ---------------------------------------------------------------------
//  Mouse no modo Sol
// ---------------------------------------------------------------------

function metrosDe(p) {
  const L = ladoM();
  return { x: (p.x - vista.ox) / vista.zoom * L, y: (p.y - vista.oy) / vista.zoom * L };
}

// soTronco: a árvore só conta perto do tronco (a borracha usa assim, para apagar quadrados embaixo da copa)
function objetoEm(m, soTronco = false) {
  for (let i = estado.objetos.length - 1; i >= 0; i--) {
    const o = estado.objetos[i];
    if (o.oculto) continue;   // escondido pelo 👁 da lista
    if (o.tipo === 'arvore') {
      const toque = 5 / vista.zoom * ladoM();
      const r = soTronco ? Math.max(Math.min(o.diametro / 2, 0.3), 2 * toque) : Math.max(o.diametro / 2, toque);
      if (Math.hypot(m.x - o.x, m.y - o.y) <= r) return o;
    } else if (m.x >= o.x && m.x <= o.x + o.largura && m.y >= o.y && m.y <= o.y + o.profundidade) {
      return o;
    }
  }
  return null;
}

function pintarSombra(c, r, v) {
  let alterou = false;
  const off = Math.floor((tamPincel - 1) / 2);
  for (let dr = 0; dr < tamPincel; dr++) {
    for (let dc = 0; dc < tamPincel; dc++) {
      const cc = c - off + dc, rr = r - off + dr;
      if (dentro(cc, rr) && estado.sombra[idx(cc, rr)] !== v) {
        estado.sombra[idx(cc, rr)] = v;
        alterou = true;
      }
    }
  }
  return alterou;
}

// Desenho (Selecionar): clicou numa árvore ou construção? seleciona e começa a arrastar
function pegarObjeto(p) {
  const m = metrosDe(p);
  const o = objetoEm(m);
  if (!o) return false;
  selecionarObjeto(o.id);
  ponteiro = { sol: true, modo: 'arrastarObj', o, ini: m, ox: o.x, oy: o.y, antes: JSON.stringify(estado), moveu: false };
  return true;
}
// Uma árvore/construção selecionada (e nenhuma área), com a ferramenta Selecionar
function selecionarObjeto(id) {
  objetoAtivo = id;
  zonaAtiva = null;
  limparSelecaoExtra();
  if (!guiaAtiva()) escolherFerramenta('selecionar');   // no desenho guiado, a ferramenta do passo continua (dá para pôr outra)
  atualizarPaineis();
  desenhar();
}

// Objeto novo que ficou cortado na borda do mapa: refaz o zoom para mostrar tudo (terreno + árvores e construções)
function mostrarObjetoInteiro(o) {
  const L = ladoM(), sx = x => vista.ox + x / L * vista.zoom, sy = y => vista.oy + y / L * vista.zoom;
  const [x0, y0, x1, y1] = o.tipo === 'arvore' ? [o.x - o.diametro / 2, o.y - o.diametro / 2, o.x + o.diametro / 2, o.y + o.diametro / 2]
    : [o.x, o.y, o.x + o.largura, o.y + o.profundidade];
  const r = canvas.getBoundingClientRect();
  if (sx(x0) < 0 || sy(y0) < 0 || sx(x1) > r.width || sy(y1) > r.height) { ajustar(); desenhar(); }
}

// Árvore nova onde o dedo/mouse soltou (pode ser fora do terreno)
function porArvore(m, diametro) {
  const antes = JSON.stringify(estado);
  const n = estado.objetos.filter(o => o.tipo === 'arvore').length + 1;
  const o = { id: estado.proximoObjId++, tipo: 'arvore', nome: `Árvore ${n}`, x: arred(m.x), y: arred(m.y), diametro: diametro || 4, altura: 6, folhas: 'perene', grupo: grupoAutoDe('arvore') };
  estado.objetos.push(o);
  registrar(antes);
  selecionarObjeto(o.id);
  mudou();
  mostrarObjetoInteiro(o);
  abrirAlturaRapida({ objeto: o.id });   // como no muro e na construção: escreve a altura logo ao soltar
  if (!diametro) avisarOk('Árvore adicionada. Dica: clicando e arrastando, a copa já sai do tamanho certo.');
}

function solPointerDown(ev, p) {
  const m = metrosDe(p);
  switch (ferramenta) {
    case 'selecionar':   // clicar numa árvore ou construção mostra os ajustes dela; no vazio, tira a seleção
      if (!pegarObjeto(p) && objetoAtivo) { objetoAtivo = null; atualizarPaineis(); desenhar(); }
      return;
    case 'arvore':
      ponteiro = { sol: true, modo: 'novaArvore', m, fim: m };   // com a ferramenta, clicar numa árvore que já existe não seleciona ela   // arrastando, a copa cresce a partir do centro
      return;
    case 'construcao':
      ponteiro = { sol: true, modo: 'novaConstrucao', ini: m, fim: m };
      desenhar();
      return;
    case 'meiaSombra':
    case 'sombraTotal':
    case 'limparSombra': {
      const v = { meiaSombra: 1, sombraTotal: 2, limparSombra: 0 }[ferramenta];
      const antes = JSON.stringify(estado);
      const alterou = pintarSombra(p.c, p.r, v);
      ponteiro = { sol: true, modo: 'pintarSombra', v, ult: p, alterou, antes };
      desenhar();
      return;
    }
  }
}

function solPointerMove(p) {
  const pt = ponteiro;
  if (pt.modo === 'girarNorte') { girarNorteNoMapa(p); return; }
  if (pt.modo === 'arrastarObj') {
    const m = metrosDe(p);
    pt.o.x = arred(pt.ox + m.x - pt.ini.x);
    pt.o.y = arred(pt.oy + m.y - pt.ini.y);
    pt.moveu = true;
  } else if (pt.modo === 'novaConstrucao' || pt.modo === 'novaArvore') {
    pt.fim = metrosDe(p);
  } else if (pt.modo === 'pintarSombra') {
    linha(pt.ult.c, pt.ult.r, p.c, p.r, (c, r) => { if (pintarSombra(c, r, pt.v)) pt.alterou = true; });
    pt.ult = p;
  }
}

function solSoltar(pt) {
  if (pt.modo === 'novaArvore') {
    const copa = copaDoArraste(pt.m, pt.fim), o = copa ? null : objetoEm(pt.m);
    if (o) { cliqueComFerramenta(() => selecionarObjeto(o.id)); return; }   // clique numa árvore que já existe: não põe outra em cima
    porArvore(pt.m, copa);
    return;
  }
  if (pt.modo === 'girarNorte') { soltarNorte(pt); return; }
  if (pt.modo === 'arrastarObj' || pt.modo === 'pintarSombra') {
    if (pt.moveu || pt.alterou) { registrar(pt.antes); mudou(); }
  } else if (pt.modo === 'novaConstrucao') {
    const k = caixaMetros(pt.ini, pt.fim);
    if (k.largura < 0.4 || k.profundidade < 0.2) {   // clique sem arrastar
      const o = objetoEm(pt.ini);
      cliqueComFerramenta(o ? () => selecionarObjeto(o.id) : null, o ? '' : 'Para desenhar a construção, arraste de um canto ao outro.');
      return;
    }
    const antes = JSON.stringify(estado);
    const n = estado.objetos.filter(o => o.tipo === 'construcao').length + 1;
    const o = { id: estado.proximoObjId++, tipo: 'construcao', nome: `Construção ${n}`, ...k, altura: 3, grupo: grupoAutoDe('construcao') };
    estado.objetos.push(o);
    registrar(antes);
    selecionarObjeto(o.id);
    mudou();
    abrirAlturaRapida({ objeto: o.id });
  }
}

function excluirObjeto() {
  const o = objetoPorId(objetoAtivo);
  if (!o) return;
  registrar();
  estado.objetos = estado.objetos.filter(x => x !== o);
  objetoAtivo = null;
  mudou();
}

function statusSol(p) {
  const s = obterSol();
  const i = idx(p.c, p.r);
  const h = s.horas[i];
  if (Number.isNaN(h)) return '· muro / construção';
  const cl = classeSol(h);
  return `· ${cl.icone} ${fmt(h, 1)} h de sol em ${MESES[mesSol].toLowerCase()} ` +
    `(manhã ${manhaTarde(s.manha[i], h).map(v => fmt(v, 1)).join(' h, tarde ')} h) — ${cl.nome}`;
}

function limitesSol() {
  const L = ladoM();
  const k = { c0: 0, r0: 0, c1: estado.cols, r1: estado.rows };
  for (const o of estado.objetos) {
    if (o.oculto) continue;   // escondida pelo 👁: não conta para o "Ajustar à tela"
    const [x0, y0, x1, y1] = o.tipo === 'arvore'
      ? [o.x - o.diametro / 2, o.y - o.diametro / 2, o.x + o.diametro / 2, o.y + o.diametro / 2 + 0.8]
      : [o.x, o.y, o.x + o.largura, o.y + o.profundidade + 0.8];
    k.c0 = Math.min(k.c0, x0 / L); k.r0 = Math.min(k.r0, y0 / L);
    k.c1 = Math.max(k.c1, x1 / L); k.r1 = Math.max(k.r1, y1 / L);
  }
  return k;
}

// ---------------------------------------------------------------------
//  Painéis do modo Sol
// ---------------------------------------------------------------------

// "em cima", "à direita"… (ou os graus, quando fica no meio)
// Manhã e tarde arredondadas para somar o total mostrado (pura): 6,3 + 6,4 = 12,7
function manhaTarde(manha, total) {
  const m = Math.round(manha * 10) / 10, tot = Math.round(total * 10) / 10;
  return [m, Math.max(0, Math.round((tot - m) * 10) / 10)];
}
const textoDoNorte = g => ({ 0: 'em cima', 90: 'à direita', 180: 'embaixo', 270: 'à esquerda' })[g] || `${g}°`;

function montarSol() {
  $('qsFechar').onclick = () => ligarSol(false);
  $('qsRecolher').onclick = () => { $('quadroSol').classList.toggle('recolhido'); encaixarQuadro(); };   // expandido lá embaixo: sobe para caber
  montarQuadroMovel();
  $('qsDefinirLugar').onclick = abrirLugar;
  $('sHora').addEventListener('input', ev => { horaSol = Number(ev.target.value); atualizarPaineisSol(); desenhar(); });
  const arco = $('arcoSol');
  let arrastandoSol = false;
  arco.addEventListener('pointerdown', ev => { arrastandoSol = true; try { arco.setPointerCapture(ev.pointerId); } catch { /* sem captura, o arraste segue igual */ } horaPeloArco(ev); });
  arco.addEventListener('pointermove', ev => { if (arrastandoSol) horaPeloArco(ev); });
  const soltar = () => { arrastandoSol = false; };
  arco.addEventListener('pointerup', soltar); arco.addEventListener('pointercancel', soltar);
  // pelo teclado: ← → andam 15 minutos
  arco.addEventListener('keydown', ev => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault(); ev.stopPropagation();
    const barra = $('sHora'), h = horaSol ?? 12;
    barra.value = Math.min(Number(barra.max), Math.max(Number(barra.min), h + (ev.key === 'ArrowRight' ? 0.25 : -0.25)));
    barra.dispatchEvent(new Event('input'));
  });
  $('sDiaInteiro').onclick = () => { horaSol = null; atualizarPaineisSol(); desenhar(); };

  $('btnMudarLugar').onclick = abrirLugar;
  // o número da bússola do celular vira a direção do norte no mapa
  $('qsDefinirNorte').onclick = definirNorte;

  // Objeto selecionado
  const num = v => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
  const campoObj = (id, aplicar) => ligarCampo($(id), v => { const o = objetoPorId(objetoAtivo); if (o) aplicar(o, v); });
  campoObj('oNome', (o, v) => { o.nome = v; });
  campoObj('oAltura', (o, v) => { const n = num(v); if (n && n <= 60) o.altura = n; });
  campoObj('oDiametro', (o, v) => { const n = num(v); if (n && n <= 40) o.diametro = n; });
  campoObj('oFolhas', (o, v) => { o.folhas = v; });
  campoObj('oLargura', (o, v) => { const n = num(v); if (n && n <= 100) o.largura = n; });
  campoObj('oProfundidade', (o, v) => { const n = num(v); if (n && n <= 100) o.profundidade = n; });
  $('oExcluir').onclick = excluirObjeto;
}

// Caminho do sol (quadro do sol): posição no arco para uma fração do dia (0 = nasce, 1 = põe) e o contrário (puras)
const ARCO = { cx: 130, cy: 96, r: 82 };
const pontoNoArco = fr => ({ x: ARCO.cx - ARCO.r * Math.cos(Math.PI * fr), y: ARCO.cy - ARCO.r * Math.sin(Math.PI * fr) });
const fracaoNoArco = (x, y) => Math.min(1, Math.max(0, 1 - Math.atan2(Math.max(0, ARCO.cy - y), x - ARCO.cx) / Math.PI));
function desenharArcoSol(de, ate) {
  const fr = horaSol === null ? 0.5 : (horaSol - de) / Math.max(0.25, ate - de);
  const p = pontoNoArco(fr), raios = [0, 45, 90, 135, 180, 225, 270, 315].map(a => {
    const r = a * RAD, c = Math.cos(r), s = Math.sin(r);
    return `<line x1="${(p.x + c * 14).toFixed(1)}" y1="${(p.y + s * 14).toFixed(1)}" x2="${(p.x + c * 19).toFixed(1)}" y2="${(p.y + s * 19).toFixed(1)}"/>`;
  }).join('');
  const { cx, cy, r } = ARCO;
  $('arcoSol').innerHTML = `
    <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" class="caminho"/>
    <line x1="${cx - r - 14}" y1="${cy}" x2="${cx + r + 14}" y2="${cy}" class="chao"/>
    <text x="${cx - r}" y="${cy + 16}" text-anchor="middle">nasce ${textoHora(de)}</text>
    <text x="${cx + r}" y="${cy + 16}" text-anchor="middle">põe ${textoHora(ate)}</text>
    <text x="${cx}" y="${cy - 8}" text-anchor="middle" class="hora">${horaSol === null ? 'arraste o sol' : textoHora(horaSol)}</text>
    <g class="sol ${horaSol === null ? 'parado' : ''}"><g class="raios">${raios}</g><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="10"/></g>`;
  $('arcoSol').setAttribute('aria-valuetext', horaSol === null ? 'dia inteiro' : textoHora(horaSol));
}
// Escolhe a hora pelo arco (arrastando o sol) e manda para a barra escondida, que é quem muda o mapa
function horaPeloArco(ev) {
  const svg = $('arcoSol'), b = svg.getBoundingClientRect(), barra = $('sHora');
  const x = (ev.clientX - b.left) / b.width * 260, y = (ev.clientY - b.top) / b.height * 120;
  const de = Number(barra.min), ate = Number(barra.max);
  barra.value = Math.round((de + fracaoNoArco(x, y) * (ate - de)) * 4) / 4;
  barra.dispatchEvent(new Event('input'));
}

// O quadro do sol pode ser arrastado pela barra de cima; o lugar fica guardado neste aparelho.
// Sempre cabe no mapa: se ficar baixo demais (ao abrir ou ao expandir), sobe até caber.
const CHAVE_QUADRO = 'horta.quadroSol';
// Posição que cabe na área (pura): não sai pelos lados, nem por baixo, nem por cima
function posicaoQueCabe(x, y, w, h, W, H, margem = 8) {
  return { x: Math.max(margem, Math.min(W - w - margem, x)), y: Math.max(margem, Math.min(H - h - margem, y)) };
}
function encaixarQuadro(x, y) {
  const q = $('quadroSol'), area = q.parentElement;
  if (q.classList.contains('oculto')) return;
  const atual = { x: x ?? q.offsetLeft, y: y ?? q.offsetTop };
  const p = posicaoQueCabe(atual.x, atual.y, q.offsetWidth, q.offsetHeight, area.clientWidth, area.clientHeight);
  q.style.left = p.x + 'px'; q.style.top = p.y + 'px';
}
function montarQuadroMovel() {
  const q = $('quadroSol'), topo = q.querySelector('.qs-topo');
  try { const s = JSON.parse(localStorage.getItem(CHAVE_QUADRO) || 'null'); if (s) { q.style.left = s.x + 'px'; q.style.top = s.y + 'px'; } } catch { /* sem lugar guardado */ }
  let arrasto = null;
  topo.addEventListener('pointerdown', ev => {
    if (ev.target.closest('button')) return;   // ▾ e × continuam botões
    arrasto = { dx: ev.clientX - q.offsetLeft, dy: ev.clientY - q.offsetTop };
    try { topo.setPointerCapture(ev.pointerId); } catch { /* segue sem captura */ }
    q.classList.add('arrastando');
  });
  topo.addEventListener('pointermove', ev => { if (arrasto) encaixarQuadro(ev.clientX - arrasto.dx, ev.clientY - arrasto.dy); });
  const soltar = () => {
    if (!arrasto) return;
    arrasto = null; q.classList.remove('arrastando');
    try { localStorage.setItem(CHAVE_QUADRO, JSON.stringify({ x: q.offsetLeft, y: q.offsetTop })); } catch { /* não guardou: tudo bem */ }
  };
  topo.addEventListener('pointerup', soltar); topo.addEventListener('pointercancel', soltar);
  window.addEventListener('resize', () => encaixarQuadro());
}

// Filtro "☀️ Sol e sombra" da aba Horta: liga ou desliga as horas de sol e as sombras no mapa (e o quadro do canto)
function ligarSol(ligar = !mostrarSol) {
  mostrarSol = ligar;
  if (!ligar) horaSol = null;
  $('btnVerSol').classList.toggle('ativo', ligar);
  $('btnVerSol').title = `${ligar ? 'Tirar' : 'Mostrar'} as horas de sol e as sombras no mapa`;
  atualizarPaineisSol();
  desenhar();
}

let formObjetoId = null;   // qual árvore/construção o formulário está mostrando
function atualizarPaineisSol() {
  // Trocou de objeto: tira o foco do campo antigo para todos os campos serem atualizados
  if (objetoAtivo !== formObjetoId) {
    if ($('formObjeto').contains(document.activeElement)) document.activeElement.blur();
    formObjetoId = objetoAtivo;
  }
  const ativo = document.activeElement;
  const set = (id, v) => { if (ativo !== $(id)) $(id).value = v; };

  // 1. Local
  // 1. Lugar: só mostra (muda pela caixa "Onde fica a horta?", com a busca de cidade)
  const definido = estado.local.definido !== false, lat = estado.local.lat;
  $('sLugar').innerHTML = definido ? `📍 <b>${escapar(lugarDaHorta(estado))}</b>`
    : '⚠️ Lugar não definido: o sol e as épocas de plantar ficam aproximados.';
  $('sLugar').classList.toggle('falta', !definido);
  $('btnMudarLugar').textContent = definido ? '📍 Mudar lugar' : '📍 Definir o lugar';
  $('sHemisferio').classList.toggle('oculto', !definido);
  $('sHemisferio').innerHTML = lat < 0
    ? 'Hemisfério <b>sul</b>: o sol passa pelo lado <b>norte</b> do céu. O que fica ao <b>norte</b> dos canteiros faz mais sombra, principalmente no inverno.'
    : 'Hemisfério <b>norte</b>: o sol passa pelo lado <b>sul</b> do céu. O que fica ao <b>sul</b> dos canteiros faz mais sombra.';

  // 2. Norte (no quadro do sol)
  $('avisoNorte').classList.toggle('oculto', estado.norteDefinido);
  // desenhando sem o norte: chamada no painel da esquerda e o quadro do norte em destaque
  $('btnPularNorte').classList.toggle('oculto', !!estado.inicio?.semNorte);
  $('btnIrNorte').classList.toggle('oculto', estado.norteDefinido || !editandoDesenho || !!estado.inicio?.semNorte);   // "pular por agora": não insiste

  // Árvore ou construção selecionada (no desenho)
  const o = objetoPorId(objetoAtivo);
  $('formObjeto').classList.toggle('oculto', !o);
  if (o) {
    $('formObjeto').dataset.tipo = o.tipo;
    $('oTitulo').textContent = o.tipo === 'arvore' ? '🌳 Árvore selecionada' : '🏠 Construção selecionada';
    set('oNome', o.nome);
    set('oAltura', o.altura);
    if (o.tipo === 'arvore') { set('oDiametro', o.diametro); set('oFolhas', o.folhas); }
    else { set('oLargura', o.largura); set('oProfundidade', o.profundidade); }
    const afeta = objetoSombreiaHorta(o);
    $('oEfeito').textContent = TXT_AFETA[afeta];
    $('oEfeito').className = 'efeito-sombra ' + (afeta === false ? 'nao-afeta' : '');
  }

  // 3. O quadro do sol (só com o filtro ligado, na aba Horta)
  const quadro = $('quadroSol');
  quadro.classList.toggle('oculto', !(modo === 'mapa' && mostrarSol));
  if (modo !== 'mapa' || !mostrarSol) return;
  requestAnimationFrame(() => encaixarQuadro());
  $('qsSemLugar').classList.toggle('oculto', definido);
  $('qsMes').textContent = ' · ' + MESES[mesSol].toLowerCase();
  // barra "hora a hora": do nascer ao pôr do sol; parada no meio-dia enquanto mostra o dia inteiro
  const { de, ate } = horasComSol(mesSol), barra = $('sHora');
  barra.min = de; barra.max = ate;
  if (horaSol !== null) horaSol = Math.min(ate, Math.max(de, horaSol));
  if (ativo !== barra) barra.value = horaSol ?? 12;
  const agora = horaSol === null ? null : luzNaHora(mesSol, horaSol);
  desenharArcoSol(de, ate);
  $('sHoraTxt').textContent = horaSol === null ? ''   // a explicação fica sempre em cima do desenho (o desenho não muda de lugar)
    : agora ? `Às ${textoHora(horaSol)}: sol a ${Math.round(agora.a.alt)}° de altura.` : `Às ${textoHora(horaSol)} o sol ainda está muito baixo.`;
  $('sDiaInteiro').classList.toggle('invisivel', horaSol === null);   // guarda o lugar: a linha não muda de altura
  $('qsLegendaDia').classList.toggle('oculto', horaSol !== null);
  $('qsLegendaHora').classList.toggle('oculto', horaSol === null);
  const sol = obterSol();
  const stats = solPorZona();
  const zonas = estado.zonas.filter(z => stats[z.id] && z.tipo !== 'caminho');
  const nadaFazSombra = !estado.objetos.length && !estado.zonas.some(z => z.tipo === 'muro') && !estado.sombra.some(v => v > 0);
  $('sDia').textContent = `Em ${MESES[mesSol].toLowerCase()}, o sol fica alto o suficiente por cerca de ${fmt(sol.dia, 1)} h por dia.` +
    (nadaFazSombra ? ' Nada no desenho faz sombra ainda, então o terreno todo recebe sol o dia inteiro (por isso fica todo da mesma cor).' : '');
  $('tabSol').innerHTML = zonas.length ? zonas.map(z => {
    const s = stats[z.id];
    const cl = classeSol(s.media);
    const varia = s.max - s.min >= 3
      ? `<div class="varia">varia de ${fmt(s.min, 1)} a ${fmt(s.max, 1)} h</div>` : '';
    return `<tr>
      <td><span class="amostra" style="background:${escapar(z.cor)}"></span><span>${escapar(z.nome)}${varia}</span></td>
      <td><span class="pilula" style="background:${corHoras(s.media)};color:${s.media < 2.5 ? '#fff' : corDe('texto')}" title="${cl.nome}">${cl.icone} ${fmt(s.media, 1)} h</span></td>
      <td class="mt">${manhaTarde(s.manha, s.media).map(v => fmt(v, 1)).join(' / ')}</td>
    </tr>`;
  }).join('') : '<tr><td class="vazio" colspan="3">Ainda não há canteiros: desenhe em “✏️ Editar desenho”. As cores do mapa já mostram quanto sol cada ponto do terreno recebe.</td></tr>';
}

function trocarModo(m) {
  if (m === modo) return;
  fecharAlturaRapida();
  tracado = null;
  ferramentaPorModo[modo] = ferramenta;
  modo = m;
  if (m === 'minhas' || m === 'estufa') { filtroSementes = null; buscaSementes = ''; plantaMinhas = null; }   // painel: volta ao padrão
  fecharPaineisPorCima('esq', 'dir');   // tela estreita: a aba nova aparece inteira
  ferramenta = ferramentaPorModo[m];
  aplicarVisibilidadeModo();
  document.querySelectorAll('[data-aba]').forEach(b => b.classList.toggle('ativa', b.dataset.aba === m));
  montarFerramentas();
  atualizarPaineis();
  desenhar();
}
