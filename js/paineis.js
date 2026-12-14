'use strict';

// =====================================================================
//  Minha Horta — painéis laterais recolhíveis
//  Uma aba na borda de cada painel (‹ ›) esconde/mostra o painel,
//  dando mais espaço ao mapa, às plantas ou ao diário.
//  Tela estreita (iPad em pé): os painéis abrem POR CIMA do mapa, um de
//  cada vez, e começam fechados. Tocar num canteiro abre o painel dele.
//  Trocar de aba fecha os dois; mexer no mapa fecha o da esquerda.
//  A escolha fica lembrada neste aparelho (larga e estreita separadas).
//  Na tela larga, arrastar a borda do painel muda a largura (lembrada também).
// =====================================================================
const CHAVE_PAINEIS = 'horta.paineis.v1';
const telaEstreita = window.matchMedia('(max-width: 1000px)');
let estadoPaineis = { largo: {}, estreito: { esq: true, dir: true } };

function lerPaineis() {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE_PAINEIS));
    if (s && s.largo) return s;
    if (s) return { largo: s, estreito: { esq: true, dir: true } };   // formato antigo
  } catch { /* sem armazenamento */ }
  return { largo: {}, estreito: { esq: true, dir: true } };
}
const paineisAtuais = () => (telaEstreita.matches ? estadoPaineis.estreito : estadoPaineis.largo);

function aplicarPaineis() {
  const p = paineisAtuais();
  document.body.classList.toggle('fecha-esq', !!p.esq);
  document.body.classList.toggle('fecha-dir', !!p.dir);
  const be = $('abaEsq'), bd = $('abaDir');
  be.textContent = p.esq ? '›' : '‹';
  bd.textContent = p.dir ? '‹' : '›';
  be.title = p.esq ? 'Mostrar painel da esquerda' : 'Recolher painel da esquerda';
  bd.title = p.dir ? 'Mostrar painel da direita' : 'Recolher painel da direita';
  be.setAttribute('aria-expanded', String(!p.esq));
  bd.setAttribute('aria-expanded', String(!p.dir));
}
function guardarPaineis() {
  try { localStorage.setItem(CHAVE_PAINEIS, JSON.stringify(estadoPaineis)); } catch { /* só nesta sessão */ }
}

// fechado = true/false para o lado 'esq' ou 'dir'
function definirPainel(lado, fechado) {
  const p = paineisAtuais();
  p[lado] = fechado;
  // na tela estreita, só um painel aberto por vez (eles ficam por cima do mapa)
  if (telaEstreita.matches && !fechado) p[lado === 'esq' ? 'dir' : 'esq'] = true;
  aplicarPaineis();
  guardarPaineis();
}
// Chamado ao tocar num canteiro: na tela estreita, mostra o painel com os detalhes
function abrirPainelDetalhe() {
  if (telaEstreita.matches && paineisAtuais().dir) definirPainel('dir', false);
}

// Tela estreita: fecha os painéis que estão por cima (lados: 'esq', 'dir')
function fecharPaineisPorCima(...lados) {
  if (!telaEstreita.matches) return;
  const p = paineisAtuais();
  const abertos = lados.filter(l => !p[l]);
  if (!abertos.length) return;
  for (const l of abertos) p[l] = true;
  aplicarPaineis();
  guardarPaineis();
}

// ---------------------------------------------------------------------
//  Largura dos painéis: arrastar a borda (tela larga). Duplo clique volta ao normal.
// ---------------------------------------------------------------------
const CHAVE_LARGURAS = 'horta.larguras.v1';
const LARGURA_PADRAO = { esq: 250, dir: 290 };
// Largura permitida (pura): entre 200 px e metade da janela
const limitarLargura = (px, janela) => Math.round(Math.max(200, Math.min(px, Math.max(200, janela / 2))));
let largurasPaineis = {};

function aplicarLarguras() {
  for (const lado of ['esq', 'dir']) {
    const px = largurasPaineis[lado];
    if (px) document.body.style.setProperty(`--larg-${lado}`, `${limitarLargura(px, window.innerWidth)}px`);
    else document.body.style.removeProperty(`--larg-${lado}`);
  }
}
function guardarLarguras() {
  try { localStorage.setItem(CHAVE_LARGURAS, JSON.stringify(largurasPaineis)); } catch { /* só nesta sessão */ }
}
function montarPuxador(lado) {
  const el = $(lado === 'esq' ? 'puxaEsq' : 'puxaDir');
  el.addEventListener('pointerdown', ev => {
    ev.preventDefault();
    el.setPointerCapture(ev.pointerId);
    document.body.classList.add('arrastando-painel');
    const caixa = document.querySelector('.layout').getBoundingClientRect();
    const mover = e => {
      largurasPaineis[lado] = limitarLargura(lado === 'esq' ? e.clientX - caixa.left : caixa.right - e.clientX, window.innerWidth);
      aplicarLarguras();
    };
    const soltar = () => {
      el.removeEventListener('pointermove', mover);
      document.body.classList.remove('arrastando-painel');
      guardarLarguras();
    };
    el.addEventListener('pointermove', mover);
    el.addEventListener('pointerup', soltar, { once: true });
    el.addEventListener('pointercancel', soltar, { once: true });
  });
  el.addEventListener('dblclick', () => { delete largurasPaineis[lado]; aplicarLarguras(); guardarLarguras(); });
}

function montarPaineis() {
  estadoPaineis = lerPaineis();
  aplicarPaineis();
  try { largurasPaineis = JSON.parse(localStorage.getItem(CHAVE_LARGURAS)) || {}; } catch { largurasPaineis = {}; }
  aplicarLarguras();
  montarPuxador('esq'); montarPuxador('dir');
  window.addEventListener('resize', aplicarLarguras);   // janela menor: não passa da metade
  $('abaEsq').onclick = () => definirPainel('esq', !paineisAtuais().esq);
  $('abaDir').onclick = () => definirPainel('dir', !paineisAtuais().dir);
  telaEstreita.addEventListener('change', aplicarPaineis);   // girou o iPad
}
