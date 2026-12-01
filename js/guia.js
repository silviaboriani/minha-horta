'use strict';

// =====================================================================
//  Minha Horta — Desenho guiado (horta nova, depois de "Sua horta")
//  Passo a passo com check: canteiros → árvores → construções → norte.
//  Fica em estado.inicio.guia = { etapa, pulados }; some ao terminar.
//  Hortas que já existem não passam por aqui.
// =====================================================================

const ETAPAS_GUIA = [
  { id: 'canteiros', titulo: 'Desenhe os canteiros',
    dica: () => `Escolha Retângulo, Círculo ou Ponto a ponto e arraste no terreno. Caminhos e muros dá para desenhar depois, em “✏️ Editar desenho”.`,
    feito: e => e.zonas.some(z => TIPOS_PLANTAVEIS.includes(z.tipo)) },
  { id: 'arvores', titulo: 'Indique onde estão as árvores', pular: 'Não tenho árvores',
    dica: () => `${TXT.clique} onde fica o tronco de cada árvore e arraste para abrir a copa; ao soltar, escreva a altura. Vale também as de fora do terreno que fazem sombra (ex.: a do vizinho).`,
    feito: e => e.objetos.some(o => o.tipo === 'arvore') },
  { id: 'construcoes', titulo: 'Indique onde estão as construções', pular: 'Não tenho construções',
    dica: () => 'Arraste para desenhar a casa, um galpão ou um muro alto que faça sombra, também fora do terreno.',
    feito: e => e.objetos.some(o => o.tipo === 'construcao') },
  { id: 'norte', titulo: 'Indique onde fica o norte', pular: 'Pular por agora',
    dica: () => 'Na horta, fique de frente para o lado de cima do mapa e veja no celular onde fica o norte. Depois arraste na bússola do meio do mapa até esse lado.',
    feito: e => e.norteDefinido },
];

// Situação de cada etapa (pura): 'feito', 'pulado', 'atual' ou 'falta'
function etapasGuia(e, guia) {
  return ETAPAS_GUIA.map((et, i) => ({
    ...et,
    situacao: et.feito(e) ? 'feito' : (guia.pulados || []).includes(et.id) ? 'pulado' : i === guia.etapa ? 'atual' : 'falta',
    atual: i === guia.etapa,
  }));
}

const guiaAtiva = () => !!estado.inicio?.guia;
const etapaGuia = () => ETAPAS_GUIA[estado.inicio.guia.etapa] || ETAPAS_GUIA[0];

// Começa o guia numa horta nova
function comecarGuia() {
  estado.inicio = { ...(estado.inicio || {}), guia: { etapa: 0, pulados: [] } };
  salvar();
  if (modo !== 'mapa') trocarModo('mapa');
  alternarDesenho(true);
  entrarNaEtapa();
}

// A ferramenta certa para a etapa (e o quadro do norte à mostra)
function entrarNaEtapa() {
  const id = etapaGuia().id;
  norteConfirmadoNoGuia = false;   // voltando ao passo do norte, a bússola grande aparece de novo
  montarFerramentas();   // só o botão do passo
  if (id === 'canteiros') { tipoNovaForma = 'canteiro'; escolherFerramenta('forma'); }
  else if (id === 'arvores') escolherFerramenta('arvore');
  else if (id === 'construcoes') escolherFerramenta('construcao');
  else escolherFerramenta('selecionar');   // o norte se mostra na bússola do meio do mapa
  aplicarVisibilidadeModo();
  atualizarPaineis();
}

function irParaEtapa(i) {
  estado.inicio.guia.etapa = Math.max(0, Math.min(ETAPAS_GUIA.length - 1, i));
  salvar();
  entrarNaEtapa();
}

function pularEtapa() {
  const g = estado.inicio.guia, id = etapaGuia().id;
  if (!g.pulados.includes(id)) g.pulados.push(id);
  // o resto do app também entende: sem árvores, sem construções, norte depois
  if (id === 'arvores' || id === 'construcoes') estado.inicio.semArvores = true;
  if (id === 'norte') estado.inicio.semNorte = true;
  if (g.etapa < ETAPAS_GUIA.length - 1) irParaEtapa(g.etapa + 1);
  else { salvar(); atualizarPaineis(); }
}

function terminarGuia() {
  delete estado.inicio.guia;
  salvar();
  alternarDesenho(false);
  aplicarVisibilidadeModo();
  atualizarPaineis();
  avisar(`Pronto, a sua horta está desenhada! Agora ${TXT.clique.toLowerCase()} num canteiro para escolher o que plantar.`);
}

function htmlGuia() {
  if (!guiaAtiva()) return '';
  const g = estado.inicio.guia, etapas = etapasGuia(estado, g);
  const ultima = g.etapa === ETAPAS_GUIA.length - 1, atual = etapas[g.etapa];
  const pronta = atual.situacao === 'feito' || atual.situacao === 'pulado';
  const icone = { feito: '✅', pulado: '⏭️', atual: '👉', falta: '⬜' };
  if (!editandoDesenho) return `<div class="guia-desenho"><h2>Desenhe a sua horta</h2>
    <p class="nota">Falta pouco: passo ${g.etapa + 1} de ${ETAPAS_GUIA.length}.</p>
    <button class="principal" data-guia="continuar">Continuar desenhando ›</button></div>`;
  return `<div class="guia-desenho">
    <h2>Desenhe a sua horta</h2>
    <p class="nota">O lado de cima do mapa é o lado da horta que você vê de frente.</p>
    <ol>${etapas.map((et, i) => `<li class="${et.atual ? 'atual' : ''} ${et.situacao}">
      <button class="link" data-guia="ir" data-i="${i}" ${i > g.etapa ? 'disabled' : ''}>${icone[et.atual && et.situacao === 'falta' ? 'atual' : et.situacao]} ${et.titulo}</button>
      ${et.atual ? `<p class="nota">${et.dica()}</p>
        ${et.pular && et.situacao !== 'feito' ? `<button class="link" data-guia="pular">${et.pular}</button>` : ''}` : ''}
    </li>`).join('')}</ol>
    ${ultima
      ? `<button class="principal" data-guia="pronto">Pronto: ir para a minha horta ›</button>`
      : `<button class="principal" data-guia="proximo" ${pronta ? '' : 'disabled'}>Próximo ›</button>`}
  </div>`;
}

function renderGuia() {
  const box = $('guiaDesenho');
  if (box) box.innerHTML = htmlGuia();
}

function montarGuia() {
  $('guiaDesenho').addEventListener('click', ev => {
    const b = ev.target.closest('[data-guia]');
    if (!b || b.disabled) return;
    const a = b.dataset.guia, g = estado.inicio.guia;
    if (a === 'proximo') irParaEtapa(g.etapa + 1);
    else if (a === 'ir' && Number(b.dataset.i) <= g.etapa) irParaEtapa(Number(b.dataset.i));
    else if (a === 'pular') pularEtapa();
    else if (a === 'pronto') terminarGuia();
    else if (a === 'continuar') { alternarDesenho(true); entrarNaEtapa(); }
  });
}
