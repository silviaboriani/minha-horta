'use strict';

// =====================================================================
//  Minha Horta — Começo: boas-vindas para quem está começando,
//  "Primeiros passos" e "Minhas hortas" (todas as hortas deste aparelho).
//  (estadoVazio é usado por app.js na primeira vez que o app abre)
// =====================================================================

const CHAVE_PROJETOS = 'horta.projetos.v1';

// Uma horta nova, vazia
function estadoVazio({ nome = 'Minha Horta', largura = 10, comprimento = 10, local = null } = {}) {
  const cols = Math.max(5, Math.round(largura * 5)), rows = Math.max(5, Math.round(comprimento * 5));
  return {
    versao: 4, nome, tamanhoCelulaCm: 20, cols, rows,
    celulas: new Array(cols * rows).fill(0), sombra: new Array(cols * rows).fill(0),
    zonas: [], proximoId: 1, objetos: [], proximoObjId: 1,
    local: local || { nome: '', lat: -23.55, lon: -46.63, definido: false },
    norteGraus: 0, norteDefinido: false,
    plantasEditadas: {}, minhaLista: [], grupos: [], proximoGrupoId: 1, diario: [],
    inicio: { passos: true, semArvores: false },
    perfil: { pessoas: 2, objetivo: 'fresco' },
  };
}

// ---------------------------------------------------------------------
//  Minhas hortas: a aberta fica em horta.mapa.v1; as outras, guardadas em
//  horta.projetos.v1 (sem limite; nenhuma é jogada fora).
// ---------------------------------------------------------------------

function lerProjetos() {
  try { return JSON.parse(localStorage.getItem(CHAVE_PROJETOS)) || []; } catch (_) { return []; }
}
function gravarProjetos(lista) {
  try { localStorage.setItem(CHAVE_PROJETOS, JSON.stringify(lista)); return true; } catch (_) { return false; }
}
// A horta em branco de antes das boas-vindas (não é de ninguém). Se a pessoa já desenhou ou anotou algo nela, passa a valer.
const emBranco = e => !!e.provisoria && !e.zonas.length && !e.objetos?.length && !e.diario.length;

// Guarda uma horta (a aberta, normalmente) na lista, antes de abrir outra. Devolve false (e avisa) se não couber no navegador.
function guardarProjetoAtual(e = estado) {
  if (emBranco(e)) return true;
  delete e.provisoria;
  // a mesma horta compartilhada não fica duas vezes na lista
  const lista = lerProjetos().filter(p => !(e.nuvemId && p.estado?.nuvemId === e.nuvemId));
  lista.unshift({ id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), nome: e.nome || 'Minha Horta', data: hojeISO(), areas: e.zonas.length, estado: e });
  if (gravarProjetos(lista)) return true;
  avisar('Não há mais espaço neste navegador para guardar outra horta. Baixe uma cópia (menu ☰ → Cópia em arquivo) e apague uma horta que não usa mais.');
  return false;
}

// Todas as hortas, para a lista "Minhas hortas" (pura): a aberta, as guardadas e as compartilhadas comigo que ainda não estão aqui
function listaDeHortas(atual, guardadas, outras = []) {
  const aqui = new Set([atual.nuvemId, ...guardadas.map(p => p.estado?.nuvemId)].filter(Boolean));
  return [
    { tipo: 'aberta', id: '', nome: atual.nome, estado: atual },
    ...guardadas.map(p => ({ tipo: 'guardada', id: p.id, nome: p.nome, data: p.data, estado: p.estado })),
    ...outras.filter(o => !aqui.has(o.id)).map(o => ({ tipo: 'compartilhada', id: o.id, nome: o.nome, dono: o.donoEmail })),
  ];
}
// Estados do Brasil pela sigla
const UFS = { 'acre': 'AC', 'alagoas': 'AL', 'amapa': 'AP', 'amazonas': 'AM', 'bahia': 'BA', 'ceara': 'CE', 'distrito federal': 'DF',
  'espirito santo': 'ES', 'goias': 'GO', 'maranhao': 'MA', 'mato grosso': 'MT', 'mato grosso do sul': 'MS', 'minas gerais': 'MG',
  'para': 'PA', 'paraiba': 'PB', 'parana': 'PR', 'pernambuco': 'PE', 'piaui': 'PI', 'rio de janeiro': 'RJ', 'rio grande do norte': 'RN',
  'rio grande do sul': 'RS', 'rondonia': 'RO', 'roraima': 'RR', 'santa catarina': 'SC', 'sao paulo': 'SP', 'sergipe': 'SE', 'tocantins': 'TO' };
// "Piraquara, Paraná" e "Piraquara, PR" viram os dois "Piraquara - PR" (pura; fora do Brasil fica "Cidade - Região")
function cidadeUF(nome) {
  const [cidade, uf] = String(nome || '').split(/\s*,\s*|\s+[-–]\s+/);   // vírgula ou traço com espaços (Embu-Guaçu continua inteiro)
  if (!uf) return cidade || '';
  const chave = uf.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return `${cidade} - ${UFS[chave] || uf}`;
}
// Nome do lugar a partir da resposta do BigDataCloud (pura): "Piraquara, PR" (no Brasil, a sigla do estado).
// No Brasil, a cidade é o município (nível 8): o campo "city" às vezes traz a região metropolitana.
function nomeDoLugar(r) {
  const municipio = r?.countryCode === 'BR' && (r.localityInfo?.administrative || []).find(a => a.adminLevel === 8)?.name;
  const cidade = municipio || r?.locality || r?.city || '';
  if (!cidade) return '';
  const codigo = String(r.principalSubdivisionCode || '');
  const uf = codigo.startsWith('BR-') ? codigo.slice(3) : r.principalSubdivision || '';
  return uf ? `${cidade}, ${uf}` : cidade;
}
// Busca reversa: das coordenadas para o nome da cidade. Sem internet ou sem resposta: '' (fica só com as coordenadas)
async function cidadeDasCoordenadas(lat, lon) {
  try {
    const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=pt`);
    return r.ok ? nomeDoLugar(await r.json()) : '';
  } catch (_) { return ''; }
}
// Lugar escolhido pelas coordenadas (GPS ou digitadas): descobre o nome da cidade e mostra
async function nomearLugarNovo() {
  const l = novo.local;
  if (!l || l.nome) return;
  const nome = await cidadeDasCoordenadas(l.lat, l.lon);
  if (nome && novo.local === l) { l.nome = nome; if (PASSOS_BV[novo.passo].id === 'lugar') mostrarLugarOk(); }
}
// "✓ Piraquara, PR (-25,44, -49,06) — hemisfério sul"
const textoLugarOk = l => `✓ ${escapar(l.nome || 'Local definido')} (${fmt(l.lat, 2)}, ${fmt(l.lon, 2)}) — hemisfério ${l.lat < 0 ? 'sul' : 'norte'}`;
// Atualiza a linha ✓ e os botões sem redesenhar a caixa (redesenhar tiraria o cursor do campo que a pessoa está digitando)
function mostrarLugarOk() {
  const caixa = $('inicioCaixa'), linha = caixa.querySelector('.bv-lugar'), l = novo.local;
  if (!linha) return;
  linha.classList.toggle('oculto', !l);
  linha.innerHTML = l ? textoLugarOk(l) : '';
  caixa.querySelectorAll('[data-bv="avancar"], [data-bv="salvar-lugar"]').forEach(b => { b.disabled = !l; });
  caixa.querySelector('[data-bv="pular"]')?.classList.toggle('oculto', !!l);
}

// Antes de criar a horta ou salvar o lugar: espera o nome da cidade chegar (até 4 s; sem ele, ficam as coordenadas)
const esperarNomeDoLugar = () => (novo.local && !novo.local.nome
  ? Promise.race([nomearLugarNovo(), new Promise(r => setTimeout(r, 4000))]) : Promise.resolve());

// "Onde fica a horta?" depois das boas-vindas: a mesma caixa do passo Lugar, só ela, com Cancelar e Salvar
function abrirLugar() {
  const l = estado.local;
  Object.assign(novo, { passo: PASSOS_BV.findIndex(p => p.id === 'lugar'), soLugar: true, cancelar: true, pulouLugar: false,
    local: l && l.definido !== false ? { ...l } : null, busca: '', resultados: [], buscando: false });
  $('modalInicio').classList.remove('oculto');
  renderBoasVindas();
  nomearLugarNovo();   // lugar antigo só com as coordenadas: já procura o nome
}
async function salvarLugar() {
  if (!novo.local) return;
  await esperarNomeDoLugar();
  registrar();
  estado.local = { ...novo.local, definido: true };
  $('modalInicio').classList.add('oculto');
  novo.soLugar = false;
  mudou();
  atualizarArquivo();
  avisar(`Lugar da horta: ${cidadeUF(estado.local.nome) || `${fmt(estado.local.lat, 2)}, ${fmt(estado.local.lon, 2)}`}.`);
}

// Linha do lugar em Minhas hortas: "Piraquara - PR", as coordenadas (sem nome) ou "lugar não definido"
function lugarDaHorta(e) {
  const l = e.local;
  if (!l || l.definido === false) return 'lugar não definido';
  return cidadeUF(l.nome) || `${fmt(l.lat, 2)}, ${fmt(l.lon, 2)}`;
}
// "30/11/2026" → "30/11/26"
const dataCurta = iso => dataBR(iso).replace(/\/\d{2}(\d{2})$/, '/$1');

function htmlMinhasHortas() {
  const outras = typeof nuvem !== 'undefined' && nuvem.usuario ? nuvem.outras || [] : [];
  return `<ul class="lista-projetos minhas-hortas">${listaDeHortas(estado, lerProjetos(), outras).map(h => {
    const id = escapar(h.id);
    // nome (👥) / cidade - UF / aberta por último
    const linhas = h.tipo === 'compartilhada' ? [`compartilhada por ${h.dono || ''}`]
      : [lugarDaHorta(h.estado), h.tipo === 'guardada' && `aberta por último: ${dataCurta(h.data)}`];
    let sub = linhas.filter(Boolean).map(escapar).join('<br>');
    if (h.tipo === 'aberta') sub = `<button class="link" data-horta="lugar" title="Mudar o lugar da horta">📍 ${escapar(lugarDaHorta(h.estado))}</button>`;
    const comp = h.tipo === 'compartilhada' || h.estado?.nuvemId ? ' <span title="Horta compartilhada">👥</span>' : '';
    const abrir = h.tipo === 'aberta' ? ''   // a aberta é a de fundo verde
      : `<button class="pequeno" data-horta="abrir" data-tipo="${h.tipo}" data-id="${id}">Abrir</button>`;
    const editar = h.tipo === 'compartilhada' ? `<button class="pequeno perigo" data-horta="apagar" data-tipo="compartilhada" data-id="${id}" title="Apagar">🗑</button>` :
      `<button class="pequeno" data-horta="renomear" data-id="${id}" title="Renomear">✏️</button>
       <button class="pequeno perigo" data-horta="apagar" data-tipo="${h.tipo}" data-id="${id}" title="Apagar">🗑</button>`;
    return `<li class="${h.tipo === 'aberta' ? 'atual' : ''}"${h.tipo === 'aberta' ? ' aria-current="true" title="Horta aberta"' : ''}><span><b>${escapar(h.nome || 'Sem nome')}</b>${comp}${sub ? `<br><span class="nota">${sub}</span>` : ''}</span>${abrir}${editar}</li>`;
  }).join('')}</ul>`;
}

function abrirProjetoGuardado(id) {
  const p = lerProjetos().find(x => x.id === id);
  if (!p) return;
  if (!guardarProjetoAtual()) return;
  gravarProjetos(lerProjetos().filter(x => x.id !== id));
  $('modalInicio').classList.add('oculto');
  trocarDeProjeto(migrar(p.estado));
  avisar(`“${p.nome}” aberta. A que estava aberta continua em Minhas hortas.`);
}

async function renomearHorta(id) {
  const p = id ? lerProjetos().find(x => x.id === id) : { nome: estado.nome };
  if (!p) return;
  const nome = (await perguntar({ titulo: 'Novo nome da horta', campo: { valor: p.nome, placeholder: 'Ex.: Horta de casa' }, ok: 'Renomear' }))?.trim();
  if (!nome) return;
  if (!id) { estado.nome = nome; mudou(); }
  else gravarProjetos(lerProjetos().map(x => (x.id === id ? { ...x, nome, estado: { ...x.estado, nome } } : x)));
  atualizarArquivo();
}

// O que "Apagar" diz para cada caso (puro): horta só daqui, compartilhada em que sou a dona, ou em que fui convidada
function textoApagar(papel) {
  if (papel === 'dona') return 'Ela deixa de ser compartilhada: as outras pessoas perdem o acesso (a cópia de cada aparelho continua lá). E ela é apagada deste computador.';
  if (papel === 'convidada') return 'Você sai desta horta e ela é apagada deste computador. Para as outras pessoas, ela continua igual.';
  return 'Ela será apagada deste computador de vez (não dá para desfazer).';
}

// Apaga uma horta guardada, a aberta (aí abre a guardada mais recente, ou começa uma nova),
// ou uma compartilhada comigo que só está na nuvem (tipo 'compartilhada').
// Compartilhada: a dona para de compartilhar; quem foi convidada sai dela. Assim ela não volta para a lista.
async function apagarHorta(id, tipo) {
  const soNuvem = tipo === 'compartilhada';
  const p = soNuvem ? { nome: (nuvem.outras || []).find(o => o.id === id)?.nome, estado: { nuvemId: id } }
    : id ? lerProjetos().find(x => x.id === id) : { nome: estado.nome, estado };
  if (!p) return;
  const nuvemId = p.estado.nuvemId;
  const papel = nuvemId ? await papelNaHorta(nuvemId) : null;
  if (papel === undefined) return;   // precisa entrar com Google (já avisou)
  const texto = textoApagar(papel) + (soNuvem ? '' : `</p><p><button data-baixar-horta="${escapar(id)}">⬇ Baixar uma cópia antes</button>`);
  if (!(await perguntar({ titulo: `Apagar “${p.nome || 'Horta'}”?`, texto, ok: 'Apagar', perigo: true }))) return;
  if (!id && estado.nuvemId && nuvem.timer) { clearTimeout(nuvem.timer); nuvem.timer = null; await enviarParaNuvem(); }   // o que ainda não foi para a nuvem
  if (papel && !(await largarHortaDaNuvem(nuvemId, papel))) return;
  if (soNuvem) {
    avisar(`“${p.nome}” apagada.`);
  } else if (id) {
    gravarProjetos(lerProjetos().filter(x => x.id !== id));
    avisar(`“${p.nome}” apagada.`);
  } else {
    const [proxima, ...resto] = lerProjetos();
    if (proxima) {
      gravarProjetos(resto);
      trocarDeProjeto(migrar(proxima.estado));
      avisar(`“${p.nome}” apagada. Agora está aberta “${proxima.nome}”.`);
    } else {
      trocarDeProjeto(migrar({ ...estadoVazio(), provisoria: true }));
      abrirBoasVindas();
    }
  }
  atualizarArquivo();
}

// Abre uma cópia baixada antes: entra como uma horta a mais (a aberta fica guardada)
function abrirCopia(e) {
  delete e.provisoria;
  delete e.nuvemId;   // a cópia de uma horta compartilhada vira uma horta só deste computador (não mistura com a da nuvem)
  if (!guardarProjetoAtual()) return;
  trocarDeProjeto(migrar(e));
  avisar(`“${estado.nome}” aberta a partir da cópia. A que estava aberta continua em Minhas hortas.`);
}

function trocarDeProjeto(novo) {
  descartarAlturaRapida();
  estado = novo;
  historico = []; futuro = [];
  zonaAtiva = null; objetoAtivo = null; posicionando = null;
  editandoDesenho = false;
  try { localStorage.removeItem(CHAVE_CLIMA); } catch (_) { /* nada */ }
  previsao = null;
  trocarModo('mapa');
  aplicarVisibilidadeModo();
  montarFerramentas();
  mudou();
  ajustar();
  nuvemTrocouDeProjeto();   // outra horta: liga (ou desliga) a horta compartilhada
}

// Lista "Minhas hortas" e o nome no alto do menu
function atualizarArquivo() {
  const box = $('minhasHortas');
  if (box) box.innerHTML = htmlMinhasHortas();
  if ($('menuNome')) $('menuNome').textContent = estado.nome || 'Minha Horta';
  // na tela de boas-vindas, a lista do "Já uso o app" acompanha o login
  if (!$('modalInicio')?.classList.contains('oculto') && novo.passo === 0) renderBoasVindas();
}

// ---------------------------------------------------------------------
//  Boas-vindas (passo a passo)
// ---------------------------------------------------------------------

// Os passos, na ordem (o primeiro é a tela de boas-vindas, sem número)
const PASSOS_BV = [
  { id: 'inicio', nome: 'Boas-vindas' }, { id: 'nome', nome: 'Nome' }, { id: 'lugar', nome: 'Lugar' },
  { id: 'tamanho', nome: 'Tamanho' }, { id: 'perfil', nome: 'Quem come' },
];
// A busca de cidades às vezes devolve o mesmo nome duas vezes (a cidade e um bairro ou distrito): fica só o primeiro
function semCidadesRepetidas(lista) {
  const vistas = new Set();
  return (lista || []).filter(r => {
    const k = [r.name, r.admin1, r.country].map(s => String(s || '').toLowerCase()).join('|');
    if (vistas.has(k)) return false;
    vistas.add(k); return true;
  });
}

const novo = { passo: 0 };
// Sem horta ainda: começa na tela de boas-vindas. Com "+ Nova horta": vai direto às perguntas, com Cancelar.
function abrirBoasVindas() {
  const cancelar = !emBranco(estado);
  Object.assign(novo, { passo: cancelar ? 1 : 0, cancelar, soLugar: false, criando: false, esperouNome: false, pulouLugar: false, nome: '', largura: 8, comprimento: 10, local: null, busca: '', resultados: [], buscando: false, pessoas: 2, objetivo: 'fresco' });
  $('modalInicio').classList.remove('oculto');
  renderBoasVindas();
}

function renderBoasVindas() {
  const passo = PASSOS_BV[novo.passo].id, ultimo = novo.passo === PASSOS_BV.length - 1;
  const barra = novo.passo && !novo.soLugar ? `<div class="passos-barra">${PASSOS_BV.slice(1).map((p, i) =>
    `<span class="${i + 1 === novo.passo ? 'atual' : p.id === 'lugar' && novo.pulouLugar && !novo.local ? 'pulado' : i + 1 < novo.passo ? 'feito' : ''}">${i + 1}. ${p.nome}</span>`).join('')}</div>` : '';
  // passos que pedem uma resposta (ou "Pular por enquanto")
  const falta = passo === 'lugar' && !novo.local;
  const semNome = passo === 'nome' && !novo.nome.trim();
  let corpo = '';
  if (passo === 'inicio') {
    corpo = `<div class="bv-logo">🌱</div>
      <h2>Boas-vindas à Minha Horta</h2>
      <p>Um app para desenhar a sua horta, descobrir quanto sol cada canteiro recebe, escolher o que plantar e quando — mês a mês.</p>
      <div class="bv-escolhas">
        <button class="principal grande" data-bv="comecar">🌱 Criar minha horta</button>
        ${htmlJaUso()}
      </div>`;
  } else if (passo === 'nome') {
    corpo = `<h2>Como vamos chamar a sua horta?</h2>
      <input class="bv-campo" data-bv-campo="nome" value="${escapar(novo.nome)}" placeholder="Ex.: Horta de casa">`;
  } else if (passo === 'lugar') {
    const l = novo.local;
    corpo = `<h2>Onde fica a horta?</h2>
      <p class="nota">Com isso o app sabe o clima, a época de plantar e por onde o sol passa.</p>
      <div class="bv-linha">
        <input class="bv-campo" data-bv-campo="busca" value="${escapar(novo.busca)}" placeholder="Cidade (ex.: Piraquara)">
        <button data-bv="buscar" ${novo.buscando ? 'disabled' : ''}>${novo.buscando ? 'Buscando…' : '🔍 Buscar'}</button>
      </div>
      <p class="nota">A busca envia só o nome da cidade para o open-meteo.com.</p>
      ${novo.resultados.length ? `<ul class="bv-resultados">${novo.resultados.map((r, i) => `<li><button data-bv="escolher" data-i="${i}">
        📍 <b>${escapar(r.name)}</b>${r.admin1 ? `, ${escapar(r.admin1)}` : ''} — ${escapar(r.country || '')}</button></li>`).join('')}</ul>` : ''}
      <div class="bv-linha"><button data-bv="gps">📍 Usar minha localização</button>
        <span class="nota">ou digite:</span>
        <input class="bv-campo curto" data-bv-campo="lat" placeholder="latitude" value="${l ? l.lat : ''}">
        <input class="bv-campo curto" data-bv-campo="lon" placeholder="longitude" value="${l ? l.lon : ''}">
      </div>
      <p class="nota">Com a localização ou as coordenadas, elas são enviadas ao bigdatacloud.net só para descobrir o nome da cidade.</p>
      <div class="bv-ok bv-lugar ${l ? '' : 'oculto'}">${l ? textoLugarOk(l) : ''}</div>`;
  } else if (passo === 'tamanho') {
    corpo = `<h2>Qual o tamanho do terreno todo?</h2>
      <p class="bv-destaque">📐 É o <b>espaço todo</b> onde a horta vai ficar — <b>não</b> o tamanho de um canteiro.
        Os canteiros, caminhos e muros você desenha depois, dentro dele. Árvores e construções podem ficar também fora dele (ex.: a árvore do vizinho).</p>
      <p class="nota">Dá para mudar depois. Cada quadradinho do mapa vale 20 cm.</p>
      <div class="bv-linha grande-txt">
        <label>Largura <input class="bv-campo curto" data-bv-campo="largura" value="${fmt(novo.largura, 1)}"> m</label>
        <span>×</span>
        <label>Comprimento <input class="bv-campo curto" data-bv-campo="comprimento" value="${fmt(novo.comprimento, 1)}"> m</label>
      </div>
      <div class="bv-ok">= ${fmt(novo.largura * novo.comprimento, 1)} m²</div>`;
  } else if (passo === 'perfil') {
    corpo = `<h2>Quem vai comer da horta?</h2>
      <p class="nota">Com isso o app sugere quantas plantas de cada tipo — e não quantas cabem. Dá para mudar depois no menu ☰ → Quem come.</p>
      <div class="perfil-horta form">${htmlCamposPerfil({ pessoas: novo.pessoas, objetivo: novo.objetivo }, 'bv')}</div>`;
  }
  const voltar = novo.passo > 1 || !novo.cancelar ? '<button data-bv="voltar">‹ Voltar</button>' : '';
  const navegacao = novo.soLugar ? `<div class="bv-nav">
      <button data-bv="cancelar" class="link">Cancelar</button>
      <button class="principal" data-bv="salvar-lugar" ${novo.local ? '' : 'disabled'}>✓ Salvar lugar</button>
    </div>` : novo.passo ? `<div class="bv-nav">
      ${voltar}${novo.cancelar ? '<button data-bv="cancelar" class="link">Cancelar</button>' : ''}
      ${falta ? '<button data-bv="pular" class="link">Pular por enquanto</button>' : ''}
      <button class="principal" data-bv="${ultimo ? 'criar' : 'avancar'}" ${falta || semNome ? 'disabled' : ''}>${ultimo ? '✓ Criar minha horta' : 'Continuar ›'}</button>
    </div>` : '';
  $('inicioCaixa').innerHTML = barra + corpo + navegacao;
  const campo = $('inicioCaixa').querySelector('.bv-campo');
  if (campo && passo !== 'lugar') setTimeout(() => campo.focus(), 30);
}

async function buscarCidade() {
  if (!novo.busca.trim()) return;
  novo.buscando = true; renderBoasVindas();
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(novo.busca.trim())}&count=10&language=pt&format=json`);
    const j = await r.json();
    novo.resultados = semCidadesRepetidas(j.results).slice(0, 6);
    if (!novo.resultados.length) avisar('Não achei essa cidade. Tente outro nome ou use a localização.');
  } catch (_) { avisar('Sem conexão para buscar a cidade. Use a localização ou digite as coordenadas.'); }
  novo.buscando = false; renderBoasVindas();
}

// A horta nova a partir das respostas das boas-vindas
function hortaDasRespostas(r) {
  const e = estadoVazio({ nome: r.nome.trim() || 'Minha Horta', largura: r.largura, comprimento: r.comprimento, local: r.local });
  e.perfil = { pessoas: r.pessoas, objetivo: r.objetivo };
  return e;
}

function criarHortaNova() {
  if (novo.criando) return;   // clique duplo enquanto espera o nome: cria uma vez só
  // coordenadas digitadas e "Criar" logo em seguida: o nome da cidade ainda pode estar chegando (espera uma vez)
  if (novo.local && !novo.local.nome && !novo.esperouNome) {
    novo.esperouNome = true; novo.criando = true;
    return esperarNomeDoLugar().then(() => { novo.criando = false; return criarHortaNova(); });
  }
  if (!guardarProjetoAtual()) return;
  const e = hortaDasRespostas(novo);
  $('modalInicio').classList.add('oculto');
  trocarDeProjeto(migrar(e));
  // a mensagem diz o mesmo próximo passo que os Primeiros passos. A horta nova abre sempre no mapa:
  // vai direto só para o norte (no desenho); o lugar fica no botão "Ir" dos Primeiros passos
  // (a aba Sol, com a horta ainda vazia, parece quebrada: tudo laranja)
  const p = passosIniciais().find(x => !x.feito);
  const vai = p.ir === 'norte';
  avisar(`Horta criada! Próximo passo: ${p.texto.replace(/^\S+\s/, '')}${vai ? '' : ' (em Primeiros passos, à direita)'}.`);
  if (vai) irParaPasso(p.ir);
}
// Boas-vindas num aparelho novo: quem já usa entra com Google e abre uma horta compartilhada, sem criar uma antes
function htmlJaUso() {
  const u = typeof nuvem !== 'undefined' && nuvem.usuario;
  if (!u) return '<button class="grande" data-bv="entrar">👥 Já uso o app: entrar com Google</button>';
  const outras = nuvem.outras || [];
  return `<p class="nota">Conectada como <b>${escapar(u.email)}</b>. <button class="link" data-bv="entrar">Não é você? Trocar de conta</button></p>` + (outras.length
    ? `<ul class="lista-projetos minhas-hortas">${outras.map(o => `<li><span><b>${escapar(o.nome || 'Horta')}</b> 👥<br>
        <span class="nota">compartilhada por ${escapar(o.donoEmail || '')}</span></span>
        <button class="pequeno" data-horta="abrir" data-tipo="compartilhada" data-id="${escapar(o.id)}">Abrir</button></li>`).join('')}</ul>`
    : '<p class="nota">Nenhuma horta compartilhada com esta conta ainda. Crie a sua, ou peça um link de convite a quem compartilhou.</p>');
}

function cancelarBoasVindas() { if (novo.cancelar && !$('modalInicio').classList.contains('oculto')) $('modalInicio').classList.add('oculto'); }

function montarBoasVindas() {
  const caixa = $('inicioCaixa');
  caixa.addEventListener('change', ev => {
    if (ev.target.matches('[data-bv-pessoas]')) novo.pessoas = Math.max(1, Math.min(30, Math.round(Number(ev.target.value) || 1)));
    if (ev.target.matches('[data-bv-objetivo]')) { novo.objetivo = ev.target.value; renderBoasVindas(); }
  });
  caixa.addEventListener('input', ev => {
    const k = ev.target.dataset.bvCampo;
    if (!k) return;
    const v = ev.target.value;
    if (k === 'nome' || k === 'busca') {
      const vazioAntes = !novo.nome.trim();
      novo[k] = v;
      if (k === 'nome' && vazioAntes !== !novo.nome.trim()) caixa.querySelector('[data-bv="avancar"]').disabled = !novo.nome.trim();
    }
    else {
      const n = Number(v.replace(',', '.'));
      if (!Number.isFinite(n)) return;
      if (k === 'largura' || k === 'comprimento') { novo[k] = Math.min(100, Math.max(1, n)); caixa.querySelector('.bv-ok').textContent = `= ${fmt(novo.largura * novo.comprimento, 1)} m²`; }
      if (k === 'lat' || k === 'lon') {
        const lat = Number((caixa.querySelector('[data-bv-campo="lat"]').value || '').replace(',', '.'));
        const lon = Number((caixa.querySelector('[data-bv-campo="lon"]').value || '').replace(',', '.'));
        if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 66 && Math.abs(lon) <= 180 && caixa.querySelector('[data-bv-campo="lon"]').value) {
          novo.local = { nome: '', lat, lon, definido: true };
          mostrarLugarOk();
          clearTimeout(novo.timerNome);
          novo.timerNome = setTimeout(nomearLugarNovo, 700);   // o nome da cidade, um pouco depois de parar de digitar
        }
      }
    }
  });
  caixa.addEventListener('keydown', ev => {
    if (ev.key !== 'Enter' || ev.target.matches('button')) return;   // num botão, o Enter já é o clique dele
    if (ev.target.dataset.bvCampo === 'busca') buscarCidade();
    else caixa.querySelector('[data-bv="avancar"], [data-bv="criar"]')?.click();
  });
  caixa.addEventListener('click', ev => {
    const b = ev.target.closest('[data-bv]');
    if (!b || b.disabled) return;
    const a = b.dataset.bv;
    if (a === 'comecar') { novo.passo = 1; renderBoasVindas(); }
    else if (a === 'entrar') entrarNuvem();   // entrar, ou trocar de conta (o Google sempre pergunta qual conta); a lista das compartilhadas aparece aqui
    else if (a === 'cancelar') cancelarBoasVindas();
    else if (a === 'voltar') { novo.passo = Math.max(0, novo.passo - 1); renderBoasVindas(); }
    else if (a === 'avancar' || a === 'pular') { if (a === 'pular') novo.pulouLugar = true; novo.passo++; renderBoasVindas(); }
    else if (a === 'buscar') buscarCidade();
    else if (a === 'escolher') {
      const r = novo.resultados[Number(b.dataset.i)];
      novo.local = { nome: [r.name, r.admin1].filter(Boolean).join(', '), lat: Number(r.latitude.toFixed(3)), lon: Number(r.longitude.toFixed(3)), definido: true };
      novo.resultados = [];
      renderBoasVindas();
    }
    else if (a === 'gps') {
      if (!navigator.geolocation) { avisar('Este navegador não informa a localização.'); return; }
      navigator.geolocation.getCurrentPosition(pos => {
        novo.local = { nome: '', lat: Number(pos.coords.latitude.toFixed(3)), lon: Number(pos.coords.longitude.toFixed(3)), definido: true };
        renderBoasVindas();
        nomearLugarNovo();
      }, () => avisar('Não foi possível obter a localização. Busque pela cidade ou digite as coordenadas.'));
    }
    else if (a === 'criar') criarHortaNova();
    else if (a === 'salvar-lugar') salvarLugar();
  });

  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') cancelarBoasVindas(); });
  // Menu ☰: "+ Nova horta" e a lista "Minhas hortas" (a aberta fica guardada sozinha ao criar ou abrir outra)
  $('btnNovaHorta').onclick = abrirBoasVindas;
  document.addEventListener('click', ev => {
    const baixarCopia = ev.target.closest('[data-baixar-horta]');
    if (baixarCopia) {
      const id = baixarCopia.dataset.baixarHorta;
      baixarHorta(id ? lerProjetos().find(x => x.id === id)?.estado : estado);
      return;
    }
    const b = ev.target.closest('[data-horta]');
    if (!b) return;
    const { horta: a, id, tipo } = b.dataset;
    if (a === 'abrir') tipo === 'compartilhada' ? abrirCompartilhada(id) : abrirProjetoGuardado(id);
    if (a === 'renomear') renomearHorta(id);
    if (a === 'lugar') abrirLugar();
    if (a === 'apagar') apagarHorta(id, tipo);
  });
  atualizarArquivo();
}

// ---------------------------------------------------------------------
//  Primeiros passos
// ---------------------------------------------------------------------

function passosIniciais() {
  const plantaveis = estado.zonas.filter(z => TIPOS_PLANTAVEIS.includes(z.tipo));
  return [
    { id: 'local', feito: estado.local.definido !== false, texto: '📍 Diga onde fica a horta', ir: 'lugar' },
    // o norte vem antes do desenho: ele decide qual lado da horta fica em cima no mapa
    { id: 'norte', feito: estado.norteDefinido || !!estado.inicio?.semNorte, texto: '🧭 Mostre onde fica o norte', ir: 'norte', pular: ['semNorte', 'pular por agora'] },
    { id: 'canteiros', feito: plantaveis.length > 0, texto: '✏️ Desenhe os canteiros', ir: 'desenho' },
    { id: 'sombra', feito: estado.objetos.length > 0 || estado.inicio?.semArvores, texto: '🌳 Marque árvores e construções que fazem sombra', ir: 'desenho', pular: ['semArvores', 'não tenho'] },
    { id: 'plano', feito: plantaveis.some(z => (z.plantas || []).length), texto: '🌱 Planeje os canteiros (ou use ✨ Sugerir plano)', ir: 'plano' },
    { id: 'diario', feito: estado.diario.length > 0, texto: '📔 Faça o primeiro registro no diário', ir: 'diario' },
  ];
}

// "não tenho" (árvores) / "pular por agora" (norte)
const botaoPular = p => (p.pular ? ` <button class="link" data-passo="pular" data-flag="${p.pular[0]}">${p.pular[1]}</button>` : '');

function htmlPrimeirosPassos() {
  const passos = passosIniciais();
  const feitos = passos.filter(p => p.feito).length;
  // no menu ☰, "Mostrar primeiros passos" aparece só quando estão escondidos (e faltam passos)
  const btn = $('btnMostrarPassos');
  if (btn) btn.classList.toggle('oculto', !!estado.inicio?.passos || feitos === passos.length);
  if (!estado.inicio?.passos) return '';
  if (feitos === passos.length) return '';
  const proximo = passos.find(p => !p.feito);
  return `<section class="primeiros-passos">
    <h2><span>Primeiros passos <span class="qtd">${feitos} de ${passos.length}</span></span>
      <button class="fechar-passos" data-passo="fechar" title="Esconder os primeiros passos (dá para ver de novo no menu ☰)">Esconder ×</button></h2>
    <div class="barra-passos"><span style="width:${Math.round(feitos / passos.length * 100)}%"></span></div>
    <ul>${passos.map(p => `<li class="${p.feito ? 'feito' : ''} ${p === proximo ? 'proximo' : ''}">
      <span>${p.feito ? '✅' : p === proximo ? '👉' : '⬜'}</span>
      <span>${p.texto}${p === proximo ? botaoPular(p) : ''}</span>
      ${!p.feito ? `<button class="pequeno" data-passo="ir" data-ir="${p.ir}">Ir</button>` : ''}
    </li>`).join('')}</ul>
  </section>`;
}

// Uma linha com o próximo passo (quando o painel de uma área cobre a lista inteira)
function htmlProximoPasso() {
  if (!estado.inicio?.passos) return '';
  const passos = passosIniciais(), proximo = passos.find(p => !p.feito);
  if (!proximo) return '';
  return `<div class="proximo-passo">👉 <span><b>Próximo passo</b> (${passos.filter(p => p.feito).length} de ${passos.length}): ${proximo.texto}${botaoPular(proximo)}</span>
    <button class="pequeno" data-passo="ir" data-ir="${proximo.ir}">Ir</button></div>`;
}

function montarPrimeirosPassos() {
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-passo]');
    if (!b) return;
    const a = b.dataset.passo;
    if (a === 'fechar') {
      estado.inicio = { ...(estado.inicio || {}), passos: false }; salvar(); renderCalendario();
      avisar('Primeiros passos escondidos. Para ver de novo: menu ☰ → “Mostrar primeiros passos”.');
    }
    if (a === 'mostrar') {
      estado.inicio = { ...(estado.inicio || {}), passos: true }; salvar();
      document.querySelector('[data-menu="fechar"]')?.click();
      if (modo !== 'mapa') { trocarModo('mapa'); ajustar(); }
      zonaAtiva = null; atualizarPaineis(); desenhar();
    }
    if (a === 'pular') {
      estado.inicio = { ...(estado.inicio || {}), [b.dataset.flag]: true }; salvar(); atualizarPaineis();
      if (b.dataset.flag === 'semNorte') avisar('Tudo bem. As horas de sol ficam aproximadas até você mostrar o norte (dá para fazer depois, no desenho).');
    }
    if (a === 'ir') irParaPasso(b.dataset.ir);
  });
}

// Leva até o lugar de um dos Primeiros passos
function irParaPasso(ir) {
  if (ir === 'lugar') { abrirLugar(); return; }
  if (ir === 'desenho') { alternarDesenho(true); return; }
  if (ir === 'norte') { if (modo !== 'mapa') trocarModo('mapa'); alternarDesenho(true); irParaNorte(); return; }
  if (ir === 'plano') {
    // fica no canteiro já selecionado, se der para plantar nele
    const atual = zonaPorId(zonaAtiva);
    const z = atual && TIPOS_PLANTAVEIS.includes(atual.tipo) ? atual : estado.zonas.find(x => TIPOS_PLANTAVEIS.includes(x.tipo));
    if (z) { zonaAtiva = z.id; atualizarPaineis(); desenhar(); avisar('Escolha plantas para este canteiro no painel à direita — ou use ✨ Sugerir plano.'); }
    return;
  }
  const antes = modo;
  trocarModo(ir);
  if (antes !== modo) ajustar();
}
