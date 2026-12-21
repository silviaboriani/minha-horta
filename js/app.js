'use strict';

// =====================================================================
//  Minha Horta — Fase 1: editor do mapa
// =====================================================================

const CHAVE = 'horta.mapa.v1';

// Cores do Caderno de horta: moram no CSS (:root); o desenho do mapa lê de lá.
function corDe(nome) {
  corDe.lidas ??= {};
  return corDe.lidas[nome] ??= getComputedStyle(document.documentElement).getPropertyValue('--' + nome).trim() || '#888';
}

const TIPOS = {
  canteiro:    { nome: 'Canteiro',            cor: '#d5e0bd', icone: '🥬' },
  caminho:     { nome: 'Caminho',             cor: '#e3d2b8', icone: '👣' },
  muro:        { nome: 'Muro / cerca',        cor: '#a39880', icone: '🧱' },
  composteira: { nome: 'Composteira',         cor: '#a9825a', icone: '🪱' },
  outro:       { nome: 'Outro',               cor: '#f3dfa2', icone: '📦' },
};
// As cores que uma área pode ter: só estas, que combinam com o Caderno de horta (mais a cor padrão do tipo)
const CORES_AREA = [
  { nome: 'sálvia', cor: '#d5e0bd' }, { nome: 'oliva', cor: '#b9c993' }, { nome: 'musgo', cor: '#9fb47e' },
  { nome: 'terracota', cor: '#efc6a8' }, { nome: 'milho', cor: '#f3dfa2' }, { nome: 'rosa', cor: '#ecc8d1' },
  { nome: 'céu', cor: '#c4d6e0' }, { nome: 'areia', cor: '#e3d2b8' },
];
const CORES_TIPO_ANTIGAS = { canteiro: '#d9ead3', caminho: '#d6bf95', muro: '#9e9e9e', composteira: '#a1887f', outro: '#ffe599' };
function coresDoTipo(tipo) {
  const padrao = TIPOS[tipo]?.cor;
  return padrao && !CORES_AREA.some(c => c.cor === padrao) ? [...CORES_AREA, { nome: 'padrão', cor: padrao }] : CORES_AREA;
}
// Pura: a cor da paleta mais parecida (a padrão antiga do tipo vira a padrão nova)
function corDaPaleta(cor, tipo) {
  const opcoes = coresDoTipo(tipo), padrao = TIPOS[tipo]?.cor || CORES_AREA[0].cor;
  const c = String(cor || '').toLowerCase();
  if (opcoes.some(o => o.cor === c)) return c;
  if (!/^#[0-9a-f]{6}$/.test(c) || c === CORES_TIPO_ANTIGAS[tipo]) return padrao;
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const [r, g, b] = rgb(c);
  const dist = o => { const [r2, g2, b2] = rgb(o.cor); return (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2; };
  return opcoes.reduce((m, o) => dist(o) < dist(m) ? o : m).cor;
}
const TIPOS_COM_PLANTAS = ['canteiro', 'outro'];
// Grupos criados sozinhos em toda horta (a pessoa pode renomear, apagar ou criar outros).
// Cada área, árvore ou construção nova entra no grupo do seu tipo, se ele ainda existir.
const GRUPOS_AUTO = [
  { tipo: 'canteiro', nome: 'Canteiros', icone: '🥬' },
  { tipo: 'caminho', nome: 'Caminhos', icone: '👣' },
  { tipo: 'muro', nome: 'Muros e cercas', icone: '🧱' },
  { tipo: 'arvore', nome: 'Árvores', icone: '🌳' },
  { tipo: 'construcao', nome: 'Construções', icone: '🏠' },
  { tipo: 'composteira', nome: 'Composteiras', icone: '🪱' },
  { tipo: 'outro', nome: 'Outros', icone: '📦' },
];
const grupoAutoDe = (tipo, e = estado) => (e.grupos || []).find(g => g.tipoAuto === tipo)?.id ?? null;
const FERRAMENTAS_COM_PINCEL = ['pincel', 'borracha', 'meiaSombra', 'sombraTotal', 'limparSombra'];
const FERRAMENTAS_DE_PINTAR = [...FERRAMENTAS_COM_PINCEL, 'retangulo'];

// Desenho: uma ferramenta por categoria (Canteiro, Caminho, Muro…), todas com id 'forma' e o seu tipo;
// o jeito de desenhar (retângulo, círculo, linha) é escolhido logo abaixo (formas.js)
const FERRAMENTAS = [
  { id: 'selecionar', icone: '👆', nome: 'Selecionar', tecla: 'V',
    dica: `${TXT.clique} numa área para ver os detalhes; arraste para mover. ${TOQUE ? 'Arraste no vazio' : 'Ctrl+clique ou arraste no vazio'} para escolher várias.` },
  ...Object.entries(TIPOS).map(([tipo, t]) => ({ id: 'forma', tipo, icone: t.icone, nome: t.nome, tecla: tipo === 'canteiro' ? 'F' : '', dica: '' })),
  // o que faz sombra: pode ficar fora do terreno
  { id: 'arvore', icone: '🌳', nome: 'Árvore', tecla: 'A',
    dica: `${TXT.clique} onde fica o tronco e arraste para abrir a copa — <b>pode ser fora do terreno</b> (ex.: a árvore do vizinho).` },
  { id: 'construcao', icone: '🏠', nome: 'Construção', tecla: 'C',
    dica: 'Arraste para desenhar uma casa, galpão ou muro alto — <b>pode ser fora do terreno</b>.' },
  { id: 'pincel', icone: '🖌️', nome: 'Pincel', tecla: 'B',
    dica: 'Arraste para pintar com <b>{zona}</b>.' },
  { id: 'borracha', icone: '🧽', nome: 'Borracha', tecla: 'E',
    dica: `Arraste para apagar · com “Área inteira”, ${TXT.clique.toLowerCase()} numa área para apagar ela toda · ${TXT.clique.toLowerCase()} numa árvore ou construção para apagar.` },
];

// No desenho (aba Horta): todas as ferramentas, com a sombra pintada; no desenho guiado da horta nova, só a do passo
const ferramentasDoDesenho = () => (guiaAtiva() ? FERRAMENTAS.filter(f => f === ferramentaDaEtapa(etapaGuia().id))
  : [...FERRAMENTAS, ...FERRAMENTAS_SOMBRA]);
const FERRAMENTAS_DO_SOL = ['arvore', 'construcao', ...FERRAMENTAS_SOMBRA.map(f => f.id)];   // tratadas em sol.js
const ferramentaDaEtapa = id => FERRAMENTAS.find(f => (id === 'muros' && f.tipo === 'muro') || (id === 'canteiros' && f.tipo === 'canteiro') ||
  (id === 'composteiras' && f.tipo === 'composteira') || (id === 'arvores' && f.id === 'arvore') || (id === 'construcoes' && f.id === 'construcao'));

// 👁 na lista: cada área, árvore ou construção pode ficar escondida no mapa (fora dos cliques; o sol continua contando com ela)
const zonaAparece = z => !!z && !z.oculto;
const objetoAparece = o => !!o && !o.oculto;
// Ícones da lista: cinzas, de traço simples
const svgIcone = d => `<svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const SVG_OLHO = svgIcone('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>');
const SVG_OLHO_RISCADO = svgIcone('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/>');
// carrinho (lista de compras) e sininho (lembretes), em traço
const SVG_COMPRAS = svgIcone('<circle cx="6" cy="19" r="2"/><circle cx="17" cy="19" r="2"/><path d="M17 17H6V3H4"/><path d="M6 5l14 1-1 7H6"/>');
const SVG_LEMBRETE = svgIcone('<path d="M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3H4a4 4 0 0 0 2-3v-3a7 7 0 0 1 4-6"/><path d="M9 17v1a3 3 0 0 0 6 0v-1"/>');
const SVG_EDITAR = svgIcone('<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>');
const SVG_LIXO = svgIcone('<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>');
// quanto o canteiro está ocupado no mês: vazio, metade, cheio
const SVG_SITUACAO = {
  livre: svgIcone('<circle cx="12" cy="12" r="7"/>'),
  espaco: svgIcone('<circle cx="12" cy="12" r="7"/><path d="M12 5a7 7 0 0 1 0 14z" fill="currentColor"/>'),
  cheio: svgIcone('<circle cx="12" cy="12" r="7" fill="currentColor"/>'),
};
// ícone de cada grupo (pelo tipo; grupo criado pela pessoa = pasta)
const SVG_GRUPO = {
  canteiro: svgIcone('<path d="M12 20V10"/><path d="M12 12c0-4 3-6 7-6 0 4-3 6-7 6z"/><path d="M12 14c0-3-2-5-6-5 0 3 2 5 6 5z"/><path d="M5 20h14"/>'),
  caminho: svgIcone('<path d="M8 3c-2 4 2 6 0 9s-2 6 0 9"/><path d="M16 3c2 4-2 6 0 9s2 6 0 9"/>'),
  muro: svgIcone('<rect x="3" y="6" width="18" height="12"/><path d="M3 12h18M9 6v6M15 12v6"/>'),
  arvore: svgIcone('<path d="M12 21v-6"/><path d="M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12z"/>'),
  construcao: svgIcone('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
  composteira: svgIcone('<path d="M5 9h14l-1.5 11h-11z"/><path d="M4 9l2-4h12l2 4"/><path d="M10 13c1 1 3 1 4 0"/>'),
  outro: svgIcone('<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>'),
  pasta: svgIcone('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
};
const botaoOlho = (escondido, oque = '') => `<button class="olho" data-acao="olho" title="${escondido ? 'Mostrar' : 'Esconder'}${oque} no mapa" aria-label="${escondido ? 'Mostrar' : 'Esconder'}${oque} no mapa">${escondido ? SVG_OLHO_RISCADO : SVG_OLHO}</button>`;
// Olho do grupo: esconde tudo o que está nele; se tudo já está escondido, mostra tudo
function alternarOcultoGrupo(itens) {
  const esconder = !itens.every(x => x.oculto);
  for (const x of itens) { if (esconder) x.oculto = true; else delete x.oculto; }
  if (esconder && itens.some(x => x.id === objetoAtivo && estado.objetos.includes(x))) objetoAtivo = null;
  if (esconder && itens.some(x => x.id === zonaAtiva && estado.zonas.includes(x))) { zonaAtiva = null; limparSelecaoExtra(); }
  salvar(); atualizarPaineis(); desenhar();   // ver ou não ver não entra no desfazer
}
function mostrarTudo() {
  for (const x of [...estado.zonas, ...estado.objetos]) delete x.oculto;
  salvar(); atualizarPaineis(); desenhar();
}
function alternarOculto(item, ehObjeto) {
  if (item.oculto) delete item.oculto; else item.oculto = true;
  if (item.oculto && ehObjeto && objetoAtivo === item.id) objetoAtivo = null;
  if (item.oculto && !ehObjeto && zonaAtiva === item.id) { zonaAtiva = null; limparSelecaoExtra(); }
  salvar(); atualizarPaineis(); desenhar();   // ver ou não ver não entra no desfazer
}

// ---------- Estado ----------
const estadoSalvo = carregar();          // null na primeira vez: aí aparecem as boas-vindas
// sem horta ainda: uma em branco ("provisória") fica por trás das boas-vindas e não vai para Minhas hortas
let estado = migrar(estadoSalvo || { ...estadoVazio(), provisoria: true });
let historico = [];
let futuro = [];
const vista = { zoom: 14, ox: 50, oy: 40 };
let modo = 'mapa';                       // 'mapa', 'estufa', 'minhas' (Minhas Plantas), 'plantas' (Catálogo) ou 'diario'
const ferramentaPorModo = { mapa: 'selecionar', estufa: null, minhas: null, plantas: null, diario: null };
let editandoDesenho = false;              // aba Horta: false = planejar, true = ferramentas de desenho
let ferramenta = 'selecionar';
let tamPincel = 1;
let borrachaArea = false;                 // Borracha: true = apaga a área inteira com um clique
let zonaAtiva = null;   // começa sem área selecionada: o painel mostra as tarefas do mês
let ponteiro = null;      // operação em andamento (pintar, retângulo, mover)
let cursor = null;        // célula sob o mouse
let espaco = false;       // barra de espaço pressionada (mover mapa)

// ---------- Elementos ----------
const $ = id => document.getElementById(id);
const canvas = $('mapa');
const ctx = canvas.getContext('2d');
const areaMapa = $('areaMapa');

// ---------- Utilidades ----------
const fmt = (n, d = 2) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });
// Singular ou plural pelo número: plural(1, 'plantio', 'plantios') → 'plantio'
const plural = (n, um, varios) => (n === 1 ? um : varios);
const metros = n => n * estado.tamanhoCelulaCm / 100;
const celsPorMetro = () => Math.max(1, Math.round(100 / estado.tamanhoCelulaCm));
const idx = (c, r) => r * estado.cols + c;
const dentro = (c, r) => c >= 0 && r >= 0 && c < estado.cols && r < estado.rows;
const celula = (c, r) => dentro(c, r) ? estado.celulas[idx(c, r)] : -1;
const zonaPorId = id => estado.zonas.find(z => z.id === id);
const escapar = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// ---------- Salvar / carregar ----------
function valido(e) {
  return e && Array.isArray(e.celulas) && Array.isArray(e.zonas) &&
    Number.isInteger(e.cols) && Number.isInteger(e.rows) && e.celulas.length === e.cols * e.rows;
}
// Completa dados que versões anteriores do app não tinham
function migrar(e) {
  e.versao = 2;
  e.tamanhoCelulaCm = e.tamanhoCelulaCm || 20;
  if (!e.local || !Number.isFinite(e.local.lat)) e.local = { nome: 'Piraquara, PR', lat: -25.44 };
  if (typeof e.norteGraus !== 'number') e.norteGraus = 0;
  if (typeof e.norteDefinido !== 'boolean') e.norteDefinido = false;
  if (!Array.isArray(e.objetos)) e.objetos = [];
  if (!Array.isArray(e.sombra) || e.sombra.length !== e.cols * e.rows) e.sombra = new Array(e.cols * e.rows).fill(0);
  for (const z of e.zonas) if (typeof z.altura !== 'number') z.altura = z.tipo === 'muro' ? 1.5 : 0;
  e.proximoId = Math.max(e.proximoId || 1, ...e.zonas.map(z => z.id + 1));
  e.proximoObjId = Math.max(e.proximoObjId || 1, ...e.objetos.map(o => o.id + 1));
  if (!e.plantasEditadas || typeof e.plantasEditadas !== 'object') e.plantasEditadas = {};
  if (!Array.isArray(e.minhaLista)) e.minhaLista = [...LISTA_INICIAL];
  // Fase 4: plantas das áreas passam a ser ids do catálogo (textos desconhecidos ficam como estão)
  for (const z of e.zonas) {
    z.plantas = [...new Set((z.plantas || []).map(t => plantaPorId(t, e) || String(t).includes('#') ? t : (encontrarPlanta(t, e) || t)))];
  }
  // Categorias da lista de áreas
  if (!Array.isArray(e.grupos)) e.grupos = [];
  // O tipo "Flores e temperos" deixou de existir: essas áreas viram canteiros (cor e plantas continuam)
  for (const z of e.zonas) if (z.tipo === 'bordadura') z.tipo = 'canteiro';
  if (!Array.isArray(e.diario)) e.diario = [];
  if (!e.perfil) e.perfil = { pessoas: 2, objetivo: 'fresco' };   // quem come da horta (quantidades)
  if (!Array.isArray(e.sementes)) e.sementes = [];                  // plantas de que tenho sementes (Estufa › lateral)
  if (!Array.isArray(e.semPlano)) e.semPlano = [];                  // plantas tiradas do ✨ Sugerir plano
  e.semearPlanejado = planejadasValidas(Array.isArray(e.semearPlanejado) ? e.semearPlanejado : []);   // semeaduras planejadas à mão na Estufa: { id, planta, mes, ano } (as células, ao semear)
  delete e.semanas;   // (antigo) semana do mês dos pacotinhos — saiu em 17/12
  if (!e.ordemEstufa || typeof e.ordemEstufa !== 'object') e.ordemEstufa = {};   // ordem arrastada à mão na Estufa: { bancada: [id da bandeja], chao: [chave do pacotinho] }
  if (e.local.definido === undefined) e.local.definido = true;
  if (!e.inicio) e.inicio = { passos: false, semArvores: false };   // hortas antigas: sem checklist
  migrarGuia(e);   // guia começado antes dos passos de muros e composteiras: continua no mesmo passo
  delete e.clima;   // a previsão do tempo agora fica sempre ligada
  if (!Number.isFinite(e.local.lon)) e.local.lon = -49.06;   // Piraquara   // diário: plantios, colheitas, notas…
  e.proximoGrupoId = Math.max(e.proximoGrupoId || 1, ...e.grupos.map(g => g.id + 1));
  if (!Array.isArray(e.objetos)) e.objetos = [];
  // Uma vez só por horta: cria os grupos automáticos e põe neles o que não está em nenhum grupo
  if (!e.gruposAuto) {
    e.gruposAuto = true;
    const auto = GRUPOS_AUTO.map(t => ({ id: e.proximoGrupoId++, nome: t.nome, icone: t.icone, tipoAuto: t.tipo, fechado: false }));
    e.grupos = [...auto, ...e.grupos];
    const valido = id => e.grupos.some(g => g.id === id);
    for (const z of e.zonas) if (!valido(z.grupo)) z.grupo = grupoAutoDe(z.tipo, e);
    for (const o of e.objetos) if (!valido(o.grupo)) o.grupo = grupoAutoDe(o.tipo, e);
  }
  for (const z of e.zonas) {
    if (z.grupo === undefined) z.grupo = null;
    if (z.tipo === 'cultivo') z.tipo = 'canteiro';   // o tipo "Área de cultivo" foi juntado com Canteiro
    if (!z.qtd || typeof z.qtd !== 'object') z.qtd = {};   // quantos pés de cada planta
    if (!z.plantio || typeof z.plantio !== 'object') z.plantio = {};
    if (!z.pos || typeof z.pos !== 'object') z.pos = {};
    if (!z.comeco || typeof z.comeco !== 'object') z.comeco = {};   // 'muda' ou 'semente' (sem nada: plantas de muda vão como muda, as outras como semente)
    if (!z.origem || typeof z.origem !== 'object') z.origem = {};   // 'plano' = veio do Sugerir plano   // quadrados onde cada planta fica dentro do canteiro   // mês (1–12) em que cada planta vai para o canteiro
    if (z.nome === 'Bordadura de flores') z.nome = 'Flores e Temperos';
    z.cor = corDaPaleta(z.cor, z.tipo);   // Caderno de horta: cores livres viram a da paleta mais parecida
  }
  e.versao = 4;
  return e;
}
function carregar() {
  try {
    const t = localStorage.getItem(CHAVE);
    if (!t) return null;
    const e = JSON.parse(t);
    return valido(e) ? e : null;
  } catch (_) { return null; }
}
let timerSalvo;
function salvar() {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(estado));
    $('stSalvo').textContent = '✓ Salvo';
    nuvemMudou();   // horta compartilhada: manda as mudanças (nuvem.js)
  } catch (_) {
    $('stSalvo').textContent = 'Não foi possível salvar neste navegador — exporte o arquivo';
  }
  clearTimeout(timerSalvo);
  timerSalvo = setTimeout(() => { $('stSalvo').textContent = ''; }, 2000);
}

// ---------- Desfazer / refazer ----------
function registrar(antes) {
  historico.push(antes ?? JSON.stringify(estado));
  if (historico.length > 200) historico.shift();
  futuro = [];
  atualizarBotoesHistorico();
}
function desfazer() {
  if (!historico.length) return;
  futuro.push(JSON.stringify(estado));
  trocarMantendoGuia(JSON.parse(historico.pop()), '↶ Desfeito.');
}
function refazer() {
  if (!futuro.length) return;
  historico.push(JSON.stringify(estado));
  trocarMantendoGuia(JSON.parse(futuro.pop()), '↷ Refeito.');
}
// Esconder (👁) não entra no desfazer: o estado que volta fica com o que está escondido agora (pura sobre os dados)
function manterEscondidos(de, para) {
  const z = new Set(de.zonas.filter(x => x.oculto).map(x => x.id)), o = new Set(de.objetos.filter(x => x.oculto).map(x => x.id));
  for (const x of para.zonas || []) { if (z.has(x.id)) x.oculto = true; else delete x.oculto; }
  for (const x of para.objetos || []) { if (o.has(x.id)) x.oculto = true; else delete x.oculto; }
  return para;
}
// O andamento do desenho guiado não entra no desfazer (senão Ctrl+Z traria de volta um guia já terminado)
function trocarMantendoGuia(novoEstado, msg) {
  manterEscondidos(estado, novoEstado);
  const guia = estado.inicio?.guia;
  novoEstado.inicio = { ...(novoEstado.inicio || {}) };
  if (guia) novoEstado.inicio.guia = guia; else delete novoEstado.inicio.guia;
  // A sugestão do ✨ Sugerir (semente e trocas) também não entra no desfazer
  if (estado.sugestao) novoEstado.sugestao = estado.sugestao; else delete novoEstado.sugestao;
  estado = novoEstado;
  depoisDeTrocarEstado();
  avisarOk(msg);   // a mensagem anterior ("apagada…") não fica valendo
}
function depoisDeTrocarEstado() {
  tracado = null;   // a linha pela metade era da horta de antes
  descartarAlturaRapida();
  if (!objetoPorId(objetoAtivo)) objetoAtivo = null;
  if (!zonaPorId(zonaAtiva)) zonaAtiva = objetoAtivo ? null : zonaAparece(zonaPorId(zonaAntesDeApagar)) ? zonaAntesDeApagar : estado.zonas.find(zonaAparece)?.id ?? null;   // nunca uma escondida
  zonaAntesDeApagar = null;
  mudou();
}
function atualizarBotoesHistorico() {
  $('btnDesfazer').disabled = !historico.length;
  $('btnRefazer').disabled = !futuro.length;
}
function mudou() {
  invalidarSol();
  salvar();
  atualizarPaineis();
  desenhar();
  atualizarBotoesHistorico();
}

// ---------- Operações de pintura ----------
function pintar(c, r, id) {
  let alterou = false;
  const off = Math.floor((tamPincel - 1) / 2);
  for (let dr = 0; dr < tamPincel; dr++) {
    for (let dc = 0; dc < tamPincel; dc++) {
      const cc = c - off + dc, rr = r - off + dr;
      if (dentro(cc, rr) && estado.celulas[idx(cc, rr)] !== id) {
        estado.celulas[idx(cc, rr)] = id;
        alterou = true;
      }
    }
  }
  return alterou;
}

// Percorre as células de uma linha reta (Bresenham) para o pincel não "pular" quadrados
function linha(c0, r0, c1, r1, fn) {
  const dc = Math.abs(c1 - c0), dr = Math.abs(r1 - r0);
  const sc = c0 < c1 ? 1 : -1, sr = r0 < r1 ? 1 : -1;
  let err = dc - dr;
  for (;;) {
    fn(c0, r0);
    if (c0 === c1 && r0 === r1) break;
    const e2 = 2 * err;
    if (e2 > -dr) { err -= dr; c0 += sc; }
    if (e2 < dc) { err += dc; r0 += sr; }
  }
}

function limitar(p) {
  return {
    c: Math.min(estado.cols - 1, Math.max(0, p.c)),
    r: Math.min(estado.rows - 1, Math.max(0, p.r)),
  };
}
function caixa(a, b) {
  return { c0: Math.min(a.c, b.c), r0: Math.min(a.r, b.r), c1: Math.max(a.c, b.c), r1: Math.max(a.r, b.r) };
}
function aplicarRetangulo(a, b, id) {
  const k = caixa(a, b);
  let alterou = false;
  for (let r = k.r0; r <= k.r1; r++) {
    for (let c = k.c0; c <= k.c1; c++) {
      if (estado.celulas[idx(c, r)] !== id) { estado.celulas[idx(c, r)] = id; alterou = true; }
    }
  }
  return alterou;
}

function exigirZona() {
  if (zonaAtiva && zonaPorId(zonaAtiva)) return true;
  avisarErro('Primeiro escolha uma área na lista à esquerda, ou crie uma nova com “+ Nova”.');
  return false;
}

let timerAviso;
// Mensagem por cima do mapa: verde quando deu certo (avisarOk), vermelha quando deu errado (avisarErro), laranja para dicas
const avisarOk = msg => avisar(msg, 'ok');
const avisarErro = msg => avisar(msg, 'erro');
function avisar(msg, tipo = '') {
  const el = $('aviso');
  el.textContent = msg;
  el.classList.toggle('ok', tipo === 'ok');
  el.classList.toggle('erro', tipo === 'erro');
  el.classList.remove('oculto');
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => el.classList.add('oculto'), 3500);
}

// ---------- Medidas ----------
function medidasDaZona(id) {
  let n = 0, c0 = Infinity, r0 = Infinity, c1 = -1, r1 = -1;
  for (let r = 0; r < estado.rows; r++) {
    for (let c = 0; c < estado.cols; c++) {
      if (estado.celulas[idx(c, r)] !== id) continue;
      n++;
      if (c < c0) c0 = c; if (c > c1) c1 = c;
      if (r < r0) r0 = r; if (r > r1) r1 = r;
    }
  }
  const lado = estado.tamanhoCelulaCm / 100;
  return {
    quadrados: n,
    area: n * lado * lado,
    largura: n ? (c1 - c0 + 1) * lado : 0,
    altura: n ? (r1 - r0 + 1) * lado : 0,
  };
}
function contarCelulas() {
  const cont = {};
  for (const id of estado.celulas) if (id) cont[id] = (cont[id] || 0) + 1;
  return cont;
}

// =====================================================================
//  Desenho
// =====================================================================

function desenhar() {
  const dpr = window.devicePixelRatio || 1;
  desenharEm(ctx, canvas.width / dpr, canvas.height / dpr, dpr, vista, true);
}

function desenharEm(g, W, H, escala, v, interativo) {
  const { cols, rows } = estado;
  const s = v.zoom;
  const X = c => Math.round(v.ox + c * s);
  const Y = r => Math.round(v.oy + r * s);

  g.setTransform(escala, 0, 0, escala, 0, 0);
  g.fillStyle = corDe('papel-escuro');
  g.fillRect(0, 0, W, H);

  // Desenhando: fundo quadriculado também fora do terreno (mais clarinho), para mostrar que dá para desenhar ali.
  // Ao terminar o desenho ele some (como as árvores e construções de fora).
  if (interativo && modo === 'mapa' && editandoDesenho) {
    const passo = s >= 5 ? 1 : 5;   // longe demais: um traço a cada 5 quadrados
    const cA = Math.floor(-v.ox / s / passo) * passo, cB = Math.ceil((W - v.ox) / s);
    const rA = Math.floor(-v.oy / s / passo) * passo, rB = Math.ceil((H - v.oy) / s);
    g.beginPath();
    for (let c = cA; c <= cB; c += passo) { g.moveTo(X(c) + .5, 0); g.lineTo(X(c) + .5, H); }
    for (let r = rA; r <= rB; r += passo) { g.moveTo(0, Y(r) + .5); g.lineTo(W, Y(r) + .5); }
    g.strokeStyle = 'rgba(60,60,50,.07)';
    g.lineWidth = 1;
    g.stroke();
  }

  // Terreno
  g.fillStyle = 'rgba(0,0,0,.07)';
  g.fillRect(X(0) + 4, Y(0) + 4, X(cols) - X(0), Y(rows) - Y(0));
  g.fillStyle = corDe('folha');
  g.fillRect(X(0), Y(0), X(cols) - X(0), Y(rows) - Y(0));

  // Parte visível
  const c0 = Math.max(0, Math.floor(-v.ox / s)), c1 = Math.min(cols, Math.ceil((W - v.ox) / s));
  const r0 = Math.max(0, Math.floor(-v.oy / s)), r1 = Math.min(rows, Math.ceil((H - v.oy) / s));

  // Células pintadas
  const cores = {}, escondidas = new Set();
  for (const z of estado.zonas) { if (interativo && !zonaAparece(z)) escondidas.add(z.id); else cores[z.id] = z.cor; }
  if (interativo && modo === 'mapa' && editandoDesenho && escondidas.size) {
    g.fillStyle = 'rgba(134,142,150,.16)';
    g.strokeStyle = corDe('suave'); g.lineWidth = 1.5; g.setLineDash([4, 3]);
    g.beginPath();
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
      const id = estado.celulas[idx(c, r)];
      if (!escondidas.has(id)) continue;
      const x0 = X(c), y0 = Y(r), x1 = X(c + 1), y1 = Y(r + 1);
      g.fillRect(x0, y0, x1 - x0, y1 - y0);
      const outro = (cc, rr) => cc < 0 || rr < 0 || cc >= cols || rr >= rows || estado.celulas[idx(cc, rr)] !== id;
      if (outro(c, r - 1)) { g.moveTo(x0, y0); g.lineTo(x1, y0); }
      if (outro(c, r + 1)) { g.moveTo(x0, y1); g.lineTo(x1, y1); }
      if (outro(c - 1, r)) { g.moveTo(x0, y0); g.lineTo(x0, y1); }
      if (outro(c + 1, r)) { g.moveTo(x1, y0); g.lineTo(x1, y1); }
    }
    g.stroke(); g.setLineDash([]);
  }
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      const id = estado.celulas[idx(c, r)];
      if (!id || escondidas.has(id)) continue;
      g.fillStyle = cores[id] || '#cccccc';
      g.fillRect(X(c), Y(r), X(c + 1) - X(c), Y(r + 1) - Y(r));
    }
  }

  // Grade de 20 cm
  if (s >= 5) {
    g.beginPath();
    for (let c = c0; c <= c1; c++) { g.moveTo(X(c) + .5, Y(r0)); g.lineTo(X(c) + .5, Y(r1)); }
    for (let r = r0; r <= r1; r++) { g.moveTo(X(c0), Y(r) + .5); g.lineTo(X(c1), Y(r) + .5); }
    g.strokeStyle = 'rgba(60,60,50,.12)';
    g.lineWidth = 1;
    g.stroke();
  }
  // Linhas a cada metro
  const m = celsPorMetro();
  g.beginPath();
  for (let c = 0; c <= cols; c += m) { g.moveTo(X(c) + .5, Y(0)); g.lineTo(X(c) + .5, Y(rows)); }
  for (let r = 0; r <= rows; r += m) { g.moveTo(X(0), Y(r) + .5); g.lineTo(X(cols), Y(r) + .5); }
  g.strokeStyle = 'rgba(60,60,50,.28)';
  g.stroke();

  const modoCal = interativo && modo === 'mapa';
  const modoSol = modoCal && mostrarSol;   // filtro "☀️ Sol e sombra"
  // a sombra pintada aparece no desenho (onde se pinta) e com o filtro; as cores do sol, só com o filtro
  if (modoSol || (modoCal && editandoDesenho)) desenharCamadaSol(g, X, Y, c0, c1, r0, r1);
  if (modoCal && !editandoDesenho && !modoSol) desenharCamadaCalendario(g, X, Y, c0, c1, r0, r1);
  if (modoCal && !editandoDesenho && !modoSol) {
    // fora do desenho: árvores e construções transparentes, por baixo das plantas e dos nomes
    desenharObjetosSol(g, v, true);
    g.globalAlpha = 1;
    desenharPosicoes(g, s, X, Y);
  }

  // Contornos das áreas (+ destaque da área selecionada)
  const contorno = new Path2D();
  const destaque = new Path2D();
  const vizinho = new Path2D();
  const modoMapa = interativo && modo === 'mapa';
  // Áreas vizinhas da selecionada (até DISTANCIA_VIZINHA_M) ganham contorno tracejado
  const vizAtiva = modoMapa && zonaAtiva && TIPOS_PLANTAVEIS.includes(zonaPorId(zonaAtiva)?.tipo)
    ? (analiseHorta().viz[zonaAtiva] || new Set()) : new Set();
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      const id = estado.celulas[idx(c, r)];
      if (!id || escondidas.has(id)) continue;   // escondida ("Só canteiros")
      const alvo = (id === zonaAtiva || (editandoDesenho && zonasExtras.has(id))) && (modoMapa || modoCal) ? destaque : vizAtiva.has(id) ? vizinho : contorno;
      if (celula(c, r - 1) !== id) { alvo.moveTo(X(c), Y(r)); alvo.lineTo(X(c + 1), Y(r)); }
      if (celula(c, r + 1) !== id) { alvo.moveTo(X(c), Y(r + 1)); alvo.lineTo(X(c + 1), Y(r + 1)); }
      if (celula(c - 1, r) !== id) { alvo.moveTo(X(c), Y(r)); alvo.lineTo(X(c), Y(r + 1)); }
      if (celula(c + 1, r) !== id) { alvo.moveTo(X(c + 1), Y(r)); alvo.lineTo(X(c + 1), Y(r + 1)); }
    }
  }
  g.strokeStyle = 'rgba(0,0,0,.35)';
  g.lineWidth = 1.2;
  g.stroke(contorno);
  g.setLineDash([5, 4]);
  g.strokeStyle = 'rgba(232,89,12,.75)';
  g.lineWidth = 1.8;
  g.stroke(vizinho);
  g.setLineDash([]);
  g.strokeStyle = corDe('terracota');
  g.lineWidth = 2.5;
  g.stroke(destaque);

  // Borda do terreno
  g.strokeStyle = corDe('suave');
  g.lineWidth = 1.5;
  g.strokeRect(X(0), Y(0), X(cols) - X(0), Y(rows) - Y(0));

  desenharRotulos(g, s, X, Y, modoSol ? solPorZona() : null, modoCal && !modoSol);
  desenharReguas(g, s, X, Y, W, H);

  if (!interativo) return;

  if (modoCal) desenharFormas(g, X, Y);

  if (modoSol || (modoCal && editandoDesenho)) {
    desenharObjetosSol(g, v);
    g.globalAlpha = 1;
    desenharBussolaMapa(g, W, H);
  } else bussolaMapa = null;   // sem bússola no mapa, clicar no canto não gira o norte
  // pondo árvore ou construção: lembrete de que vale fora do terreno
  if (modoCal && editandoDesenho && (ferramenta === 'arvore' || ferramenta === 'construcao')) {
    g.font = '600 12px system-ui, sans-serif'; g.fillStyle = corDe('texto'); g.textBaseline = 'bottom';
    g.fillText('Pode ficar fora do terreno também (árvore do vizinho, casa…)', X(0), Y(0) - 22);
  }

  // Pré-visualização do retângulo
  if (ponteiro && ponteiro.modo === 'ret') {
    const k = caixa(ponteiro.ini, ponteiro.fim);
    const z = zonaPorId(zonaAtiva);
    const x = X(k.c0), y = Y(k.r0), w = X(k.c1 + 1) - x, h = Y(k.r1 + 1) - y;
    g.globalAlpha = .6;
    g.fillStyle = ponteiro.apagar ? corDe('folha') : (z ? z.cor : '#ccc');
    g.fillRect(x, y, w, h);
    g.globalAlpha = 1;
    g.setLineDash([5, 4]);
    g.strokeStyle = ponteiro.apagar ? corDe('tijolo') : corDe('terracota');
    g.lineWidth = 2;
    g.strokeRect(x + 1, y + 1, w - 2, h - 2);
    g.setLineDash([]);
    const txt = `${fmt(metros(k.c1 - k.c0 + 1))} m × ${fmt(metros(k.r1 - k.r0 + 1))} m`;
    g.font = '600 12px system-ui, sans-serif';
    const tw = g.measureText(txt).width;
    g.fillStyle = 'rgba(43,43,39,.88)';
    g.fillRect(x, y - 22, tw + 12, 19);
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    g.fillText(txt, x + 6, y - 12);
  }

  // Borracha em cima de uma árvore ou construção: ela fica marcada em vermelho (um clique apaga)
  const objBorracha = cursor && !ponteiro && ferramenta === 'borracha' && modo === 'mapa' && !espaco ? objetoEm(metrosDe(cursor), true) : null;
  if (objBorracha) marcarObjeto(g, v, objBorracha, 'rgba(179,38,30,.45)');
  // Borracha "Área inteira": a área embaixo do mouse fica marcada em vermelho
  else if (cursor && !ponteiro && ferramenta === 'borracha' && borrachaArea && !espaco && celula(cursor.c, cursor.r) > 0) {
    const alvo = celula(cursor.c, cursor.r);
    g.fillStyle = 'rgba(179,38,30,.35)';
    estado.celulas.forEach((v, i) => { if (v === alvo) { const c = i % estado.cols, r = (i - c) / estado.cols; g.fillRect(X(c), Y(r), X(c + 1) - X(c), Y(r + 1) - Y(r)); } });
  }
  // Marca do cursor (tamanho do pincel)
  else if (cursor && !ponteiro && FERRAMENTAS_DE_PINTAR.includes(ferramenta) && !espaco) {
    const t = FERRAMENTAS_COM_PINCEL.includes(ferramenta) ? tamPincel : 1;
    const off = Math.floor((t - 1) / 2);
    const cc = cursor.c - off, rr = cursor.r - off;
    if (dentro(cursor.c, cursor.r)) {
      g.strokeStyle = ['borracha', 'limparSombra'].includes(ferramenta) ? corDe('tijolo') : corDe('terracota');
      g.lineWidth = 2;
      g.strokeRect(X(cc) + 1, Y(rr) + 1, X(cc + t) - X(cc) - 2, Y(rr + t) - Y(rr) - 2);
    }
  }
}

// Corta o texto com "…" para caber na largura (em vez de esconder o nome de um canteiro estreito)
function cortarTexto(g, txt, largura) {
  if (g.measureText(txt).width <= largura) return txt;
  const letras = [...txt];   // não parte emojis ao meio
  while (letras.length > 1 && g.measureText(letras.join('') + '…').width > largura) letras.pop();
  return letras.join('').trimEnd() + '…';
}

function desenharRotulos(g, s, X, Y, solZonas, calendario) {
  if (s < 9) return;
  const fs = Math.max(12, Math.min(16, s * 0.9));   // letra legível mesmo com o mapa afastado
  const fonte = 'system-ui, -apple-system, "Segoe UI", sans-serif';

  // Primeira célula (mais acima, mais à esquerda) de cada área
  const primeira = {};
  estado.celulas.forEach((id, i) => { if (id && primeira[id] === undefined) primeira[id] = i; });

  g.textBaseline = 'top';
  for (const z of estado.zonas) {
    if (!zonaAparece(z)) continue;
    const i = primeira[z.id];
    if (i === undefined) continue;
    const c = i % estado.cols, r = Math.floor(i / estado.cols);
    let w = 0; while (celula(c + w, r) === z.id) w++;
    let h = 0; while (celula(c, r + h) === z.id) h++;
    const bx = X(c), by = Y(r), bw = X(c + w) - bx, bh = Y(r + h) - by;

    // Nomes das plantas (⚠ nas que têm problema sério)
    const analise = modo === 'mapa' ? analiseHorta().porZona[z.id] : null;
    const sitEsp = calendario ? situacaoEspaco(z.id) : null;
    const nomeZona = (analise?.mal ? '⚠️ ' : '') + (sitEsp ? sitEsp.icone + ' ' : '') + z.nome;

    g.font = `600 ${fs}px ${fonte}`;
    if (bw < fs * 2 || fs + 8 > bh) continue;   // estreito ou baixo demais até para uma letra

    g.save();
    g.beginPath();
    g.rect(bx, by, bw, bh);
    g.clip();
    g.fillStyle = analise?.mal ? corDe('tijolo-escuro') : 'rgba(30,30,25,.9)';
    // nome curto que não cabe: primeiro diminui a letra (até 9 px); só depois corta com "…"
    if (g.measureText(nomeZona).width > bw - 10) {
      const menor = Math.max(10, Math.floor(fs * (bw - 10) / g.measureText(nomeZona).width));
      g.font = g.font.replace(/\d+(\.\d+)?px/, menor + 'px');
    }
    g.fillText(cortarTexto(g, nomeZona, bw - 10), bx + 6, by + 5);

    let plantas = TIPOS_COM_PLANTAS.includes(z.tipo)
      ? (z.plantas || []).filter(t => t && nomePlanta(t).toLowerCase() !== z.nome.toLowerCase()).map(t => {
        const ruim = analise?.plantas.find(x => x.entrada === t)?.problemas.some(p => p.nivel === 'mal');
        return (ruim ? '⚠️ ' : '') + rotuloEntrada(z, t) + (z.qtd?.[t] ? ` ×${z.qtd[t]}` : '');
      })
      : [];
    if (solZonas) {
      // No modo Sol, mostra as horas de sol no lugar das plantas
      const st = solZonas[z.id];
      plantas = st && z.tipo !== 'caminho' ? [`${classeSol(st.media).icone} ${fmt(st.media, 1)} h de sol`] : [];
    }
    // No Calendário, mostra o que cada planta está fazendo no mês
    if (calendario) plantas = linhasCalendario(z, analise);
    if (plantas.length) {
      const fp = Math.max(11, fs * 0.9);
      const alt = fp * 1.3;
      const topo = by + 5 + fs * 1.5;
      const cabem = Math.max(1, Math.floor((by + bh - topo - 2) / alt));
      const colunas = plantas.length > cabem && bw > 220 ? 2 : 1;
      const larg = (bw - 12) / colunas;
      g.font = `${fp}px ${fonte}`;
      g.fillStyle = 'rgba(30,30,25,.78)';
      plantas.forEach((p, k) => {
        const col = Math.floor(k / cabem);
        if (col >= colunas) return;
        const lin = k % cabem;
        const x = bx + 6 + col * larg, y = topo + lin * alt;
        if (p && p.sb) {   // Calendário: símbolo de traço (o mesmo das grades) + texto
          desenharSimbolo(g, p.sb, x, y, fp);
          g.fillText(cortarTexto(g, p.txt, larg - 8 - fp), x + fp + 4, y);
        } else g.fillText(cortarTexto(g, solZonas || calendario ? p : '• ' + p, larg - 4), x, y);
      });
    }
    g.restore();
  }
}

function desenharReguas(g, s, X, Y, W, H) {
  const m = celsPorMetro();
  const passo = s * m < 28 ? m * 2 : m;
  g.font = '11px system-ui, sans-serif';
  g.fillStyle = corDe('suave');
  g.textAlign = 'center';
  g.textBaseline = 'bottom';
  const yTopo = Math.max(14, Y(0) - 5);
  for (let c = 0; c <= estado.cols; c += passo) g.fillText(`${fmt(metros(c), 1)} m`, X(c), yTopo);
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  const xEsq = Math.max(34, X(0) - 6);
  for (let r = 0; r <= estado.rows; r += passo) g.fillText(`${fmt(metros(r), 1)} m`, xEsq, Y(r));
  g.textAlign = 'left';
}

// ---------- Zoom e tamanho ----------
function redimensionarCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const w = areaMapa.clientWidth, h = areaMapa.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  desenhar();
}
function zoomEm(novo, x, y) {
  novo = Math.min(70, Math.max(3, novo));
  const k = novo / vista.zoom;
  vista.ox = x - (x - vista.ox) * k;
  vista.oy = y - (y - vista.oy) * k;
  vista.zoom = novo;
  atualizarZoomTxt();
  desenhar();
}
function zoomCentro(fator) {
  zoomEm(vista.zoom * fator, areaMapa.clientWidth / 2, areaMapa.clientHeight / 2);
}
function ajustar() {
  const w = areaMapa.clientWidth, h = areaMapa.clientHeight;
  // inclui as árvores e construções fora do terreno
  let k = limitesSol();
  if (modo === 'mapa' && editandoDesenho) {
    const f = Math.max(celsPorMetro() * 1.5, (k.c1 - k.c0) * 0.08);   // folga fora do terreno, para pôr árvores e construções
    k = { c0: k.c0 - f, r0: k.r0 - f, c1: k.c1 + f, r1: k.r1 + f };
  }
  const lc = k.c1 - k.c0, lr = k.r1 - k.r0;
  const barraGuia = $('barraGuia'), comBarra = modo === 'mapa' && guiaAtiva() && editandoDesenho && barraGuia.offsetHeight;
  const topo = modo === 'mapa' ? 48 + (comBarra ? barraGuia.offsetHeight + 10 : 0) : 0;   // espaço para a barra de meses (e a do passo do guia, que pode ter 2 linhas)
  const baixo = Math.max(35, ($('dica').offsetHeight || 0) + 22);   // a dica de baixo não cobre o terreno
  const alto = h - topo - baixo - 35;
  const z = Math.min((w - 90) / lc, alto / lr);
  vista.zoom = Math.min(70, Math.max(3, z));
  vista.ox = Math.round((w - lc * vista.zoom) / 2 + 15 - k.c0 * vista.zoom);
  vista.oy = Math.round(topo + 35 + (alto - lr * vista.zoom) / 2 - k.r0 * vista.zoom);
  atualizarZoomTxt();
  desenhar();
}
function atualizarZoomTxt() {
  $('zoomTxt').textContent = Math.round(vista.zoom / 14 * 100) + '%';
}

// =====================================================================
//  Mouse / toque
// =====================================================================

function posicao(ev) {
  const rect = canvas.getBoundingClientRect();
  const x = ev.clientX - rect.left, y = ev.clientY - rect.top;
  return { x, y, c: Math.floor((x - vista.ox) / vista.zoom), r: Math.floor((y - vista.oy) / vista.zoom) };
}

canvas.addEventListener('contextmenu', ev => ev.preventDefault());

// ---- Dois dedos: pinça = zoom, arrastar = mover (iPad) ----
const dedos = new Map();      // pointerId → {x, y} dos toques na tela
let gesto = null;             // pinça em andamento
let esperarSoltar = false;    // depois da pinça, ignora o dedo que ficou até ele sair
const tipoPonteiro = { atual: 'mouse' };

// Cancela o que o primeiro dedo começou (pintar, mover forma…) quando entra o segundo
function cancelarPonteiro() {
  const pt = ponteiro;
  ponteiro = null;
  canvas.classList.remove('arrastando');
  if (pt && pt.antes && (pt.alterou || pt.moveu)) { estado = JSON.parse(pt.antes); depoisDeTrocarEstado(); }
}
function iniciarGesto() {
  const [a, b] = [...dedos.values()];
  cancelarPonteiro();
  gesto = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, zoom0: vista.zoom, ox0: vista.ox, oy0: vista.oy };
}
function moverGesto() {
  const [a, b] = [...dedos.values()];
  const rect = canvas.getBoundingClientRect();
  const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
  const zoom = Math.min(70, Math.max(3, gesto.zoom0 * d / gesto.d0));
  // o ponto do terreno que estava entre os dedos continua entre os dedos
  const wx = (gesto.mx - rect.left - gesto.ox0) / gesto.zoom0, wy = (gesto.my - rect.top - gesto.oy0) / gesto.zoom0;
  const mx = (a.x + b.x) / 2 - rect.left, my = (a.y + b.y) / 2 - rect.top;
  vista.zoom = zoom; vista.ox = mx - wx * zoom; vista.oy = my - wy * zoom;
  atualizarZoomTxt();
  desenhar();
}

canvas.addEventListener('pointerdown', ev => {
  tipoPonteiro.atual = ev.pointerType;
  fecharAlturaRapida();
  fecharPaineisPorCima('esq');   // tela estreita: ferramentas e lista saem da frente; o toque continua valendo
  try { canvas.setPointerCapture(ev.pointerId); } catch { /* ponteiro já solto */ }
  if (ev.pointerType === 'touch') {
    dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (dedos.size === 2) { iniciarGesto(); return; }
    if (dedos.size > 2 || esperarSoltar) return;
  }
  const p = posicao(ev);
  cursor = p;

  // botão direito com a linha pela metade: termina a linha (sem ela, o direito move o mapa)
  if (ev.button === 2 && tracado && modo === 'mapa' && editandoDesenho) { ev.preventDefault(); terminarTracado(); desenhar(); return; }
  if (ev.button === 1 || ev.button === 2 || ferramenta === 'mao' || espaco) {
    ponteiro = { modo: 'mover', x: ev.clientX, y: ev.clientY, ox: vista.ox, oy: vista.oy };
    canvas.classList.add('arrastando');
    return;
  }
  if (ev.button !== 0) return;
  // a bússola do mapa (no desenho): clicar ou arrastar nela aponta o norte
  if (modo === 'mapa' && editandoDesenho && naBussolaMapa(p)) {   // fora do desenho, a bússola só mostra o norte
    ponteiro = { sol: true, modo: 'girarNorte', antes: JSON.stringify(estado) };
    girarNorteNoMapa(p);
    return;
  }
  if (modo === 'mapa' && editandoDesenho && FERRAMENTAS_DO_SOL.includes(ferramenta)) { solPointerDown(ev, p); return; }
  if (modo === 'mapa' && editandoDesenho && formaPointerDown(ev, p)) { desenhar(); return; }
  if (modo === 'mapa' && posicionando && !editandoDesenho) {
    const antes = JSON.stringify(estado);
    const apagar = ev.altKey || apagandoPos;
    const alterou = pintarPosicao(p.c, p.r, apagar);
    ponteiro = { modo: 'pos', ult: p, apagar, alterou, antes };
    invalidarSol();
    desenhar();
    return;
  }

  switch (ferramenta) {
    case 'selecionar': {
      const id0 = celula(p.c, p.r), id = id0 > 0 && !zonaAparece(zonaPorId(id0)) ? 0 : id0;
      // No desenho, Selecionar arrasta as áreas e escolhe várias; no planejamento, só seleciona
      if (modo === 'mapa' && editandoDesenho) { selecionarNoDesenho(ev, p); desenhar(); return; }
      if (id > 0) {
        zonaAtiva = id; abrirPainelDetalhe();
        if (modo === 'mapa') ponteiro = { modo: 'dicaMover', ini: p };   // tentou arrastar no planejamento?
      }
      else {
        zonaAtiva = null;
        ponteiro = { modo: 'mover', x: ev.clientX, y: ev.clientY, ox: vista.ox, oy: vista.oy };
      }
      atualizarPaineis();
      desenhar();
      return;
    }
    case 'pincel':
    case 'borracha': {
      // Árvores e construções ficam por cima das áreas: a borracha apaga a que estiver embaixo do clique (ao soltar);
      // a árvore, só clicando perto do tronco — embaixo da copa, a borracha continua apagando os quadrados
      const obj = ferramenta === 'borracha' && modo === 'mapa' ? objetoEm(metrosDe(p), true) : null;
      if (obj) { ponteiro = { modo: 'apagarObjeto', id: obj.id }; return; }
      if (ferramenta === 'borracha' && borrachaArea) {
        // Área inteira: apaga a área clicada de uma vez (Ctrl+Z desfaz)
        const id = celula(p.c, p.r);
        if (id > 0) ponteiro = { modo: 'apagarArea', id };
        return;
      }
      if (ferramenta === 'pincel' && !exigirZona()) return;
      const id = ferramenta === 'borracha' ? 0 : zonaAtiva;
      const antes = JSON.stringify(estado);
      const alterou = pintar(p.c, p.r, id);
      ponteiro = { modo: 'pintar', id, ult: p, alterou, antes };
      desenhar();
      return;
    }
    case 'retangulo': {
      if (!ev.altKey && !exigirZona()) return;
      const ini = limitar(p);
      ponteiro = { modo: 'ret', ini, fim: ini, apagar: ev.altKey };
      desenhar();
      return;
    }
  }
});

canvas.addEventListener('pointermove', ev => {
  if (dedos.has(ev.pointerId)) {
    dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (gesto) { if (dedos.size >= 2) moverGesto(); return; }
    if (esperarSoltar) return;
  }
  const p = posicao(ev);
  cursor = p;
  atualizarStatus(p);
  if (!ponteiro) { cursorForma(p); desenhar(); return; }
  if (ponteiro.modo === 'apagarObjeto') { if (objetoEm(metrosDe(p), true)?.id !== ponteiro.id) ponteiro.saiu = true; return; }
  if (['moverZona', 'redim', 'novaForma', 'marquee'].includes(ponteiro.modo)) { formaPointerMove(p); desenhar(); return; }

  if (ponteiro.modo === 'mover') {
    vista.ox = ponteiro.ox + (ev.clientX - ponteiro.x);
    vista.oy = ponteiro.oy + (ev.clientY - ponteiro.y);
  } else if (ponteiro.modo === 'pos') {
    linha(ponteiro.ult.c, ponteiro.ult.r, p.c, p.r, (c, r) => { if (pintarPosicao(c, r, ponteiro.apagar)) ponteiro.alterou = true; });
    ponteiro.ult = p;
    invalidarSol();
  } else if (ponteiro.sol) {
    solPointerMove(p);
  } else if (ponteiro.modo === 'pintar') {
    linha(ponteiro.ult.c, ponteiro.ult.r, p.c, p.r, (c, r) => {
      if (pintar(c, r, ponteiro.id)) ponteiro.alterou = true;
    });
    ponteiro.ult = p;
  } else if (ponteiro.modo === 'ret') {
    ponteiro.fim = limitar(p);
  } else if (ponteiro.modo === 'dicaMover') {
    if (!ponteiro.avisou && Math.abs(p.c - ponteiro.ini.c) + Math.abs(p.r - ponteiro.ini.r) >= 2) {
      ponteiro.avisou = true;
      avisar(`Para mover canteiros, ${TXT.clique.toLowerCase()} em “✏️ Editar desenho” (no alto do painel da esquerda).`);
    }
    return;
  }
  desenhar();
});

function soltar() {
  if (!ponteiro) return;
  const pt = ponteiro;
  ponteiro = null;
  canvas.classList.remove('arrastando');
  if (['moverZona', 'redim', 'novaForma', 'marquee', 'pontoLinha'].includes(pt.modo)) {
    formaSoltar(pt);
  } else if (pt.modo === 'pos') {
    if (pt.alterou) { registrar(pt.antes); mudou(); }
  } else if (pt.sol) {
    solSoltar(pt);
  } else if (pt.modo === 'apagarObjeto') {
    if (objetoPorId(pt.id) && !pt.saiu) { objetoAtivo = pt.id; excluirObjeto(); }
  } else if (pt.modo === 'apagarArea') {
    if (zonaPorId(pt.id)) { limparSelecaoExtra(); zonaAtiva = pt.id; objetoAtivo = null; deletarZona(); }
  } else if (pt.modo === 'pintar') {
    if (pt.alterou) { registrar(pt.antes); mudou(); }
  } else if (pt.modo === 'ret') {
    const antes = JSON.stringify(estado);
    if (aplicarRetangulo(pt.ini, pt.fim, pt.apagar ? 0 : zonaAtiva)) { registrar(antes); mudou(); }
  }
  desenhar();
}
function fimDoDedo(ev) {
  if (dedos.has(ev.pointerId)) {
    dedos.delete(ev.pointerId);
    if (gesto) { if (dedos.size < 2) { gesto = null; esperarSoltar = dedos.size > 0; } return; }
    if (esperarSoltar) { if (!dedos.size) esperarSoltar = false; return; }
  }
  soltar();
}
canvas.addEventListener('pointerup', fimDoDedo);
canvas.addEventListener('pointercancel', ev => { if (ponteiro?.modo === 'apagarObjeto') ponteiro.saiu = true; fimDoDedo(ev); });
canvas.addEventListener('pointerleave', () => {
  if (ponteiro) return;
  cursor = null;
  $('stPos').textContent = TXT.mapaVazio;
  $('stZona').textContent = '';
  desenhar();
});

canvas.addEventListener('wheel', ev => {
  ev.preventDefault();
  const p = posicao(ev);
  const fator = Math.pow(1.0015, -ev.deltaY);
  zoomEm(vista.zoom * fator, p.x, p.y);
}, { passive: false });

function atualizarStatus(p) {
  if (!dentro(p.c, p.r)) {
    $('stPos').textContent = 'Fora do terreno';
    $('stZona').textContent = '';
    return;
  }
  $('stPos').textContent =
    `Quadrado a ${fmt(metros(p.c))} m da esquerda e ${fmt(metros(p.r))} m do topo`;
  const z = zonaPorId(celula(p.c, p.r));
  $('stZona').textContent = (z ? `· ${z.nome} ` : '· vazio ') + (modo === 'mapa' && mostrarSol ? statusSol(p) : '');
}

// =====================================================================
//  Teclado
// =====================================================================

document.addEventListener('keydown', ev => {
  if (ev.target.matches?.('input, textarea, select')) return;
  const tecla = ev.key.toLowerCase();
  const mod = ev.ctrlKey || ev.metaKey;
  const planoAberto = !$('modalPlano').classList.contains('oculto');
  if (mod && tecla === 'z' && !ev.shiftKey && tracado) { ev.preventDefault(); desfazerPontoTracado(); return; }
  if (mod && tecla === 'z') { ev.preventDefault(); if (!planoAberto) ev.shiftKey ? refazer() : desfazer(); return; }
  if (mod && tecla === 'y') { ev.preventDefault(); if (!planoAberto) refazer(); return; }
  if (mod || modo === 'plantas' || modo === 'diario' || modo === 'minhas' || modo === 'estufa') return;
  if (ev.code === 'Space') {
    ev.preventDefault();
    if (!espaco) { espaco = true; canvas.classList.add('mover'); desenhar(); }
    return;
  }
  if (tecla === '+' || tecla === '=') { zoomCentro(1.2); return; }
  if (tecla === '-') { zoomCentro(1 / 1.2); return; }
  if (tecla === '0') { ajustar(); return; }
  // Linha sendo desenhada: Enter termina, Esc cancela, Backspace desfaz o último ponto
  if (tracado && modo === 'mapa' && editandoDesenho) {
    if (tecla === 'enter') { terminarTracado(); return; }
    if (tecla === 'escape') { cancelarTracado(); return; }
    if (tecla === 'backspace' || tecla === 'delete') { ev.preventDefault(); desfazerPontoTracado(); return; }
  }
  if (tecla === 'escape' && posicionando) { posicionando = null; atualizarPaineis(); desenhar(); return; }
  if (tecla === 'escape' && ponteiro) { ponteiro = null; desenhar(); return; }
  if (tecla === 'escape' && zonasExtras.size) { limparSelecaoExtra(); atualizarPaineis(); desenhar(); return; }
  if (tecla === 'escape' && (zonaAtiva || objetoAtivo) && modo === 'mapa' && editandoDesenho) { zonaAtiva = null; objetoAtivo = null; atualizarPaineis(); desenhar(); return; }
  if ((tecla === 'delete' || tecla === 'backspace') && modo === 'mapa' && editandoDesenho && objetoAtivo) { ev.preventDefault(); excluirObjeto(); return; }
  if ((tecla === 'delete' || tecla === 'backspace') && modo === 'mapa' && zonaAtiva) { ev.preventDefault(); deletarZona(); return; }
  if (modo === 'mapa' && (tecla === 'arrowleft' || tecla === 'arrowright')) { escolherMes(mesSol + (tecla === 'arrowleft' ? -1 : 1)); return; }
  const f = ferramentasAtuais().find(f => f.tecla && f.tecla.toLowerCase() === tecla);
  if (f) { if (f.tipo) tipoNovaForma = f.tipo; escolherFerramenta(f.id); }
});
document.addEventListener('keyup', ev => {
  if (ev.code === 'Space') { espaco = false; canvas.classList.remove('mover'); desenhar(); }
});

// =====================================================================
//  Painéis
// =====================================================================

// Liga/desliga as ferramentas de desenho da aba Horta
function alternarDesenho(ligar) {
  editandoDesenho = ligar;
  definindoNorte = false;
  fecharAlturaRapida();
  tracado = null;
  limparSelecaoExtra();
  ferramenta = ligar ? 'forma' : 'selecionar';
  if (ligar && vistaCal === 'ano') vistaCal = 'mes';
  if (!ligar) objetoAtivo = null;
  montarFerramentas();
  aplicarVisibilidadeModo();
  atualizarPaineis();
  ajustar();   // desenhando, aparece a folga fora do terreno
}
// "Falta o norte": o norte se define no desenho, na bússola grande do centro
function irParaNorte() {
  if (guiaAtiva() && editandoDesenho) { if (etapaGuia().id !== 'norte') irParaEtapa(ETAPAS_GUIA.length - 1); return; }   // no guia, o norte é na bússola do mapa
  definirNorte();   // fora do guia: o desenho com a bússola grande no centro
}
function atualizarBotaoDesenho() {
  $('btnEditarDesenho').innerHTML = editandoDesenho ? '✓ Terminar desenho' : '✏️ Editar desenho';
  $('notaDesenho').textContent = editandoDesenho
    ? `Desenhe canteiros, caminhos, muros, árvores, construções e a sombra que não está no desenho. O norte fica na bússola do mapa; as medidas do terreno, no menu ☰. Ao acabar, ${TXT.clique.toLowerCase()} em “✓ Terminar desenho”.`
    : '';
}

function ferramentasAtuais() {
  return modo === 'plantas' || modo === 'diario' || modo === 'minhas' || modo === 'estufa' ? [] : editandoDesenho ? ferramentasDoDesenho() : FERRAMENTAS_CAL;
}

// Mostra só os elementos marcados com data-modo do modo atual
function aplicarVisibilidadeModo() {
  document.body.className = 'modo-' + modo + (modo === 'mapa' && editandoDesenho ? ' editando' : '') +
    (modo === 'mapa' && editandoDesenho && guiaAtiva() ? ` guiado guia-${etapaGuia().id}` : '');   // desenho guiado: só o passo da vez
  if (typeof aplicarPaineis === 'function' && $('abaEsq')) aplicarPaineis();   // mantém painéis recolhidos
  document.querySelectorAll('[data-modo]').forEach(el => {
    el.classList.toggle('fora-do-modo', !el.dataset.modo.split(' ').includes(modo));
  });
  // Calendário em "Ano inteiro" troca o mapa pela linha do tempo
  const verAno = modo === 'mapa' && vistaCal === 'ano';
  $('areaAno').classList.toggle('oculto', !verAno);
  $('areaMapa').classList.toggle('oculto', verAno);
  $('stPos').classList.toggle('oculto', verAno); $('stZona').classList.toggle('oculto', verAno);
}

function montarFerramentas() {
  const box = $('ferramentas');
  box.innerHTML = '';
  // Com uma ferramenta só (planejando: Selecionar), a seção não ajuda em nada — fica escondida
  // só Selecionar (ou nada) não ajuda: a seção some. Uma ferramenta de desenho sozinha (desenho guiado) fica, com os jeitos de desenhar
  const fsAtuais = ferramentasAtuais();
  $('secFerramentas').classList.toggle('so-uma', !fsAtuais.length || (fsAtuais.length === 1 && fsAtuais[0].id === 'selecionar'));
  for (const f of ferramentasAtuais()) {
    const b = document.createElement('button');
    b.dataset.f = f.id;
    if (f.tipo) b.dataset.tipo = f.tipo;
    b.title = f.tecla ? `${f.nome} (${f.tecla})` : f.nome;
    b.innerHTML = `<span>${f.icone}</span><span>${f.nome}</span>${f.tecla ? `<span class="tecla">${f.tecla}</span>` : ''}`;
    b.onclick = () => { if (f.tipo) tipoNovaForma = f.tipo; escolherFerramenta(f.id); };
    box.appendChild(b);
  }
  document.querySelectorAll('#tamPincel button').forEach(b => {
    b.onclick = () => {
      if (b.dataset.t === 'area') borrachaArea = true;
      else { tamPincel = Number(b.dataset.t); borrachaArea = false; }
      atualizarFerramentas(); desenhar();
    };
  });
}

function escolherFerramenta(id) {
  ferramenta = id;
  fecharAlturaRapida();
  tracado = null;   // linha pela metade não continua noutra ferramenta
  atualizarFerramentas();
  desenhar();
}

function atualizarFerramentas() {
  document.querySelectorAll('#ferramentas button').forEach(b => b.classList.toggle('ativa',
    b.dataset.f === ferramenta && (!b.dataset.tipo || b.dataset.tipo === tipoNovaForma)));
  const areaInteira = ferramenta === 'borracha' && borrachaArea;
  document.querySelectorAll('#tamPincel button').forEach(b => {
    if (b.dataset.t === 'area') { b.classList.toggle('oculto', ferramenta !== 'borracha'); b.classList.toggle('ativa', areaInteira); }
    else b.classList.toggle('ativa', !areaInteira && Number(b.dataset.t) === tamPincel);
  });
  $('linhaPincel').classList.toggle('oculto', !FERRAMENTAS_COM_PINCEL.includes(ferramenta));
  $('rotuloPincel').textContent = ['borracha', 'limparSombra'].includes(ferramenta) ? 'Tamanho da borracha' : 'Tamanho do pincel';
  const zp = zonaPorId(zonaAtiva);
  $('pincelArea').classList.toggle('oculto', ferramenta !== 'pincel');
  if (ferramenta === 'pincel' && document.activeElement !== $('pincelArea').querySelector('select')) {
    $('pincelArea').innerHTML = `<label>Pintando com <select data-pincel-area>
      <option value="" ${zp ? '' : 'selected'} disabled>escolha a área…</option>
      ${estado.zonas.map(z => `<option value="${z.id}" ${z.id === zonaAtiva ? 'selected' : ''}>${escapar(TIPOS[z.tipo]?.icone || '')} ${escapar(z.nome)}</option>`).join('')}
    </select></label>`;
  }
  canvas.className = 'f-' + ferramenta;
  canvas.style.cursor = '';
  atualizarPainelFormas();
  if (bussolaNoCentro()) {
    $('dica').innerHTML = 'Arraste na bússola do meio do mapa até o lado onde fica o norte.';
    return;
  }
  const f = ferramentasAtuais().find(f => f.id === ferramenta) || ferramentasAtuais()[0];
  if (!f) return;
  const z = zonaPorId(zonaAtiva);
  const vizinhos = modo === 'mapa' && !editandoDesenho && z && TIPOS_PLANTAVEIS.includes(z.tipo) && (analiseHorta().viz[z.id] || new Set()).size
    ? '<span style="color:var(--terracota)">Tracejado laranja</span>: os canteiros vizinhos, que contam para as companheiras' : '';
  // Aba Horta fora do desenho: sem dica fixa embaixo; só a explicação do tracejado laranja, quando ele aparece
  if (modo === 'mapa' && !editandoDesenho) $('dica').innerHTML = vizinhos;
  else $('dica').innerHTML = (f.id === 'forma' ? dicaForma() : f.dica).replace('{zona}', z ? escapar(z.nome) : '(escolha uma área)') +
    (TOQUE ? ' <span style="opacity:.6">· dois dedos: mover e zoom</span>' : ' <span style="opacity:.6">· Espaço + arrastar: mover</span>');
  // Posicionando uma planta dentro do canteiro
  if (modo === 'mapa' && typeof posicionando !== 'undefined' && posicionando) {
    const zp = zonaPorId(posicionando.zona);
    $('dica').innerHTML = `📍 Pinte onde fica <b>${escapar(rotuloEntrada(zp, posicionando.entrada))}</b> · ${TOQUE ? '🧽 apaga · “✓ Concluir” termina' : 'Alt + arrastar apaga · Esc termina'}`;
    $('linhaPincel').classList.remove('oculto');
    canvas.className = 'f-pincel';
  }
}

// Ordem alfabética "natural" (Canteiro 2 antes de Canteiro 10)
const ordemNome = (a, b) => a.nome.localeCompare(b.nome, 'pt', { numeric: true, sensitivity: 'base' });
const grupoPorId = id => estado.grupos.find(g => g.id === id);

// Apaga a área selecionada (dá para desfazer com Ctrl+Z)
// Áreas com plantas: pergunta antes de apagar (sem plantas, apaga direto: Ctrl+Z traz de volta)
const temPlantas = id => (zonaPorId(id)?.plantas || []).length > 0;
async function confirmarApagar(ids) {
  const comPlantas = ids.filter(temPlantas).map(id => zonaPorId(id).nome);
  if (!comPlantas.length) return true;
  return perguntar({ titulo: ids.length > 1 ? `Apagar as ${ids.length} áreas?` : `Apagar “${comPlantas[0]}”?`,
    texto: `${comPlantas.length > 1 ? 'Estas áreas têm' : (ids.length > 1 ? `“${escapar(comPlantas[0])}” tem` : 'Ela tem')} plantas no plano${comPlantas.length > 1 ? `: ${comPlantas.map(escapar).join(', ')}` : ''}. Dá para desfazer com Ctrl+Z.`,
    ok: 'Apagar', perigo: true });
}
let zonaAntesDeApagar = null;   // depois de desfazer um "apagar", ela volta selecionada
// Sem plantas, apaga na hora; com plantas, só depois de a pessoa confirmar (aí devolve a promessa)
function deletarZona() {
  const sel = zonasSelecionadas(), ids = sel.length > 1 ? sel : [zonaAtiva].filter(Boolean);
  if (ids.some(temPlantas)) return confirmarApagar(ids).then(ok => { if (ok) apagarZonasAgora(ids); else { atualizarPaineis(); desenhar(); } });
  apagarZonasAgora(ids);
}
// Apaga estas áreas (as que foram confirmadas, mesmo que a seleção tenha mudado durante a pergunta)
function apagarZonasAgora(ids) {
  const sel = ids.filter(id => zonaPorId(id));
  if (!sel.length) return;
  zonaAntesDeApagar = sel[0];
  if (sel.length > 1) {
    registrar();
    const fora = new Set(sel);
    estado.celulas = estado.celulas.map(id => fora.has(id) ? 0 : id);
    estado.zonas = estado.zonas.filter(x => !fora.has(x.id));
    zonaAtiva = null; limparSelecaoExtra();
    mudou();
    avisarOk(`${sel.length} áreas apagadas. Ctrl+Z (ou ↶ Desfazer) traz de volta.`);
    return;
  }
  const z = zonaPorId(sel[0]);
  registrar();
  estado.celulas = estado.celulas.map(id => id === z.id ? 0 : id);
  estado.zonas = estado.zonas.filter(x => x !== z);
  zonaAtiva = null; limparSelecaoExtra();
  mudou();
  avisarOk(`“${z.nome}” apagada. Ctrl+Z (ou ↶ Desfazer) traz de volta.`);
}

// Pergunta o nome e cria uma categoria; devolve o id (ou null)
async function criarGrupo() {
  const nome = ((await perguntar({ titulo: 'Novo grupo', texto: 'Junta áreas na lista (ex.: Horta da frente, Frutíferas). Depois arraste as áreas para ele.', ok: 'Criar', campo: { placeholder: 'Nome do grupo' } })) || '').trim();
  if (!nome) return null;
  registrar();
  const id = estado.proximoGrupoId++;
  estado.grupos.push({ id, nome, fechado: false });
  return id;
}

// O que foi arrastado na lista: "z:3" (área) ou "o:2" (árvore/construção)
function itemArrastado(ev) {
  const [k, id] = String(ev.dataTransfer.getData('text/plain')).split(':');
  return k === 'z' ? zonaPorId(Number(id)) : k === 'o' ? objetoPorId(Number(id)) : null;
}
// Põe o item arrastado no grupo (null = Sem grupo)
function soltarNoGrupo(ev, grupoId) {
  ev.preventDefault();
  const item = itemArrastado(ev);
  if (!item || (grupoPorId(item.grupo) ? item.grupo : null) === grupoId) return;
  registrar(); item.grupo = grupoId; mudou();
  const g = grupoPorId(grupoId);
  avisarOk(`“${item.nome}” ${g ? `no grupo “${g.nome}”` : 'em “Sem grupo”'}.`);
}
// Liga um <li> da lista como alvo de soltar
function alvoDeSoltar(li, grupoId) {
  li.ondragover = ev => { ev.preventDefault(); li.classList.add('alvo'); };
  li.ondragleave = () => li.classList.remove('alvo');
  li.ondrop = ev => { li.classList.remove('alvo'); soltarNoGrupo(ev, grupoId); };
}
const grupoValido = item => (grupoPorId(item.grupo) ? item.grupo : null);

// Lápis da lista: abre o desenho com a área selecionada (nome, tipo, cor e tamanho ficam à esquerda)
function editarAreaNoDesenho(z) {
  if (modo !== 'mapa') trocarModo('mapa');
  if (!editandoDesenho) alternarDesenho(true);
  if (z.oculto) alternarOculto(z, false);
  limparSelecaoExtra(); zonaAtiva = z.id; objetoAtivo = null;
  if (ferramenta === 'borracha') escolherFerramenta('selecionar');
  atualizarPaineis(); desenhar();
}
function itemZona(z, cont, lado, num) {
  const li = document.createElement('li');
  li.classList.toggle('ativa', z.id === zonaAtiva || (editandoDesenho && zonasExtras.has(z.id)));
  li.draggable = true;
  const area = (cont[z.id] || 0) * lado * lado;
  const medida = z.tipo === 'muro' ? `${fmt(area / metros(1), 1)} m` : `${fmt(area, 1)} m²`;
  const s = situacaoEspaco(z.id);
  li.innerHTML = `<span class="num">${num}.</span><span class="nome">${escapar(z.nome)}</span>` +
    (s ? `<span class="sit" title="Em ${MESES[mesSol].toLowerCase()}: ${s.nome}">${SVG_SITUACAO[s.tipo]}</span>` : '') +
    botaoOlho(z.oculto) +
    `<button class="editar" data-acao="editar" title="Editar o desenho da área" aria-label="Editar">${SVG_EDITAR}</button>` +
    `<button class="lixo" title="Apagar área${TOQUE ? '' : ' (Del)'}" aria-label="Apagar">${SVG_LIXO}</button>`;
  li.classList.toggle('escondida', !!z.oculto);
  li.title = `${z.nome} · ${medida} — arraste para outro grupo`;
  li.onclick = ev => {
    if (ev.target.closest('.olho')) { alternarOculto(z, false); return; }
    if (ev.target.closest('[data-acao="editar"]')) { editarAreaNoDesenho(z); return; }
    if (editandoDesenho && (ev.ctrlKey || ev.metaKey || ev.shiftKey) && !ev.target.closest('.lixo')) { alternarNaSelecao(z.id); desenhar(); return; }
    limparSelecaoExtra();
    zonaAtiva = z.id;
    objetoAtivo = null;
    if (ev.target.closest('.lixo')) { deletarZona(); return; }
    if (editandoDesenho && ferramenta === 'borracha') escolherFerramenta('selecionar');
    atualizarPaineis();
    desenhar();
  };
  li.ondragstart = ev => { ev.dataTransfer.setData('text/plain', 'z:' + z.id); ev.dataTransfer.effectAllowed = 'move'; };
  alvoDeSoltar(li, grupoValido(z));   // soltar em cima de uma área: vai para o grupo dela
  return li;
}

// Árvore ou construção na lista: tocar abre o desenho com ela selecionada
function itemObjeto(o, num) {
  const li = document.createElement('li');
  li.className = 'item-objeto';
  li.draggable = true;
  const afeta = objetoSombreiaHorta(o);
  li.innerHTML = `<span class="num">${num}.</span><span class="nome">${escapar(o.nome)}</span>` +
    botaoOlho(o.oculto) +
    `<button class="editar" data-acao="editar" title="Editar" aria-label="Editar">${SVG_EDITAR}</button>` +
    `<button class="lixo" title="Apagar" aria-label="Apagar">${SVG_LIXO}</button>`;
  li.classList.toggle('escondida', !!o.oculto);
  li.title = `${o.nome} · ${fmt(o.altura, 1)} m de altura. ${TXT_AFETA[afeta]} Arraste para outro grupo.`;
  li.onclick = ev => {
    if (ev.target.closest('.olho')) { alternarOculto(o, true); return; }
    if (ev.target.closest('.lixo')) { objetoAtivo = o.id; excluirObjeto(); avisarOk(`“${o.nome}” apagada. Ctrl+Z (ou ↶ Desfazer) traz de volta.`); return; }
    if (modo !== 'mapa') trocarModo('mapa');
    if (!editandoDesenho) alternarDesenho(true);   // árvores e construções se mexem no desenho
    if (o.oculto) alternarOculto(o, true);
    selecionarObjeto(o.id);
  };
  li.ondragstart = ev => { ev.dataTransfer.setData('text/plain', 'o:' + o.id); ev.dataTransfer.effectAllowed = 'move'; };
  alvoDeSoltar(li, grupoValido(o));
  return li;
}

// Cabeçalho de grupo: clicar abre/fecha; ✏️ renomeia; 🗑 apaga (o conteúdo vai para "Sem grupo")
let semGrupoFechado = false;
// Linha "Vazios": um chip por grupo sem nada (soltar uma área nele põe a área no grupo; × apaga o grupo)
function linhaGruposVazios(grupos) {
  const li = document.createElement('li');
  li.className = 'grupos-vazios';
  li.innerHTML = '<span class="rot">Grupos vazios:</span>' + grupos.map(g =>
    `<span class="chip-grupo" data-grupo="${g.id}" title="${TOQUE ? 'Grupo vazio' : 'Grupo vazio: arraste uma área para cá'}"><span class="ic-grupo">${SVG_GRUPO[g.tipoAuto] || SVG_GRUPO.pasta}</span>${escapar(g.nome)}` +
    `<button class="acao" data-apagar-grupo="${g.id}" title="Apagar este grupo vazio" aria-label="Apagar o grupo vazio ${escapar(g.nome)}">×</button></span>`).join('');
  li.querySelectorAll('.chip-grupo').forEach(ch => alvoDeSoltar(ch, Number(ch.dataset.grupo)));
  li.onclick = ev => {
    const b = ev.target.closest('[data-apagar-grupo]');
    if (!b) return;
    const g = grupoPorId(Number(b.dataset.apagarGrupo));
    if (!g) return;
    registrar(); estado.grupos = estado.grupos.filter(x => x !== g); mudou();
    avisarOk(`Grupo “${g.nome}” apagado. (↶ desfaz)`);
  };
  return li;
}

function cabecalhoGrupo(g, n, membros = []) {
  const li = document.createElement('li');
  const fechado = g ? g.fechado : semGrupoFechado;
  li.className = 'grupo-zonas' + (fechado ? ' fechado' : '') + (g ? '' : ' sem-grupo');
  li.title = fechado ? 'Clique para abrir o grupo' : 'Clique para fechar o grupo';
  li.innerHTML = `<span class="ic-grupo">${SVG_GRUPO[g?.tipoAuto] || SVG_GRUPO.pasta}</span>` +
    `<span class="nome">${g ? escapar(g.nome) : 'Sem grupo'}</span>` +
    (g ? `<button class="acao" data-acao="renomear" title="Renomear grupo" aria-label="Renomear grupo">${SVG_EDITAR}</button>` +
      `<button class="acao" data-acao="apagar" title="Apagar grupo (o que está nele vai para “Sem grupo”)" aria-label="Apagar grupo">${SVG_LIXO}</button>` : '') +
    botaoOlho(membros.length && membros.every(x => x.oculto), ' tudo deste grupo') +
    `<span class="conta">${n}</span>`;
  li.classList.toggle('escondida', membros.length > 0 && membros.every(x => x.oculto));
  li.onclick = ev => {
    if (ev.target.closest('[data-acao="olho"]')) { alternarOcultoGrupo(membros); return; }
    if (!g) { semGrupoFechado = !semGrupoFechado; atualizarListaZonas(); return; }
    const acao = ev.target.closest('[data-acao]')?.dataset.acao;
    if (acao === 'renomear') {
      perguntar({ titulo: 'Renomear grupo', ok: 'Renomear', campo: { valor: g.nome } }).then(v => {
        const nome = (v || '').trim();
        if (!nome) return;
        registrar(); g.nome = nome; mudou();
      });
    } else if (acao === 'apagar') {
      registrar();
      estado.grupos = estado.grupos.filter(x => x !== g);
      for (const z of estado.zonas) if (z.grupo === g.id) z.grupo = null;
      for (const o of estado.objetos) if (o.grupo === g.id) o.grupo = null;
      mudou();
      avisarOk(`Grupo “${g.nome}” apagado. O que estava nele foi para “Sem grupo”. (↶ desfaz)`);
    } else {
      g.fechado = !g.fechado;
      salvar();
      atualizarListaZonas();
    }
  };
  alvoDeSoltar(li, g ? g.id : null);
  return li;
}

function atualizarListaZonas() {
  const ul = $('listaZonas');
  ul.innerHTML = '';
  if (!estado.zonas.length && !estado.objetos.length) {
    ul.insertAdjacentHTML('beforeend', `<li class="vazio-lista">Nenhuma área ainda. ${editandoDesenho ? 'Arraste no terreno para desenhar.' : `${TXT.clique} em <b>✏️ Editar desenho</b> e arraste no terreno.`}</li>`);
  }
  const cont = contarCelulas();
  const lado = estado.tamanhoCelulaCm / 100;
  let num = 0;   // número de cada item, contado dentro do grupo
  const membrosDe = gid => [...estado.zonas.filter(z => grupoValido(z) === gid), ...estado.objetos.filter(o => grupoValido(o) === gid)];
  const itensDe = gid => (num = 0, [
    ...estado.zonas.filter(z => grupoValido(z) === gid).sort(ordemNome).map(z => () => itemZona(z, cont, lado, ++num)),
    ...estado.objetos.filter(o => grupoValido(o) === gid).sort(ordemNome).map(o => () => itemObjeto(o, ++num)),
  ]);
  // Grupos com algo, na ordem em que existem
  const vazios = [];
  for (const g of estado.grupos) {
    const itens = itensDe(g.id);
    if (!itens.length) { vazios.push(g); continue; }
    ul.appendChild(cabecalhoGrupo(g, itens.length, membrosDe(g.id)));
    if (!g.fechado) itens.forEach(f => ul.appendChild(f()));
  }
  // "Sem grupo": só aparece quando tem algo
  const sem = itensDe(null);
  if (sem.length) {
    ul.appendChild(cabecalhoGrupo(null, sem.length, membrosDe(null)));
    if (!semGrupoFechado) sem.forEach(f => ul.appendChild(f()));
  }
  // Embaixo da lista: há algo escondido pelo olho? "Mostrar tudo"
  const nEsc = estado.zonas.filter(z => z.oculto).length + estado.objetos.filter(o => o.oculto).length;
  if (nEsc) {
    const li = document.createElement('li');
    li.className = 'aviso-escondidas';
    li.innerHTML = `${SVG_OLHO_RISCADO}<span>${nEsc} ${nEsc === 1 ? 'escondida' : 'escondidas'} no mapa</span><button class="link">Mostrar tudo</button>`;
    li.querySelector('button').onclick = mostrarTudo;
    ul.appendChild(li);
  }
  // os grupos vazios juntos numa linha só, no fim
  if (vazios.length) ul.appendChild(linhaGruposVazios(vazios));
}

let formZonaId = null;   // qual área o formulário está mostrando
let formDesenho = false; // e se estava desenhando (ao ligar/desligar o desenho, a edição abre/fecha)
function htmlCoresArea(z) {
  return coresDoTipo(z.tipo).map(c => `<button type="button" class="bolinha ${z.cor === c.cor ? 'on' : ''}" data-cor="${c.cor}"
    style="background:${c.cor}" title="${c.nome}" aria-label="Cor ${c.nome}" aria-pressed="${z.cor === c.cor}"></button>`).join('');
}
function atualizarFormZona() {
  const z = zonaPorId(zonaAtiva);
  $('secZona').classList.toggle('oculto', !z);
  const sel = zonasSelecionadas();
  // painel da esquerda, no desenho: nome, tipo, cor, grupo, tamanho, duplicar e apagar
  $('secAreaDesenho').classList.toggle('oculto', !(editandoDesenho && (z || sel.length > 1)));
  $('zDetalhes').classList.toggle('oculto', sel.length > 1);
  $('zMulti').classList.toggle('oculto', sel.length < 2);
  $('formZona').classList.toggle('multi', sel.length > 1);
  if (sel.length > 1) {
    $('zMulti').innerHTML = `<div class="z-multi-titulo"><b>${sel.length} áreas selecionadas</b></div>
      <div class="nota">${sel.map(id => escapar(zonaPorId(id).nome)).join(', ')}</div>
      <div class="nota">Arraste uma delas para mover todas juntas. ${TOQUE ? '' : 'Esc tira a seleção.'}</div>
      <label class="mover-grupo">Mover para o grupo <select data-multi-grupo>
        <option value="" selected disabled>escolha…</option>
        <option value="0">Sem grupo</option>
        ${estado.grupos.map(g => `<option value="${g.id}">${escapar(g.nome)}</option>`).join('')}
        <option value="__nova">＋ Novo grupo…</option></select></label>
      <div class="grade2"><button data-multi="limpar">Só “${escapar(z?.nome || '')}”</button><button class="perigo" data-multi="deletar">🗑 Apagar as ${sel.length}</button></div>`;
  }
  renderAnoZona(z);
  atualizarMedidasExatas();
  $('semZona').classList.toggle('oculto', !!z);
  $('formZona').classList.toggle('oculto', !z);
  if (!z) { formZonaId = null; return; }
  // Trocou de área: tira o foco do campo antigo e atualiza todos os campos
  // (senão um campo que ficou com foco continua mostrando a área anterior)
  if (formZonaId !== z.id || formDesenho !== editandoDesenho) {
    if ($('secZona').contains(document.activeElement) || $('secAreaDesenho').contains(document.activeElement)) document.activeElement.blur();
    formZonaId = z.id; formDesenho = editandoDesenho;
  }
  const ativo = document.activeElement;
  if (ativo !== $('zNome')) $('zNome').value = z.nome;
  if (ativo !== $('zTipo')) $('zTipo').value = z.tipo;
  $('zCor').innerHTML = htmlCoresArea(z);
  $('zGrupo').innerHTML = `<option value="">Sem grupo</option>` +
    estado.grupos.filter(g => !g.tipoAuto || g.tipoAuto === z.tipo || g.id === z.grupo)
      .map(g => `<option value="${g.id}">${escapar(g.nome)}</option>`).join('') +
    `<option value="__nova">＋ Novo grupo…</option>`;
  $('zGrupo').value = grupoPorId(z.grupo) ? String(z.grupo) : '';
  renderPlantio(z);
  if (ativo !== $('zAltura')) $('zAltura').value = z.altura || 0;
  $('zMaterialLinha').classList.toggle('oculto', z.tipo !== 'muro');
  if (ativo !== $('zMaterial')) $('zMaterial').value = z.material || 'solido';
  $('zAlturaLinha').classList.toggle('oculto', !fazSombra(z));
  const md = medidasDaZona(z.id);
  renderTituloZona(z, md);
  $('zLimpar').classList.toggle('oculto', !TIPOS_PLANTAVEIS.includes(z.tipo) || !(z.plantas || []).length);
  $('zMedidas').innerHTML = md.quadrados && z.tipo === 'muro'
    ? `Comprimento: <b>${fmt(md.quadrados * metros(1), 1)} m</b> (${md.quadrados} quadrados)`
    : md.quadrados
    ? `Área: <b>${fmt(md.area, 1)} m²</b> (${md.quadrados} quadrados)<br>Tamanho: <b>${fmt(md.largura, 1)} m × ${fmt(md.altura, 1)} m</b>`
    : 'Ainda não foi desenhada no mapa. Use o <b>Retângulo</b> ou o <b>Pincel</b>.';
}

// Nome e área no topo do painel, com "✏️ editar" enquanto a edição está fechada
function renderTituloZona(z, md = medidasDaZona(z.id)) {
  $('zTitulo').innerHTML = `<span>${escapar(TIPOS[z.tipo]?.icone || '')} <b>${escapar(z.nome || 'Sem nome')}</b>` +
    `${md.quadrados ? ` · ${z.tipo === 'muro' ? `${fmt(md.quadrados * metros(1), 1)} m` : `${fmt(md.area, 1)} m²`}` : ''}</span>` +
    (editandoDesenho ? '' : '<button class="editar" data-editar-area title="Mudar nome, tipo, cor, grupo e tamanho (no desenho)">✏️ editar</button>');
}

function atualizarTerreno() {
  const ativo = document.activeElement;
  if (ativo !== $('tLarg')) $('tLarg').value = metros(estado.cols);
  if (ativo !== $('tComp')) $('tComp').value = metros(estado.rows);
  $('tInfo').innerHTML = `Cada quadrado = ${estado.tamanhoCelulaCm} cm × ${estado.tamanhoCelulaCm} cm. ` +
    `Área total: <b>${fmt(metros(estado.cols) * metros(estado.rows), 1)} m²</b> ` +
    `(${estado.cols} × ${estado.rows} quadrados).`;
  if (document.activeElement !== $('nomeHorta')) $('nomeHorta').value = estado.nome;
  document.title = estado.nome || 'Minha Horta';
}

function atualizarPaineis() {
  atualizarListaZonas();
  atualizarFormZona();
  atualizarTerreno();
  atualizarFerramentas();
  atualizarBotaoDesenho();
  atualizarPaineisSol();
  atualizarPaineisPlantas();
  renderCalendario();
  renderDiario();
  renderMinhas();
  atualizarArquivo();
  renderPerfil();
  renderGuia();
}

// Áreas que ficam (em parte) fora de um terreno menor (pura): ids, sem repetir
function areasCortadas(celulas, cols, rows, nc, nr) {
  const ids = new Set();
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const v = celulas[r * cols + c];
    if (v > 0 && (c >= nc || r >= nr)) ids.add(v);
  }
  return [...ids];
}

// Liga um campo de texto ao estado, com um único "desfazer" por edição
function ligarCampo(el, aplicar) {
  let antes;
  el.addEventListener('focus', () => { antes = JSON.stringify(estado); });
  el.addEventListener('input', () => {
    if (antes === undefined) antes = JSON.stringify(estado);
    aplicar(el.value);
    invalidarSol();
    salvar();
    atualizarListaZonas();
    atualizarFormZona();
    atualizarFerramentas();
    atualizarTerreno();
    atualizarPaineisSol();
    desenhar();
  });
  el.addEventListener('change', () => {
    if (antes !== undefined && antes !== JSON.stringify(estado)) registrar(antes);
    antes = undefined;
  });
}

function montarFormularios() {
  const sel = $('zTipo');
  for (const [id, t] of Object.entries(TIPOS)) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = `${t.icone} ${t.nome}`;
    sel.appendChild(o);
  }

  ligarCampo($('nomeHorta'), v => { estado.nome = v; });
  ligarCampo($('zNome'), v => { const z = zonaPorId(zonaAtiva); if (z) z.nome = v; });
  // "✏️ editar" (no topo do painel das plantas): abre o desenho com a área selecionada; os dados dela ficam à esquerda
  $('zTitulo').addEventListener('click', ev => {
    if (!ev.target.closest('[data-editar-area]')) return;
    const id = zonaAtiva;
    alternarDesenho(true);
    zonaAtiva = id; atualizarPaineis(); desenhar();
    $('zNome').focus({ preventScroll: true });
    $('secAreaDesenho').scrollIntoView({ block: 'nearest' });
  });
  $('zCor').onclick = e => {
    const b = e.target.closest('[data-cor]'), z = zonaPorId(zonaAtiva);
    if (!b || !z || z.cor === b.dataset.cor) return;
    registrar(); z.cor = b.dataset.cor; mudou();
  };
  ligarCampo($('zMaterial'), v => { const z = zonaPorId(zonaAtiva); if (z) z.material = v; });
  ligarCampo($('zAltura'), v => {
    const z = zonaPorId(zonaAtiva);
    const n = Number(String(v).replace(',', '.'));
    if (z && Number.isFinite(n) && n >= 0 && n <= 30) z.altura = n;
  });
  ligarCampo($('zTipo'), v => {
    const z = zonaPorId(zonaAtiva);
    if (!z) return;
    // Se a cor era a padrão do tipo antigo, troca pela cor padrão do novo tipo
    if (z.cor === TIPOS[z.tipo]?.cor) z.cor = TIPOS[v].cor;
    if (z.grupo != null && z.grupo === grupoAutoDe(z.tipo)) z.grupo = grupoAutoDe(v);
    z.tipo = v;
    z.cor = corDaPaleta(z.cor, v);
    $('zCor').innerHTML = htmlCoresArea(z);
  });

  $('zExcluir').onclick = deletarZona;
  $('zGrupo').onchange = async ev => {
    const z = zonaPorId(zonaAtiva);
    if (!z) return;
    let g = ev.target.value;
    if (g === '__nova') {
      g = await criarGrupo();
      if (!g) { atualizarFormZona(); return; }
    }
    registrar();
    z.grupo = g ? Number(g) : null;
    mudou();
  };
  $('btnNovoGrupo').onclick = async () => { if (await criarGrupo()) mudou(); };

  const mudarTerreno = async () => {
    const nc = Math.round(Number($('tLarg').value) * 100 / estado.tamanhoCelulaCm);
    const nr = Math.round(Number($('tComp').value) * 100 / estado.tamanhoCelulaCm);
    if (!(nc >= 5 && nr >= 5 && nc <= 500 && nr <= 500)) { atualizarTerreno(); return; }
    if (nc === estado.cols && nr === estado.rows) { atualizarTerreno(); return; }
    // diminuir pode cortar canteiros: pergunta antes, dizendo quais
    const cortadas = areasCortadas(estado.celulas, estado.cols, estado.rows, nc, nr).map(id => zonaPorId(id)?.nome).filter(Boolean);
    if (cortadas.length && !(await perguntar({ titulo: 'Diminuir o terreno?',
      texto: `${plural(cortadas.length, 'Esta área fica', 'Estas áreas ficam')} cortada${cortadas.length > 1 ? 's' : ''} ou some${cortadas.length > 1 ? 'm' : ''}: <b>${cortadas.map(escapar).join(', ')}</b>. Dá para desfazer com Ctrl+Z.`,
      ok: 'Diminuir', perigo: true }))) { atualizarTerreno(); return; }
    registrar();
    const nova = new Array(nc * nr).fill(0);
    const novaSombra = new Array(nc * nr).fill(0);
    for (let r = 0; r < Math.min(nr, estado.rows); r++) {
      for (let c = 0; c < Math.min(nc, estado.cols); c++) {
        nova[r * nc + c] = estado.celulas[idx(c, r)];
        novaSombra[r * nc + c] = estado.sombra[idx(c, r)];
      }
    }
    estado.cols = nc; estado.rows = nr; estado.celulas = nova; estado.sombra = novaSombra;
    mudou();
    ajustar();
  };
  $('tLarg').addEventListener('change', mudarTerreno);
  $('tComp').addEventListener('change', mudarTerreno);

  // Nova área
}


// ---------- Arquivo ----------
function nomeArquivo(ext, nome = estado.nome) {
  const base = (nome || 'horta').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'horta';
  return `${base}.${ext}`;
}
function baixar(blob, nome) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Cópia em arquivo de uma horta (a aberta ou uma guardada)
function baixarHorta(e) {
  if (e) baixar(new Blob([JSON.stringify(e, null, 1)], { type: 'application/json' }), nomeArquivo('json', e.nome));
}

function montarArquivo() {
  $('btnExportar').onclick = () => baixarHorta(estado);
  $('btnImportar').onclick = () => $('arquivo').click();
  $('arquivo').onchange = async ev => {
    const f = ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    try {
      const e = JSON.parse(await f.text());
      if (!valido(e)) throw new Error('inválido');
      abrirCopia(e);
    } catch (_) {
      avisarErro('Esse arquivo não parece ser uma horta exportada por este app.');
    }
  };
  $('btnImagem').onclick = () => {
    const s = 22, mx = 60, my = 70;
    const W = estado.cols * s + mx + 30, H = estado.rows * s + my + 30;
    const off = document.createElement('canvas');
    off.width = W; off.height = H;
    const g = off.getContext('2d');
    desenharEm(g, W, H, 1, { zoom: s, ox: mx, oy: my }, false);
    g.font = '600 20px system-ui, sans-serif';
    g.fillStyle = corDe('texto');
    g.textBaseline = 'top';
    g.fillText(estado.nome || 'Minha Horta', mx, 12);
    off.toBlob(b => baixar(b, nomeArquivo('png')));
  };
}

// Aba Sol: "✏️ Editar no desenho" (árvores, construções e norte ficam no desenho)
document.addEventListener('click', ev => {
  const norte = ev.target.closest('[data-ir-norte]');
  if (!norte && !ev.target.closest('[data-ir-desenho]')) return;
  if (norte) { irParaNorte(); return; }
  if (modo !== 'mapa') { trocarModo('mapa'); ajustar(); }
  if (!editandoDesenho) alternarDesenho(true);
});

// ---------- Topo ----------
$('btnDesfazer').onclick = desfazer;
$('btnRefazer').onclick = refazer;
$('btnZoomMais').onclick = () => zoomCentro(1.2);
$('btnZoomMenos').onclick = () => zoomCentro(1 / 1.2);
$('btnAjustar').onclick = ajustar;
$('btnEditarDesenho').onclick = () => alternarDesenho(!editandoDesenho);
$('btnIrNorte').onclick = irParaNorte;
document.querySelectorAll('[data-aba]').forEach(b => {
  b.onclick = () => {
    const antes = modo;
    if (b.dataset.aba !== modo) mesSol = new Date().getMonth();   // cada aba abre no mês de hoje (o mês escolhido não passa de uma aba para outra)
    trocarModo(b.dataset.aba);
    if (antes !== modo) ajustar();
  };
});

// ---------- Início ----------
montarFerramentas();
montarFormularios();
montarArquivo();
montarSol();
montarDialogo();
montarPlantas();
montarMinhas();
montarPlano();
montarCalendario();
montarSugerir();
montarCompras();
montarDiario();
montarLembretes();
montarClima();
montarLimpar();
montarFormas();
$('pincelArea').addEventListener('change', ev => {
  if (!ev.target.matches('[data-pincel-area]')) return;
  zonaAtiva = Number(ev.target.value); objetoAtivo = null; limparSelecaoExtra();
  atualizarPaineis(); desenhar();
});
montarBoasVindas();
montarGuia();
montarPrimeirosPassos();
document.querySelectorAll('[data-sit]').forEach(el => { el.innerHTML = SVG_SITUACAO[el.dataset.sit]; });   // legenda: os mesmos ícones da lista
montarMenu();
montarInstalar();
montarNuvem();
montarPerfil();
montarToque();
montarPaineis();
aplicarVisibilidadeModo();
atualizarPaineis();
atualizarBotoesHistorico();
new ResizeObserver(redimensionarCanvas).observe(areaMapa);
redimensionarCanvas();
ajustar();
if (emBranco(estado) && !nuvem.chegouPorConvite) abrirBoasVindas();   // quem chega por link de convite vai direto para a horta
