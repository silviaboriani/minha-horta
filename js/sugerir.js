'use strict';

// =====================================================================
//  Minha Horta — "Sugerir plano": o app monta a ordem de plantio do ano
//
//  Para cada canteiro, percorre os meses escolhidos (em ordem, a partir do mês atual) e,
//  sempre que sobra espaço, escolhe plantas que:
//    • estão na época de ir para o canteiro naquele mês
//    • recebem sol suficiente naquele mês
//    • não ficam no canteiro durante as geadas (se forem sensíveis)
//    • não "brigam" com o que está no canteiro ou nos vizinhos ao mesmo tempo
//  e dá preferência às que combinam com as vizinhas, às favoritas e à variedade.
// =====================================================================

const TIPOS_PLANO = ['canteiro'];
const FATIA_MAX = 0.5;      // cada plantio ocupa no máximo metade da área (mais de cada, menos variedade por canteiro)
const FATIA_MIN = 0.15;     // e pelo menos 15% (para não sobrar plantios minúsculos)
const FATIA_MAX_GRANDE = 0.8;   // plantas espaçosas (abóbora, melancia…) podem ocupar quase o canteiro todo
// Plantas que se esparramam ou precisam de muito chão (além das que ocupam ≥ 1,5 m² por pé)
const RAMAS = ['abobora', 'abobora-menina', 'abobora-moranga', 'abobora-cabotia', 'abobora-pescoco', 'melancia', 'melao',
  'batata-doce', 'abobrinha', 'maxixe', 'pepino-caipira', 'mandioca', 'yacon', 'cara', 'inhame', 'milho-verde', 'milho-pipoca'];
const precisaEspaco = p => RAMAS.includes(p.id) || areaDePe(p) >= 1.5;
// Espaçosas cujas ramas podem subir numa treliça ou cerca (em canteiro pequeno, economiza chão)
const SOBE_NA_TRELICA = ['abobora', 'abobora-menina', 'abobora-moranga', 'abobora-cabotia', 'abobora-pescoco', 'melancia', 'melao',
  'maxixe', 'pepino-caipira'];
const podeTrelica = p => SOBE_NA_TRELICA.includes(p.id) || !!p.tutor;
const marcaTrelica = x => x.trelica ? '<span class="trelica-pl" title="Canteiro pequeno: conduza as ramas numa treliça ou cerca">🪜</span>' : '';

// "Ano todo": marca os 12 meses (ou os de "todos") guardando os de antes; desmarcar volta a eles (ou ao mês "padrao")
function alternarAnoTodo(sel, antes, padrao, todos = Array.from({ length: 12 }, (_, i) => i + 1)) {
  if (sel.size < todos.length) return { sel: new Set(todos), antes: new Set(sel) };
  return { sel: antes && antes.size && antes.size < todos.length ? new Set(antes) : new Set([padrao]), antes: null };
}
// "Colher em": o mês de começo do plano não dá (não há tempo); no lugar dele, o mesmo mês do ano que vem (valor 13)
const ANO_QUE_VEM = 13;
const mesDoColher = (x, inicio) => (x === ANO_QUE_VEM ? inicio : x);
const posDoColher = x => (x === ANO_QUE_VEM ? 12 : posNoPlano(x));
const mesesDeColher = inicio => [...Array.from({ length: 11 }, (_, k) => mesMais(inicio, k + 1)), ANO_QUE_VEM];
const BONUS_ESTUFA = 2;     // na escolha, as que dá para começar na bandeja ganham pontos (a estufa sempre tem o que semear)
const LIVRE_MIN = 0.2;      // só procura nova planta se sobrar 20% da área
const NOVAS_POR_MES = 2;
const MAX_NO_CANTEIRO = 2;  // a mesma cultura no máximo 2 vezes por ano no mesmo canteiro
const LIVRE_REPETIR = 0.5;  // só repete cultura de outro canteiro se este ficaria mais da metade vazio

let propostaPlano = null;   // { escopo, zonas: [{ zona, atuais, novas, aplicar }], opcoes }
// As opções voltam a estas a cada vez que a janela abre (como o mês, ao trocar de aba)
const opcoesPadrao = () => ({ manter: true, lista: true, repetir: true,
  por: 'plantar',        // 'plantar': mesesSel são os meses de plantar | 'colher': os meses em que se quer colher
  mesesSel: new Set(),   // meses (1–12) escolhidos; ao abrir, só o mês atual (ou 3 meses depois, para colher)
  mesesAntes: null,      // meses marcados antes de "Ano todo" (para voltar a eles)
  sobra: 'outras',       // espaço que sobra depois das quantidades da casa: outras | livre | adubo
  verMeses: true,        // "📅 ver nos meses" (o padrão): a tabela de 12 meses de cada canteiro (e da estufa)
  grupos: new Set(GRUPOS_SUGESTAO.map(g => g.id)) });
const opcoesPlano = opcoesPadrao();

// Plantas que a pessoa tirou do plano ("não quero plantar")
const semPlano = () => new Set(estado.semPlano || []);
function tirarDoPlano(id, tirar) {
  const s = semPlano();
  if (tirar) s.add(id); else s.delete(id);
  registrar();
  estado.semPlano = [...s];
  mudou();
  if (propostaPlano) regerarPlano();   // também do Catálogo (sem a janela aberta)
}
// × de uma sugestão: sai só ela, e o lugar fica vazio (↻ troca por outra)
const botaoTirar = x => `<button class="tirar-pl" data-tirar-sug="${escapar(chavePulo(x.zonaOrig, x.id, x.inicio))}" title="Tirar ${escapar(x.p.nome)} (o lugar fica vazio)" aria-label="Tirar ${escapar(x.p.nome)} (o lugar fica vazio)">×</button>`;

// ↻ de uma sugestão: troca só ela (a lista e a vista por meses usam o mesmo botão)
const botaoTrocar = x => `<button class="trocar-pl" data-trocar-planta="${escapar(chavePulo(x.zonaOrig, x.id, x.inicio))}" title="Trocar ${escapar(x.p.nome)} por outra sugestão" aria-label="Trocar ${escapar(x.p.nome)} por outra sugestão">↻</button>`;
// ⊘ de uma sugestão: a planta sai do plano de vez (vai para "Fora do plano", e volta pelo ↺ ou pelo Catálogo)
const botaoNunca = x => `<button class="nunca-pl" data-sem-plano="${escapar(x.id)}" title="Não sugerir mais ${escapar(x.p.nome)} (volta em Fora do plano)" aria-label="Não sugerir mais ${escapar(x.p.nome)}">⊘</button>`;

// Plantas que podem entrar no plano com as opções atuais (sem olhar época, sol ou espaço)
function candidatasDoPlano() {
  const fora = semPlano();
  return todasPlantas().filter(p => !fora.has(p.id) && !p.perene && mesesDeIrProCanteiro(p).length && !(p.adubo && p.id !== 'aveia')
    && (!opcoesPlano.lista || !temFavoritos() || naLista(p.id))
    && opcoesPlano.grupos.has(grupoDaPlanta(p)));
}


// Média de horas de sol de cada área, por mês (calculado sob demanda)
function solMedioPorMes() {
  const cache = {};
  return (zonaId, m) => {
    if (!cache[m]) {
      const s = calcularSol(m - 1);
      const soma = {}, n = {};
      estado.celulas.forEach((id, i) => {
        if (!id || Number.isNaN(s.horas[i])) return;
        soma[id] = (soma[id] || 0) + s.horas[i];
        n[id] = (n[id] || 0) + 1;
      });
      cache[m] = Object.fromEntries(Object.keys(soma).map(id => [id, soma[id] / n[id]]));
    }
    return cache[m][zonaId] ?? 12;
  };
}

// A sugestão guardada na horta: abrir de novo mostra a mesma; só muda com "↻ Outra sugestão" ou o ↻ de uma planta.
// pulados: "canteiro|planta|mês" que a pessoa trocou (o plano escolhe a próxima melhor no lugar)
function sugestaoGuardada() {
  if (!estado.sugestao || !Number.isFinite(estado.sugestao.semente)) { estado.sugestao = { semente: novaSemente(), pulados: [] }; salvar(); }
  if (!Array.isArray(estado.sugestao.pulados)) estado.sugestao.pulados = [];
  return estado.sugestao;
}
const chavePulo = (zonaId, id, m) => `${zonaId}|${id}|${m}`;
// As opções que mudam o plano. As sugestões presas (fixas) só valem com as mesmas opções em que foram feitas.
function assinaturaPlano() {
  const o = opcoesPlano, pf = perfilDaHorta();
  return JSON.stringify([propostaPlano.ids, propostaPlano.inicio, o.por, [...o.mesesSel].sort((a, b) => a - b), [...o.grupos].sort(),
    o.manter, o.lista, o.repetir, o.sobra, pf.pessoas, pf.objetivo]);
}
// Depois de um ↻ ou ×, o plano fica travado (só com estas opções): { porZona: as sugestões presas de cada canteiro,
// vagas: ["canteiro|mês"] onde o ↻ põe UMA planta no lugar da que saiu, livres: canteiros que voltam a ser sugeridos,
// tiradas: canteiros que você esvaziou com × }. Fora isso, nada entra nem sai.
function fixasDoPlano() {
  const g = estado.sugestao;
  return g?.fixas && g.fixas.assinatura === assinaturaPlano() ? g.fixas : null;
}
const presasDoPlano = () => (propostaPlano.zonas || []).reduce((o, r) => ({ ...o, [r.zona.id]: r.novas
  .map(x => ({ id: x.id, inicio: x.inicio, qtd: x.qtd, motivos: x.motivos, trelica: !!x.trelica, adubo: !!x.adubo })) }), {});
// ↻ ou × numa sugestão: ela sai (e não volta); as outras ficam presas como estão. ↻ (vazio = false): UMA outra no lugar
function tirarSugestao(k, vazio) {
  const g = sugestaoGuardada(), [zid, , m] = k.split('|'), fx = fixasDoPlano();
  if (!g.pulados.includes(k)) g.pulados.push(k);
  const porZona = presasDoPlano();
  const lugar = { zona: Number(zid), i: Math.max(0, (porZona[zid] || []).findIndex(x => chavePulo(zid, x.id, x.inicio) === k)) };   // a nova entra na mesma linha
  porZona[zid] = (porZona[zid] || []).filter(x => chavePulo(zid, x.id, x.inicio) !== k);
  const tiradas = new Set(fx?.tiradas || []);
  if (vazio) tiradas.add(Number(zid));
  g.fixas = { assinatura: assinaturaPlano(), porZona, vagas: vazio ? [] : [`${zid}|${m}`], livres: [], tiradas: [...tiradas], lugar };
  salvar(); regerarPlano();
}

// Gera a proposta. zonas = áreas a planejar; inicio = mês (1–12) de partida
// Sorte de 0 a 1 que depende só da semente e da chave (canteiro, planta, mês):
// a mesma escolha recebe sempre a mesma sorte, então mudar uma regra e voltar dá o mesmo plano
function sorte(chave) {
  let h = 2166136261 ^ (propostaPlano?.semente || 0);
  for (let i = 0; i < chave.length; i++) h = Math.imul(h ^ chave.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

// Como a planta começa, para ir ao canteiro no mês m (pura): na bandeja da estufa (se dá tempo a partir de mesHoje),
// muda comprada (as de muda sem tempo de bandeja) ou semeada direto no canteiro. semear = mês de semear.
function comoComeca(p, m, mesHoje) {
  const mb = mesesNaBandeja(p);
  if (comecaNaBandeja(p) && (m - mesHoje + 12) % 12 >= mb) return { como: 'estufa', semear: mesMais(m, -mb) };
  if (p.forma === 'muda' && !p.semeadaDireto) return { como: 'comprada', semear: null };
  return { como: 'direto', semear: m };
}

// As escolhas de como começar uma planta que vai ao canteiro no mês m (pura). Vazio quando não há escolha:
// a planta não aceita muda, ou é plantada por pedaço (rama, dente, rebento). Estufa só se dá tempo de semear na bandeja.
function opcoesDeComeco(p, m, mesHoje) {
  if (!aceitaMuda(p) || !semeiaNoCanteiro(p, 'semente')) return [];
  const mb = mesesNaBandeja(p), semear = mesMais(m, -mb), daTempo = (m - mesHoje + 12) % 12 >= mb;
  return [
    { como: 'direto', pode: true, semear: m, texto: 'Semear no canteiro' },
    { como: 'estufa', pode: daTempo, semear, texto: 'Fazer muda na estufa', nota: daTempo ? `semear em ${MESES[semear - 1].toLowerCase()}` : `Já passou (semear em ${MESES_CURTOS[semear - 1]})` },
    { como: 'comprada', pode: true, semear: null, texto: 'Comprar a muda' },
  ];
}

function gerarPlano(zonas, inicio) {
  const an = analiseHorta();
  const sol = solMedioPorMes();
  const geada = mesesGeada();
  const lado = estado.tamanhoCelulaCm / 100;
  const cont = contarCelulas();
  const usadasNoPlano = {};   // id → quantas vezes já apareceu na proposta (variedade na horta)

  // Plantios que já existem em cada área (ou só nas que não serão replanejadas)
  const plantiosPorZona = {};
  for (const z of estado.zonas) {
    const replanejar = zonas.includes(z) && !opcoesPlano.manter;
    plantiosPorZona[z.id] = replanejar ? [] : (an.entradasPorZona[z.id] || []).filter(e => e.p).map(e => {
      const x = an.porZona[z.id]?.plantas.find(q => q.entrada === e.entrada);
      const qtd = e.qtd || x?.sugestao || 0;
      const pl = { id: e.id, p: e.p, inicio: e.inicio, ativos: e.ativos, area: e.pos?.length ? e.posArea : qtd * areaDePe(e.p), atual: true, naTerra: e.naTerra, entrada: e.entrada, qtd: e.qtd, comeco: e.comeco };
      pl.janela = naJanela(pl);
      return pl;
    });
  }

  const candidatas = candidatasDoPlano(), mesHoje = new Date().getMonth() + 1;
  // "Colher em": cada planta só entra no mês de plantar que dá colheita num mês escolhido (mês de plantar → mês de colher)
  const colherEm = {};
  if (opcoesPlano.por === 'colher') {
    for (const p of candidatas) {
      colherEm[p.id] = new Map();
      for (const x of opcoesPlano.mesesSel) {
        const m = mesDePlantarParaColher(p, mesDoColher(x, inicio), inicio);
        if (m && !colherEm[p.id].has(m)) colherEm[p.id].set(m, x);
      }
    }
  }
  const pode = (p, m) => (opcoesPlano.por === 'colher' ? colherEm[p.id].has(m) : mesesDeIrProCanteiro(p).includes(m));
  const casa = !semLimite();   // quantidades pelo perfil da horta (e não pelo espaço)
  const porMes = casa && opcoesPlano.sobra === 'outras' ? 8 : NOVAS_POR_MES;
  const adubos = todasPlantas().filter(p => ADUBOS_VERDES.includes(p.id) && !semPlano().has(p.id));
  const pulados = new Set(propostaPlano?.pulados || []), evitar = new Set(propostaPlano ? estado.sugestao?.evitar || [] : []);
  // Sugestões presas (depois de um ↻): entram de novo como estavam; o plano só preenche o lugar que vagou
  const fx = propostaPlano ? fixasDoPlano() : null, fixas = fx?.porZona || {};
  // travado: só entra planta nova numa vaga do ↻ ou num canteiro livre de novo
  const podeEncher = z => !fx || (fx.livres || []).includes(z.id), usadas = new Set();   // vaga do ↻: uma planta só (nas duas voltas)
  const vaga = (z, m) => !!fx && (fx.vagas || []).includes(`${z.id}|${m}`) && !usadas.has(`${z.id}|${m}`);
  const presasDe = z => (fixas[z.id] || []).map(f => {
    const p = plantaPorId(f.id);
    if (!p || semPlano().has(p.id)) return null;
    const ativos = mesesAtivos(p, f.inicio), qtd = Math.max(0, Number(f.qtd) || 0);
    return { id: p.id, p, inicio: f.inicio, ativos, janela: naJanela({ p, inicio: f.inicio, ativos }), area: qtd * areaDePe(p), qtd,
      motivos: f.motivos || [], trelica: !!f.trelica, ...(f.adubo ? { adubo: true, como: 'direto', semear: f.inicio } : comoComeca(p, f.inicio, mesHoje)) };
  }).filter(Boolean);
  const presas = {};
  for (const z of zonas) { presas[z.id] = presasDe(z); plantiosPorZona[z.id].push(...presas[z.id]); }


  // O maior canteiro da horta serve de régua; os maiores são planejados primeiro,
  // para as plantas espaçosas ficarem com eles
  const areaDe = z => (cont[z.id] || 0) * lado * lado;
  const maior = Math.max(...estado.zonas.filter(z => TIPOS_PLANO.includes(z.tipo)).map(areaDe), ...zonas.map(areaDe), 0.01);
  const resultado = [];
  for (const z of [...zonas].sort((a, b) => areaDe(b) - areaDe(a))) {
    const area = areaDe(z);
    const rel = Math.min(area / maior, area / 10);   // 1 = o maior canteiro, se tiver 10 m² ou mais
    const plantios = plantiosPorZona[z.id];
    const vizinhas = [...(an.viz[z.id] || [])];
    const novas = [...presas[z.id]];
    // espaço e vizinhas contam o ano que se repete (como o aviso de "plantas demais" do canteiro): o que vai
    // ao canteiro em out ainda ocupa jan; a janela (x.janela) é só para desenhar a linha do tempo
    const usoNoMes = m => plantios.reduce((s, x) => s + (x.ativos.has(m) ? x.area : 0), 0);

    // Duas voltas pelo ano: primeiro poucas por mês (o ano todo tem vez — também as mudas da estufa, que só
    // dá para plantar uns meses à frente); depois, se é para preencher, completa o espaço que sobrou
    const voltas = porMes > NOVAS_POR_MES ? [NOVAS_POR_MES, porMes] : [porMes];
    for (const [volta, limite] of voltas.entries()) for (let k = 0; k < 12; k++) {
      const m = mesMais(inicio, k);
      if (opcoesPlano.por === 'plantar' && !opcoesPlano.mesesSel.has(m)) continue;   // só nos meses escolhidos
      const umaVaga = vaga(z, m), jaNoMes = novas.filter(x => x.inicio === m && !x.adubo).length;
      if (!podeEncher(z) && !umaVaga) continue;   // travado depois de ↻ ou ×
      if (umaVaga) usadas.add(`${z.id}|${m}`);
      for (let tentativa = jaNoMes; tentativa < (umaVaga ? jaNoMes + 1 : limite); tentativa++) {
        if (area - usoNoMes(m) < area * LIVRE_MIN) break;
        let melhor = null, melhorRepetida = null;
        for (const p of candidatas) {
          if (!pode(p, m) || pulados.has(chavePulo(z.id, p.id, m))) continue;
          const ativos = mesesAtivos(p, m);
          if (p.geada && geada.some(g => ativos.has(g))) continue;
          if (sol(z.id, m) < p.sol - 0.5) continue;
          const janela = naJanela({ p, inicio: m, ativos });
          const junto = plantios.filter(x => seCruzam(ativos, x.ativos));
          if (junto.some(x => x.id === p.id || saoInimigas(p.id, x.id))) continue;
          const juntoViz = vizinhas.flatMap(v => plantiosPorZona[v] || []).filter(x => seCruzam(ativos, x.ativos));
          if (juntoViz.some(x => saoInimigas(p.id, x.id))) continue;
          // espaço livre em todos os meses em que ela fica no canteiro
          const livre = Math.min(...[...ativos].map(mm => area - usoNoMes(mm)));
          const grande = precisaEspaco(p);
          let fatia = Math.min(livre, area * (grande ? FATIA_MAX_GRANDE : FATIA_MAX)), qtd;
          if (casa) {
            // o que a casa precisa, sem passar do que cabe
            const alvo = quantidadeAlvo(p);
            qtd = Math.min(alvo, Math.floor(fatia / areaDePe(p) + 1e-9));
            if (qtd < 1 || qtd < Math.min(alvo, minPes(p))) continue;
            fatia = qtd * areaDePe(p);
          } else {
            // nada de "sobrinhas": cada plantio precisa de pelo menos 15% da área (ou 1 pé, se for planta grande)
            if (fatia < Math.min(area * FATIA_MIN, areaDePe(p))) continue;
            if (fatia < area * FATIA_MIN && areaDePe(p) < area * FATIA_MIN) continue;
            qtd = Math.floor(fatia / areaDePe(p) + 1e-9);
            if (qtd < minPes(p)) continue;
          }

          const amigas = [...new Set(junto.filter(x => saoAmigas(p.id, x.id)).map(x => x.id))];
          const amigasViz = [...new Set(juntoViz.filter(x => saoAmigas(p.id, x.id)).map(x => x.id))];
          const vezesAqui = plantios.filter(x => x.id === p.id).length;
          if (vezesAqui >= MAX_NO_CANTEIRO) continue;
          const categoriaNova = !junto.some(x => x.p.cat === p.cat);   // variedade: folha + raiz + fruto…
          // rotação: mesma família logo depois, ou no histórico do diário
          const rotacao = conflitoRotacao(z.id, p, m, ativos, plantios.map(x => ({ ...x, entrada: x.entrada || '' })), null);
          // Mesma cultura em outro canteiro, nos mesmos meses: evitar ao máximo
          // (flores companheiras podem estar em vários canteiros: não contam como repetidas)
          const emOutros = p.cat === 'flores' ? 0 : Object.entries(plantiosPorZona).filter(([zid, lista]) =>
            Number(zid) !== z.id && lista.some(x => x.id === p.id && seCruzam(ativos, x.ativos))).length;
          const pontos = 2 * amigas.length + 0.5 * Math.min(3, amigasViz.length) + (naLista(p.id) ? 1 : 0)
            + (categoriaNova ? 1.5 : 0) - 3 * vezesAqui - 2 * emOutros - 1.5 * (usadasNoPlano[p.id] || 0) - (evitar.has(baseDe(p)) ? 12 : 0) - (rotacao ? 4 : 0) + (mesesBons(p).includes(m) ? 2 : 0) + sorte(`${z.id}|${p.id}|${m}`) * 2
            + (grande ? 9 * rel - 5 : 0)   // espaçosa: prefere os canteiros grandes, evita os pequenos
            + (comoComeca(p, m, mesHoje).como === 'estufa' ? BONUS_ESTUFA : 0);   // sempre ter o que começar na estufa
          const noGrande = grande && 9 * rel - 5 > 0;
          const opcao = { p, ativos, janela, qtd, fatia, amigas, amigasViz, pontos, noGrande, trelica: grande && !noGrande && podeTrelica(p) };
          // repetida só como último recurso, e espaçosa repetida só em canteiro grande
          if (emOutros) { if (!(grande && !noGrande) && (!melhorRepetida || pontos > melhorRepetida.pontos)) melhorRepetida = opcao; }
          else if (!melhor || pontos > melhor.pontos) melhor = opcao;
        }
        // Cultura que já está em outro canteiro só entra se não houver alternativa e o canteiro ficaria muito vazio
        if (!melhor && melhorRepetida && opcoesPlano.repetir && area - usoNoMes(m) >= area * LIVRE_REPETIR) melhor = melhorRepetida;
        if (!melhor) break;
        const { p, ativos, janela, qtd, amigas, amigasViz, noGrande, trelica } = melhor;
        const motivos = [`época de plantar em ${MESES[m - 1].toLowerCase()}`, `${fmt(sol(z.id, m), 1)} h de sol`];
        if (opcoesPlano.por === 'colher') {
          const x = colherEm[p.id].get(m);
          motivos.unshift(`para ${ehFlor(p) ? 'ter flores' : 'colher'} em ${MESES[mesDoColher(x, inicio) - 1].toLowerCase()}${x === ANO_QUE_VEM ? ' do ano que vem' : ''}`);
        }
        if (noGrande) motivos.push('precisa de espaço: vai num canteiro grande');
        if (trelica) motivos.push('canteiro pequeno: conduza as ramas numa treliça ou cerca para economizar chão');
        if (amigas.length) motivos.push(`combina com ${amigas.map(nomePlanta).join(', ')}`);
        if (amigasViz.length) motivos.push(`vizinha de ${amigasViz.slice(0, 3).map(nomePlanta).join(', ')}`);
        const nova = { id: p.id, p, inicio: m, ativos, janela, area: qtd * areaDePe(p), qtd, motivos, trelica, ...comoComeca(p, m, mesHoje) };
        plantios.push(nova);
        novas.push(nova);
        usadasNoPlano[p.id] = (usadasNoPlano[p.id] || 0) + 1;
      }
      if (volta === voltas.length - 1 && podeEncher(z) && casa && opcoesPlano.sobra === 'adubo' && area - usoNoMes(m) >= area * LIVRE_MIN) {
        for (const p of adubos) {
          if (!mesesDeIrProCanteiro(p).includes(m) || sol(z.id, m) < p.sol - 0.5 || pulados.has(chavePulo(z.id, p.id, m))) continue;
          const ativos = mesesAtivos(p, m);
          if (p.geada && geada.some(g => ativos.has(g))) continue;
          const janela = naJanela({ p, inicio: m, ativos });
          if (plantios.some(x => x.id === p.id && seCruzam(ativos, x.ativos))) continue;
          const livre = Math.min(...[...ativos].map(mm => area - usoNoMes(mm)));
          const qtd = Math.floor(livre / areaDePe(p) + 1e-9);
          if (qtd < 1 || livre < area * LIVRE_MIN) continue;
          const nova = { id: p.id, p, inicio: m, ativos, janela, area: qtd * areaDePe(p), qtd, adubo: true,
            motivos: ['adubação verde no espaço que sobrou', 'corte na floração e deixe a palha sobre o solo'], como: 'direto', semear: m };
          plantios.push(nova);
          novas.push(nova);
          break;
        }
      }
    }
    resultado.push({ zona: z, atuais: plantios.filter(x => x.atual), novas, aplicar: true });
  }
  return zonas.map(z => resultado.find(r => r.zona === z));   // de volta à ordem da lista
}

// ---------------------------------------------------------------------
//  Janela de pré-visualização
// ---------------------------------------------------------------------

function abrirSugestaoPlano(escopo) {
  const zonas = escopo === 'horta'
    ? estado.zonas.filter(z => TIPOS_PLANO.includes(z.tipo)).sort(ordemNome)
    : [zonaPorId(zonaAtiva)].filter(Boolean);
  if (!zonas.length) { avisarErro('Não há canteiros para planejar.'); return; }
  const inicio = mesSol + 1;
  propostaPlano = { escopo, ids: zonas.map(z => z.id), inicio, editadas: {}, fora: new Set() };
  Object.assign(opcoesPlano, opcoesPadrao());   // sempre abre com as opções de sempre, na lista
  opcoesPlano.mesesSel = new Set([mesPadraoDoPlano(opcoesPlano.por)]);
  regerarPlano();
  $('modalPlano').classList.remove('oculto');
}

// Mês marcado ao abrir (e ao voltar de "Ano todo"): plantar agora / colher daqui a 3 meses
const mesPadraoDoPlano = por => mesMais(propostaPlano.inicio, por === 'colher' ? 3 : 0);
const novaSemente = () => Math.floor(Math.random() * 1e9);
const chaveEditada = (r, x) => `${x.zonaOrig ?? r.zona.id}|${x.id}|${x.inicio}`;   // a do canteiro sugerido, mesmo se trocado

// As plantas da proposta, sem a ordem: "canteiro|planta|mês" (pura)
const baseDe = p => p.base || p.id;   // variedades da mesma planta (milho-verde e milho-pipoca) contam como uma
const combinacaoDoPlano = zonas => zonas.flatMap(r => r.novas.map(x => `${r.zona.id}|${baseDe(x.p)}|${x.inicio}`)).sort().join();
// ↻ do canteiro: sugere de novo só ali, sem as que estavam (nem as que você tirou); os outros canteiros ficam como estão
function refazerCanteiro(zid) {
  const g = sugestaoGuardada(), fx = fixasDoPlano(), porZona = presasDoPlano();
  for (const x of porZona[zid] || []) { const k = chavePulo(zid, x.id, x.inicio); if (!g.pulados.includes(k)) g.pulados.push(k); }
  porZona[zid] = [];
  g.fixas = { assinatura: assinaturaPlano(), porZona, vagas: [], livres: [zid], tiradas: (fx?.tiradas || []).filter(z => z !== zid) };
  salvar(); regerarPlano();
  const r = propostaPlano.zonas.find(q => q.zona.id === zid);
  if (r && !r.novas.length) avisoNoPlano(`Nada mais serve no ${r.zona.nome}. Para ver de novo as que saíram, use ↻ Outra sugestão.`);
}
// ↻ Outra sugestão: sorteia de novo até vir outra combinação (algumas tentativas); se não houver, avisa
function outraSugestao() {
  // evita as que já apareceram nos cliques seguidos (não só as da última), para não ficar indo e voltando entre duas
  const agora = propostaPlano.zonas.flatMap(r => r.novas.map(x => baseDe(x.p)));
  const antes = combinacaoDoPlano(propostaPlano.zonas), evitar = [...new Set([...(estado.sugestao?.evitar || []), ...agora])].slice(-30);   // as 30 mais recentes
  propostaPlano.editadas = {};
  for (let i = 0; i < 6; i++) {
    estado.sugestao = { semente: novaSemente(), pulados: [], evitar, como: estado.sugestao?.como };   // as da sugestão anterior perdem pontos; as escolhas de como começar ficam
    regerarPlano();
    if (combinacaoDoPlano(propostaPlano.zonas) !== antes) { salvar(); return; }
  }
  salvar();
  if (antes) avisoNoPlano('Única combinação com estas opções. Dá para mudar as quantidades, os tipos ou os meses.');
}
// Aviso dentro da janela, junto dos botões (some na próxima mudança)
function avisoNoPlano(msg) { propostaPlano.aviso = msg; renderModalPlano(); }
function regerarPlano() {
  propostaPlano.aviso = '';
  const guardada = sugestaoGuardada();
  propostaPlano.semente = guardada.semente; propostaPlano.pulados = guardada.pulados;
  const zonas = propostaPlano.ids.map(zonaPorId).filter(Boolean);
  propostaPlano.ordem = ordemMeses(propostaPlano.inicio);
  propostaPlano.zonas = gerarPlano(zonas, propostaPlano.inicio);
  const fx = fixasDoPlano();
  for (const r of propostaPlano.zonas) {
    // travado (depois de ↻/×): as presas na ordem em que estavam; a que entrou pelo ↻ fica na linha da que saiu
    if (fx) {
      const presas = (fx.porZona[r.zona.id] || []).map(q => chavePulo(r.zona.id, q.id, q.inicio));
      const pos = x => presas.indexOf(chavePulo(r.zona.id, x.id, x.inicio));
      const velhas = r.novas.filter(x => pos(x) >= 0).sort((a, b) => pos(a) - pos(b)), novas = r.novas.filter(x => pos(x) < 0);
      const i = fx.lugar?.zona === r.zona.id ? Math.min(fx.lugar.i, velhas.length) : velhas.length;
      velhas.splice(i, 0, ...novas);
      r.novas = velhas;
    }
    r.novas.sort((a, b) => posNoPlano(a.inicio) - posNoPlano(b.inicio));
    r.aplicar = !propostaPlano.fora.has(r.zona.id);
    for (const x of r.novas) {
      x.zonaOrig = r.zona.id;
      const q = propostaPlano.editadas[chaveEditada(r, x)];
      if (q !== undefined) { x.qtd = q; x.area = q * areaDePe(x.p); }
      // como começar, escolhido pela pessoa no menuzinho do mês de plantar (fica guardado na sugestão)
      const esc = !x.adubo && estado.sugestao?.como?.[chaveEditada(r, x)];
      const op = esc && opcoesDeComeco(x.p, x.inicio, new Date().getMonth() + 1).find(o => o.como === esc && o.pode);
      if (op) { x.como = op.como; x.semear = op.semear; }
    }
  }
  renderModalPlano();
}

// Caixinha de quantidade (0 = não plantar)
const caixaQtd = (x, chave) => `<input type="number" class="qtd-plano" min="0" step="1" value="${x.qtd}" data-qtd-plano="${chave}" title="Quantos pés (0 = não plantar)">`;
// Todas as novas, com a chave "zona:índice"
const todasNovas = pr => pr.zonas.flatMap((r, i) => r.novas.map((x, j) => ({ x, r, chave: `${i}:${j}` })));

// Barrinha de espaço ocupado por mês (prévia por canteiro)
function linhaEspaco(r) {
  const cont = contarCelulas();
  const lado = estado.tamanhoCelulaCm / 100;
  const area = (cont[r.zona.id] || 0) * lado * lado;
  if (!area) return '';
  const todos = [...r.atuais, ...r.novas.filter(x => x.qtd > 0)];
  const { ordem } = propostaPlano;
  return `<tr class="espaco"><th>espaço ocupado</th>${ordem.map(i => {
    const uso = todos.reduce((s, x) => s + (naJanela(x).has(i + 1) ? (x.area || 0) : 0), 0);
    const pct = Math.round(uso / area * 100);
    return `<td class="${i === 0 && ordem[0] !== 0 ? 'virada' : ''}" title="${MESES[i]}: ${pct}% do canteiro"><i class="${pct > 100 ? 'mal' : ''}" style="height:${Math.min(100, pct)}%"></i></td>`;
  }).join('')}</tr>`;
}

// Ano do primeiro mês do plano (um mês que já passou neste ano é do ano que vem)
function anoDoPlano(pr) {
  const hoje = new Date();
  return hoje.getFullYear() + (pr.inicio < hoje.getMonth() + 1 ? 1 : 0);
}

// Posição de um mês (1–12) na linha do tempo do plano (0 = primeiro mês)
const posNoPlano = m => (m - propostaPlano.inicio + 12) % 12;
// Meses (1–12) em que o plantio ocupa o canteiro dentro da linha do tempo do plano
const naJanela = x => new Set([...x.ativos].filter(m => mostrarMes(x, m - 1)));

// O calendário do plano é uma linha do tempo de 12 meses, não um ano que se repete:
// esconde os meses em que o ciclo "voltaria" (ex.: plantada em out → não reaparece em nov–dez do começo)
function mostrarMes(x, i) {
  const { ordem } = propostaPlano;
  const pos = ordem.indexOf(i), posInicio = ordem.indexOf(x.inicio - 1);
  // perene: o ano todo só se já está na terra; planejada, aparece a partir do mês de plantar (como no calendário)
  if (x.p.perene) return !!x.naTerra || pos >= posInicio;
  // já no canteiro (plantio no Diário), antes do começo do plano: vai até acabar o ciclo atual
  if (x.atual && x.naTerra && x.ativos.has(ordem[0] + 1) && posInicio > 0) return pos < posInicio;
  return pos >= posInicio;
}

// Estufa na sugestão: como um canteiro — cada planta que começa na bandeja, com os meses na bandeja (🌰 semear)
// e o mês de ir ao canteiro (➜). Só as que vão ser plantadas (quantidade > 0, canteiro marcado).
// Tabela de bandejas (a mesma na sugestão e na aba Estufa). itens: [{ x: { id, p, semear, inicio }, qtd, zona }]
// Uma bandeja = a mesma planta semeada e transplantada nos mesmos meses (junta os canteiros). As bandejas da mesma
// planta ficam juntas: a 1ª linha com o nome, as outras logo abaixo, sem repetir o nome.
function bandejasDe(itens, ordem) {
  const pos = m => ordem.indexOf(m - 1);
  const l = [...itens].sort((a, b) => pos(a.x.semear) - pos(b.x.semear) || a.x.p.nome.localeCompare(b.x.p.nome, 'pt'));
  const bandejas = new Map();
  for (const { x, qtd, zona } of l) {
    const k = x.id + '|' + x.semear + '|' + x.inicio;
    const b = bandejas.get(k) || { x, pes: 0, zonas: [] };
    b.pes += qtd; b.zonas.push(zona); bandejas.set(k, b);
  }
  return [...bandejas.values()];
}
function tabelaBandejas(itens, ordem, cab) {
  const bandejas = bandejasDe(itens, ordem), l = itens;
  const linhas = new Map();
  for (const b of bandejas) {
    if (!linhas.has(b.x.id)) linhas.set(b.x.id, []);
    linhas.get(b.x.id).push(b);
  }
  const naBandeja = (x, m) => (m - x.semear + 12) % 12 < (x.inicio - x.semear + 12) % 12;
  const linha = (b, primeira) => {
    const { x, pes, zonas } = b, cel = celulasPara(pes);
    const tds = ordem.map(i => {
      const m = i + 1, virada = ordem[0] !== 0 && i === 0 ? ' virada' : '';
      if (m === x.semear) return `<td class="bandeja${virada}" title="${MESES[i]}: semear ${cel} células na bandeja">🌰<small class="cel-es">${cel}</small></td>`;
      if (m === x.inicio) return `<td class="plantar${virada}" title="${MESES[i]}: transplantar para ${escapar(zonas.join(', '))}">➜</td>`;
      if (naBandeja(x, m)) return `<td class="bandeja${virada}" title="${MESES[i]}: crescendo na bandeja"></td>`;
      return `<td class="${virada.trim()}"></td>`;
    }).join('');
    const nome = primeira ? `<span class="nome-pl" title="${escapar(x.p.nome)}">${escapar(x.p.emoji)} ${escapar(x.p.nome)}</span>` : '<span class="nome-pl"></span>';
    return `<tr class="nova ${primeira ? '' : 'mesma-planta'}"><th><div class="linha-pl">${nome}
      <span class="quando" title="vai para ${escapar(zonas.join(', '))}">➜ ${escapar(zonas[0])}${zonas.length > 1 ? ` +${zonas.length - 1}` : ''}</span></div></th>${tds}</tr>`;
  };
  return { n: bandejas.length, html: l.length ? `<table class="gantt compacta preview">${cab}${[...linhas.values()].map(bs => bs.map((b, k) => linha(b, k === 0)).join('')).join('')}</table>` : '' };
}
const itensDaEstufa = pr => todasNovas(pr).filter(({ x, r }) => x.como === 'estufa' && x.qtd > 0 && r.aplicar).map(({ x, r }) => ({ x, qtd: x.qtd, zona: r.zona.nome }));
// Estufa em lista (no começo da lista): cada bandeja sob o mês de semear — células e para onde vai
function listaEstufa(pr, tituloMes) {
  const bs = bandejasDe(itensDaEstufa(pr), pr.ordem);
  if (!bs.length) return '';
  return `<div class="bloco-plano bloco-estufa-lista"><div class="bloco-topo"><b>🪴 Estufa</b></div>
    ${bs.map((b, k) => (k === 0 || bs[k - 1].x.semear !== b.x.semear ? tituloMes(b.x.semear) : '') + `<div class="linha-sug es-sug"><span></span>
      <span class="nome-pl" title="${escapar(b.x.p.nome)}">${escapar(b.x.p.emoji)} ${escapar(b.x.p.nome)}</span>
      <span class="qtd-ja" title="Células na bandeja">🌰 ${celulasPara(b.pes)}</span>
      <span class="tag-como na-estufa" title="A muda vai para ${escapar(b.zonas.join(', '))} em ${MESES[b.x.inicio - 1].toLowerCase()}">➜ ${escapar(b.zonas[0])}${b.zonas.length > 1 ? ` +${b.zonas.length - 1}` : ''} · ${MESES_CURTOS[b.x.inicio - 1].toLowerCase()}</span><span></span></div>`).join('')}
  </div>`;
}
function blocoEstufa(pr, cab) {
  const itens = itensDaEstufa(pr);
  const t = tabelaBandejas(itens, pr.ordem, cab);
  return `<div class="bloco-plano bloco-estufa">
      <div class="bloco-topo"><b>🪴 Estufa</b><span class="nota">${t.n ? `${t.n} ${plural(t.n, 'bandeja', 'bandejas')} — 🌰 semeie no mês marcado (o número é de células); ➜ a muda vai para o canteiro` : 'nada começa na estufa nesta sugestão'}</span></div>
      ${t.html}
    </div>`;
}
// Quando colhe (ou floresce), na linha do tempo do plano: "mar–abr"
function colheitaDoPlantio(x) {
  const ms = Array.from({ length: 12 }, (_, k) => mesMais(x.inicio, k)).filter(m => statusNoMes(x.p, x.inicio, m) === 'colher');
  if (!ms.length) return '';
  const de = MESES_CURTOS[ms[0] - 1].toLowerCase(), ate = MESES_CURTOS[ms[ms.length - 1] - 1].toLowerCase();
  return de === ate ? de : `${de}–${ate}`;
}
// Como começa, em poucas palavras (a etiqueta da linha)
function etiquetaComo(x) {
  if (x.adubo) return '<span class="tag-como direto" title="Adubação verde: semeie no canteiro">🌱 adubo verde</span>';
  if (x.como === 'estufa') return `<span class="tag-como na-estufa" title="Semeie na bandeja da estufa; a muda vai para o canteiro em ${MESES[x.inicio - 1].toLowerCase()}">🪴 estufa: semear ${x.semear === new Date().getMonth() + 1 ? 'já' : 'em ' + MESES_CURTOS[x.semear - 1].toLowerCase()}</span>`;
  if (x.como === 'comprada') return '<span class="tag-como comprada" title="Compre a muda pronta (não dá tempo de fazer na estufa)">🛒 comprar muda</span>';
  return '<span class="tag-como direto" title="Semeie direto no canteiro">🌱 semear no canteiro</span>';
}
function linhaDaSugestao(x, chave, r) {
  const col = colheitaDoPlantio(x), flor = ehFlor(x.p);
  return `<div class="linha-sug ${x.qtd ? '' : 'zerada'}">
    <span class="acoes-sug">${botaoTrocar(x)}${botaoTirar(x)}${botaoNunca(x)}</span>
    <span class="nome-pl" title="${escapar(x.p.nome)}: ${escapar(x.motivos.join(' · '))}">${escapar(x.p.emoji)} ${escapar(x.p.nome)}${marcaTrelica(x)}</span>
    ${caixaQtd(x, chave)}
    ${etiquetaComo(x)}
    <span class="tag-colhe ${flor ? 'flor' : ''}" title="${flor ? 'Flores' : 'Colheita'}">${col ? `${flor ? '🌸' : '🧺'} ${col}` : ''}</span>
  </div>`;
}

// Meses (0–11) em que a muda fica na bandeja: do mês de semear até o mês antes de ir para o canteiro (pura)
function mesesNaBandejaDe(x) {
  if (x.como !== 'estufa' || !x.semear) return null;
  const meses = new Set();
  for (let m = x.semear; m !== x.inicio; m = mesMais(m, 1)) meses.add(m - 1);
  return meses;
}

// No mês de plantar de uma sugestão: clicar abre o menuzinho de como começar (quando há escolha)
function plantarDaSugestao(x, chave) {
  if (x.adubo || !opcoesDeComeco(x.p, x.inicio, new Date().getMonth() + 1).length) return semEscolhaDeComeco(x.p, x.adubo);
  const agora = { direto: 'Semear no canteiro', estufa: 'Muda da estufa', comprada: 'Muda comprada' }[x.como] || '';
  return { attrs: `data-como-plano="${chave}"`, titulo: `${agora} — clique para mudar` };
}
// O menuzinho de como começar, perto da célula clicada (no ✨ Sugerir e no calendário do canteiro).
// valor(o): o que vai em data-escolher-como ("plano|zona:índice|como" ou "cal|zona|entrada|como")
function abrirMenuComoEm(td, p, mes, atual, valor) {
  fecharMenuComo();
  const ICONES_COMO = { direto: ICONE_SEMENTE, estufa: ICONE_ESTUFA, comprada: ICONE_BROTO };
  const ops = opcoesDeComeco(p, mes, new Date().getMonth() + 1);
  const menu = document.createElement('div');
  menu.className = 'menu-como';
  menu.innerHTML = `<p class="nota">${escapar(p.nome)} em ${MESES[mes - 1].toLowerCase()}: como começa?</p>${ops.map(o => `
    <button class="op-como op-${o.como} ${o.como === atual ? 'on' : ''}" ${o.pode ? `data-escolher-como="${escapar(valor(o))}"` : 'disabled'}>
      <span class="ic">${ICONES_COMO[o.como]}</span><span class="tx">${o.texto}${o.nota ? `<span class="nota">${o.nota}</span>` : ''}</span>${o.como === atual ? '<span class="ok">✓</span>' : ''}</button>`).join('')}`;
  document.body.appendChild(menu);
  const c = td.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(c.left, innerWidth - w - 8)) + 'px';
  menu.style.top = (c.bottom + 4 + h > innerHeight ? c.top - h - 4 : c.bottom + 4) + 'px';
}
// Sem escolha de como começar: clicar explica (em vez de parecer que não funcionou)
function semEscolhaDeComeco(p, adubo) {
  const texto = adubo ? 'Adubação verde: vai direto para o canteiro, por semente.'
    : semeiaNoCanteiro(p, 'semente') ? 'Vai direto para o canteiro, por semente (não se faz muda).' : 'Vai direto para o canteiro (rama, dente ou pedaço da planta).';
  return { attrs: `data-como-info="${escapar(texto)}"`, titulo: texto };
}
function abrirInfoComo(td) {
  fecharMenuComo();
  const menu = document.createElement('div');
  menu.className = 'menu-como so-info';
  menu.innerHTML = `<p class="nota">${escapar(td.dataset.comoInfo)}</p>`;
  document.body.appendChild(menu);
  const c = td.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(c.left, innerWidth - w - 8)) + 'px';
  menu.style.top = (c.bottom + 4 + h > innerHeight ? c.top - h - 4 : c.bottom + 4) + 'px';
}
function abrirMenuComo(td) {
  const chave = td.dataset.comoPlano, [zi, j] = chave.split(':').map(Number), x = propostaPlano.zonas[zi].novas[j];
  abrirMenuComoEm(td, x.p, x.inicio, x.como, o => `plano|${chave}|${o.como}`);
}
const fecharMenuComo = () => document.querySelectorAll('.menu-como').forEach(m => m.remove());
function escolherComo(v) {
  const [onde, ...resto] = v.split('|');
  if (onde === 'cal') {   // planta que já está no canteiro (calendário, cartão ou linha "atual" do ✨ Sugerir)
    escolherComeco(Number(resto[0]), decodeURIComponent(resto[1]), resto[2]); fecharMenuComo();
    if (propostaPlano) renderModalPlano();   // mostra a escolha e o aviso
    return;
  }
  const [chave, como] = resto, [zi, j] = chave.split(':').map(Number), r = propostaPlano.zonas[zi], x = r.novas[j];
  const g = estado.sugestao || (estado.sugestao = { semente: novaSemente(), pulados: [] });
  g.como = { ...(g.como || {}), [chaveEditada(r, x)]: como };
  salvar(); fecharMenuComo(); regerarPlano();
  const novo = todasNovas(propostaPlano).find(q => q.chave === chave)?.x;
  if (como === 'estufa' && novo?.como === 'estufa') avisoNoPlano(`${novo.p.nome}: adicionada à Estufa — semear em ${MESES[novo.semear - 1].toLowerCase()}.`);
}

function linhaPreview(x, nova, chave, zona) {
  // a que já está no canteiro: a entrada de verdade (com a escolha de como começa, que dá para mudar aqui mesmo)
  const real = !nova && zona && (analiseHorta().entradasPorZona[zona.id] || []).find(q => q.entrada === x.entrada);
  const e = real || { p: x.p, inicio: x.inicio, comeco: x.como ? (x.como === 'direto' ? 'semente' : 'muda') : x.comeco };
  const qtd = nova ? ` ${caixaQtd(x, chave)}` : (x.qtd ? ` <small>×${x.qtd}</small>` : '');
  return `<tr class="${nova ? 'nova' : 'atual'} ${nova && !x.qtd ? 'zerada' : ''}"><th title="${nova ? '' : 'já está no canteiro'}">
      <div class="linha-pl">${nova ? botaoTrocar(x) + botaoTirar(x) + botaoNunca(x) : ''}<span class="nome-pl" title="${escapar(x.p.nome)}${nova ? `: ${escapar(x.motivos.join(' · '))}` : ''}">${escapar(x.p.emoji)} ${escapar(x.p.nome)}</span>${nova ? marcaTrelica(x) : ''}${qtd}
      <span class="quando">${nova ? MESES_CURTOS[x.inicio - 1] : 'atual'}</span></div></th>${celulasAno(e, propostaPlano.ordem, i => mostrarMes(x, i), real ? bandejaDoCanteiro(real) : mesesNaBandejaDe(x), nova ? plantarDaSugestao(x, chave) : real ? plantarDoCanteiro(zona, real) : null)}</tr>`;
}

function renderModalPlano() {
  const pr = propostaPlano;
  const sel = opcoesPlano.mesesSel;
  // colunas a partir do mês atual; uma linha com o ano em cima (2026 | 2027)
  const { ordem } = pr;
  const foraDoPlano = todasPlantas().filter(p => semPlano().has(p.id));
  const ano = anoDoPlano(pr), virada = ordem[0] !== 0;
  const rotAno = (i, k) => k === 0 ? `<small class="ano">${ano}</small>` : virada && i === 0 ? `<small class="ano">${ano + 1}</small>` : '';
  const cab = `<tr><th></th>${ordem.map((i, k) => `<th class="${sel.has(i + 1) ? 'janela' : ''} ${virada && i === 0 ? 'virada' : ''}">${rotAno(i, k)}${MESES_CURTOS[i]}</th>`).join('')}</tr>`;
  // em ordem a partir do mês atual (novembro, dezembro, janeiro…)
  const colher = opcoesPlano.por === 'colher';
  const escolhidos = [...sel].sort((a, b) => posDoColher(a) - posDoColher(b));
  const nomeMes = m => (m === ANO_QUE_VEM ? `${MESES[pr.inicio - 1].toLowerCase()} de ${ano + 1}` : MESES[m - 1].toLowerCase());
  const nomesMeses = l => l.map(nomeMes).join(', ').replace(/, ([^,]*)$/, ' e $1');
  const novasTodas = pr.zonas.flatMap(r => r.novas);
  // para colher em m: plantada antes de m na linha do tempo do plano (o 1º mês do plano, para colher, é o do ano que vem)
  const antesDe = (x, m) => posNoPlano(x.inicio) < posDoColher(m);
  const comNovas = new Set(colher ? escolhidos.filter(m => novasTodas.some(x => antesDe(x, m) && statusNoMes(x.p, x.inicio, mesDoColher(m, pr.inicio)) === 'colher')) : novasTodas.map(x => x.inicio));
  const vazios = escolhidos.filter(m => !comNovas.has(m));
  const varios = pr.zonas.length > 1, mesHoje = new Date().getMonth() + 1, anoHoje = new Date().getFullYear();
  const anoDe = m => ano + (virada && m < pr.inicio ? 1 : 0);
  const tituloMes = m => `<div class="mes-sug ${m === mesHoje && anoDe(m) === anoHoje ? 'agora' : ''}">${MESES[m - 1]} de ${anoDe(m)}${m === mesHoje && anoDe(m) === anoHoje ? ' · agora' : ''}</div>`;
  const marcar = (r, i) => varios ? `<label class="check"><input type="checkbox" data-aplicar-zona="${i}" ${r.aplicar ? 'checked' : ''}> <b>${escapar(r.zona.nome)}</b></label>` : `<b>${escapar(r.zona.nome)}</b>`;
  // o que já está no canteiro: no topo, apagado e sem botões (só para ver tudo o que vai ter ali)
  const linhaJaTem = x => { const col = colheitaDoPlantio(x), flor = ehFlor(x.p);
    return `<div class="linha-sug ja-tem"><span></span><span class="nome-pl" title="Já está no canteiro">${escapar(x.p.emoji)} ${escapar(x.p.nome)}</span><span class="qtd-ja">${x.qtd ? '×' + x.qtd : ''}</span><span class="tag-como ja">no canteiro</span><span class="tag-colhe ${flor ? 'flor' : ''}">${col ? `${flor ? '🌸' : '🧺'} ${col}` : ''}</span></div>`; };
  // As linhas de um canteiro, sob o mês: o que já está nele (na terra: no 1º mês do plano) primeiro, depois as sugestões
  // o que já está e as sugestões, juntos por mês; nas duas vistas.
  // O que já está no canteiro no 1º mês do plano (na terra, ou plantado antes e ainda ali, como uma perene) conta nesse mês
  const naTerraNoInicio = x => !!x.naTerra;   // como na grade: o que só está planejado aparece no mês de plantar
  const porMes = r => [...r.atuais.map(x => ({ x, ja: true, m: naTerraNoInicio(x) ? pr.inicio : x.inicio })), ...r.novas.map((x, j) => ({ x, j, m: x.inicio }))]
    .sort((a, b) => posNoPlano(a.m) - posNoPlano(b.m) || !!b.ja - !!a.ja);
  const linhasDoCanteiro = (r, i) => {
    const itens = porMes(r);
    return itens.map((it, k) => (k === 0 || itens[k - 1].m !== it.m ? tituloMes(it.m) : '') + (it.ja ? linhaJaTem(it.x) : linhaDaSugestao(it.x, `${i}:${it.j}`, r))).join('');
  };

  // Vista normal: uma lista curta por canteiro; os canteiros sem novidade numa linha só, no fim
  // Nada novo em nenhum canteiro: uma mensagem só (sem repetir "Sem novidade" e "Nada novo em…")
  // canteiros que você esvaziou com ×: continuam na lista, com "vazio"
  const tiradas = fixasDoPlano()?.tiradas || [], esvaziado = r => !r.novas.length && tiradas.includes(r.zona.id);
  const nadaNovo = sel.size && opcoesPlano.grupos.size && !novasTodas.length && !pr.zonas.some(esvaziado);
  const ocupados = opcoesPlano.manter && pr.zonas.some(r => r.atuais.length);
  const msgNadaNovo = nadaNovo ? `<div class="aviso-vazio">Nada novo em ${nomesMeses(escolhidos)}.<br>${ocupados
    ? 'Canteiros cheios ou fora de época. Tente outro mês, mais tipos, ou desmarque “Manter o que já está”.'
    : colher ? 'Fora de época ou sem tempo de colher. Tente outro mês.'
    : 'Fora de época ou pouco sol. Tente outro mês ou mais tipos.'}</div>` : '';
  const refazerTopo = r => `<button class="trocar-pl refazer-topo" data-refazer-zona="${r.zona.id}" title="Outra sugestão só para ${escapar(r.zona.nome)}" aria-label="Outra sugestão só para ${escapar(r.zona.nome)}">↻</button>`;
  const botaoRefazer = r => `<p class="nota linha-vazio"><button class="trocar-pl" data-refazer-zona="${r.zona.id}" title="Outra sugestão só para ${escapar(r.zona.nome)}">↻ Outra sugestão para este canteiro</button></p>`;
  const semNovidade = sel.size && opcoesPlano.grupos.size && !nadaNovo ? pr.zonas.filter(r => !r.novas.length && !esvaziado(r)) : [];
  // a Estufa vem depois dos canteiros: ela sai do que foi sugerido para eles
  const lista = pr.zonas.map((r, i) => esvaziado(r) ? `
    <div class="bloco-plano esvaziado">
      <div class="bloco-topo"><b>${escapar(r.zona.nome)}</b><span class="nota">vazio</span></div>
      ${linhasDoCanteiro(r, i)}
      ${botaoRefazer(r)}
    </div>` : r.novas.length ? `
    <div class="bloco-plano ${r.aplicar ? '' : 'desligado'}">
      <div class="bloco-topo">${marcar(r, i)}${refazerTopo(r)}</div>
      ${linhasDoCanteiro(r, i)}
    </div>` : '').join('') + (semNovidade.length
    ? `<p class="nota sem-novidade">Sem novidade: ${semNovidade.map(r => escapar(r.zona.nome)).join(', ')} (cheios, ou nada serve nesta época).</p>` : '') + listaEstufa(pr, tituloMes);
  // "📅 ver nos meses": a tabela de cada canteiro e a da estufa
  const meses = pr.zonas.map((r, i) => `
    <div class="bloco-plano ${r.aplicar ? '' : 'desligado'}">
      <div class="bloco-topo">${marcar(r, i)}<span class="nota">${r.novas.length ? `${r.novas.length} ${plural(r.novas.length, 'plantio novo', 'plantios novos')}` : esvaziado(r) ? 'vazio' : 'nada a acrescentar — está cheio ou nada serve'}${r.novas.length ? ' ' + refazerTopo(r) : ''}</span></div>
      ${r.atuais.length || r.novas.length ? `<table class="gantt compacta preview">${cab}
        ${porMes(r).map(it => it.ja ? linhaPreview(it.x, false, null, r.zona) : linhaPreview(it.x, true, `${i}:${it.j}`)).join('')}
        ${linhaEspaco(r)}
      </table>` : ''}
      ${esvaziado(r) ? botaoRefazer(r) : ''}
    </div>`).join('') + blocoEstufa(pr, cab);
  const total = pr.zonas.reduce((s, r) => s + (r.aplicar ? r.novas.filter(x => x.qtd > 0).length : 0), 0);

  const perfil = perfilDaHorta();
  const titulo = colher ? (escolhidos.length ? `O que plantar para colher em ${nomesMeses(escolhidos)}` : 'O que plantar para colher')
    : sel.size === 12 ? 'O que plantar no ano' : escolhidos.length ? `O que plantar em ${nomesMeses(escolhidos)}` : 'O que plantar';

  $('modalPlanoCaixa').innerHTML = `
    <button class="fechar" data-plano="cancelar" title="Fechar">×</button>
    <h3><i class="ico-sug" aria-hidden="true"></i> ${titulo}${pr.escopo === 'horta' ? '' : ` · ${escapar(pr.zonas[0].zona.nome)}`}</h3>
    <p class="nota">Na época, com sol e boas vizinhas.</p>
    <div class="opcoes-plano">
      <div class="meses-plano">${ordem.map(i => `${virada && i === 0 ? `<span class="ano-sep" title="Ano que vem">${ano + 1}</span>` : ''}<button class="mes-plano ${sel.has(i + 1) ? 'on' : ''} ${i + 1 === pr.inicio ? 'agora' : ''}" data-mes-plano="${i + 1}"${colher && i + 1 === pr.inicio ? ` disabled title="Não dá tempo de plantar e colher ainda em ${MESES[i].toLowerCase()} — escolha ${MESES[i].toLowerCase()} de ${ano + 1}, no fim"` : ` title="${MESES[i]}${i + 1 === pr.inicio ? ' (agora)' : ''}"`}>${MESES_CURTOS[i]}</button>`).join('')}${colher
        ? `${virada ? '' : `<span class="ano-sep" title="Ano que vem">${ano + 1}</span>`}<button class="mes-plano ${sel.has(ANO_QUE_VEM) ? 'on' : ''}" data-mes-plano="${ANO_QUE_VEM}" title="${MESES[pr.inicio - 1]} de ${ano + 1}">${MESES_CURTOS[pr.inicio - 1]}</button>` : ''}</div>
      <button class="mes-plano ano-todo ${sel.size === 12 ? 'on' : ''}" data-ano-todo title="${sel.size < 12 ? 'Marcar os 12 meses' : opcoesPlano.mesesAntes ? 'Voltar aos meses de antes' : 'Voltar a só este mês'}">${sel.size === 12 ? '✓ Ano todo' : 'Ano todo'}</button>
    </div>
    <div class="caixa-opcoes">
      <div class="opcoes-plano">
        <div class="seg por-plano">${[['plantar', 'Escolher pelo mês de plantar'], ['colher', 'pelo mês de colher']].map(([v, txt]) =>
          `<button class="${opcoesPlano.por === v ? 'ativa' : ''}" data-por-plano="${v}">${txt}</button>`).join('')}</div>
      </div>
      <div class="opcoes-plano perfil-plano">
        <span>Quantidades para</span>
        <input type="number" min="1" max="30" step="1" value="${perfil.pessoas}" data-plano-pessoas title="Quantas pessoas comem da horta (perfil da horta)"> <span>${perfil.pessoas === 1 ? 'pessoa' : 'pessoas'} ·</span>
        <select data-plano-objetivo title="Para que serve a horta (perfil da horta)">${Object.entries(OBJETIVOS).map(([k, o]) => `<option value="${k}" ${perfil.objetivo === k ? 'selected' : ''}>${o.nome}</option>`).join('')}</select>
        ${semLimite() ? '' : `<label>Espaço que sobra: <select data-plano-sobra>${Object.entries(SOBRAS).map(([k, s]) => `<option value="${k}" ${opcoesPlano.sobra === k ? 'selected' : ''} title="${s.desc}">${s.nome}</option>`).join('')}</select></label>`}
      </div>
      <div class="tipos-plano">${GRUPOS_SUGESTAO.map(g => `<button class="chip-tipo ${opcoesPlano.grupos.has(g.id) ? 'on' : ''}" data-tipo-plano="${g.id}">${g.icone} ${g.nome.replace(' companheiras', '')}</button>`).join('')}</div>
      ${foraDoPlano.length ? `<div class="fora-plano">Fora do plano: ${foraDoPlano
          .map(p => `<button data-voltar-planta="${escapar(p.id)}" title="Voltar a sugerir ${escapar(p.nome)}">${escapar(p.emoji)} ${escapar(p.nome)} ↺</button>`).join('')}</div>` : ''}
      <div class="opcoes-plano">
        <label class="check"><input type="checkbox" data-op="manter" ${opcoesPlano.manter ? 'checked' : ''}> Manter o que já está</label>
        ${temFavoritos() ? `<label class="check"><input type="checkbox" data-op="lista" ${opcoesPlano.lista ? 'checked' : ''}> Só favoritos ★</label>` : ''}
        <label class="check" title="Só quando não há outra planta que sirva e o canteiro ficaria vazio. Desmarque para a mesma planta nunca ficar em dois canteiros ao mesmo tempo (flores companheiras podem sempre)."><input type="checkbox" data-op="repetir" ${opcoesPlano.repetir ? 'checked' : ''}> Repetir planta em outro canteiro</label>
      </div>
    </div>
    ${!sel.size ? '<p class="vazio">Escolha pelo menos um mês acima.</p>' : ''}
    ${!opcoesPlano.grupos.size ? '<p class="vazio">Escolha pelo menos um tipo de planta acima.</p>' : ''}
    ${msgNadaNovo}
    ${sel.size && opcoesPlano.grupos.size && vazios.length && !nadaNovo ? `<p class="nota aviso-meses">${colher
      ? `Nada novo para colher em ${nomesMeses(vazios)} — não dá tempo de plantar a partir de ${MESES[pr.inicio - 1].toLowerCase()}, é fora de época para os tipos escolhidos, ou os canteiros já estão cheios.`
      : `Nada novo em ${nomesMeses(vazios)} — fora de época para os tipos escolhidos, ou os canteiros já estão cheios.`}</p>` : ''}
    <div class="blocos-plano ${opcoesPlano.verMeses ? 'em-meses' : ''}">${nadaNovo && !opcoesPlano.verMeses ? '' : (opcoesPlano.verMeses ? meses : lista) || '<p class="vazio">Nada para mostrar.</p>'}</div>
    ${pr.aviso ? `<p class="aviso-inline aviso-plano" role="status">${escapar(pr.aviso)}</p>` : ''}
    <div class="acoes-plano">
      <button class="principal" data-plano="aplicar" ${total ? '' : 'disabled'}>✓ Pôr ${total} ${plural(total, 'plantio', 'plantios')} no plano</button>
      <button data-plano="outra" title="Sortear outra sugestão (a de agora fica guardada até você pedir outra)">↻ Outra sugestão</button>
      <button data-plano="cancelar">Cancelar</button>
      <button class="link ver-meses" data-plano="meses">${opcoesPlano.verMeses ? '☰ ver em lista' : '📅 ver nos meses'}</button>
    </div>`;
}

function aplicarPlano() {
  const pr = propostaPlano;
  registrar();
  let n = 0;
  for (const r of pr.zonas) {
    if (!r.aplicar) continue;
    const z = r.zona;
    if (!opcoesPlano.manter) { z.plantas = []; z.qtd = {}; z.plantio = {}; z.pos = {}; z.origem = {}; z.comeco = {}; z.compra = {}; }
    for (const x of r.novas) {
      if (!(x.qtd > 0)) continue;   // a pessoa zerou: não planta
      let chave = x.id, k = 2;
      while (z.plantas.includes(chave)) chave = `${x.id}#${k++}`;
      z.plantas.push(chave);
      z.plantio[chave] = x.inicio;
      z.qtd[chave] = x.qtd;
      z.origem = z.origem || {};
      z.origem[chave] = 'plano';
      z.comeco = { ...(z.comeco || {}), [chave]: x.como === 'direto' ? 'semente' : 'muda' };   // estufa ou comprada = muda
      if (x.como === 'comprada') z.compra = { ...(z.compra || {}), [chave]: true }; else if (z.compra) delete z.compra[chave];
      if (x.como === 'estufa' && !comecaNaBandeja(x.p)) z.viaEstufa = { ...(z.viaEstufa || {}), [chave]: true }; else if (z.viaEstufa) delete z.viaEstufa[chave];   // escolhida no menuzinho
      n++;
    }
  }
  const naEstufa = pr.zonas.some(r => r.aplicar && r.novas.some(x => x.qtd > 0 && x.como === 'estufa'));
  fecharPlano();
  if (naEstufa) filtroSementes = 'sugestao';   // na aba Estufa, a lista já abre no que o plano pede
  mudou();
  avisarOk(`${n} ${plural(n, 'plantio adicionado', 'plantios adicionados')}.${naEstufa ? ' As que começam na estufa aparecem na aba Estufa, em 📋 Do plano.' : ''} Ctrl+Z desfaz.`);
}

function fecharPlano() {
  propostaPlano = null; fecharMenuComo();
  $('modalPlano').classList.add('oculto');
}

function montarSugerir() {
  const modal = $('modalPlano');
  // Digitou uma quantidade e clicou (ou tocou) noutro botão: a caixa perde o foco ("change") no meio do clique.
  // Redesenhar ali trocaria o botão por outro e o clique se perderia. Então:
  //  - o número é guardado a cada tecla (input), sem redesenhar;
  //  - se o "change" vem no meio de um clique/toque, redesenha só depois que o clique chega.
  let clicando = false, pendente = null;
  modal.addEventListener('pointerdown', ev => { if (!ev.target.matches?.('.qtd-plano')) clicando = true; }, true);
  document.addEventListener('pointercancel', () => { clicando = false; }, true);   // o toque virou rolagem
  const redesenharJa = () => { clearTimeout(pendente); pendente = null; if (propostaPlano) renderModalPlano(); };
  document.addEventListener('click', () => {
    clicando = false;
    if (pendente) setTimeout(redesenharJa, 0);   // depois que o clique fez o que tinha de fazer
  }, true);
  const redesenharQtd = () => {
    if (!clicando) { redesenharJa(); return; }   // saiu da caixa pelo teclado
    clearTimeout(pendente);
    pendente = setTimeout(redesenharJa, 1500);   // se o clique não vier
  };
  const guardarQtd = caixa => {
    const [zi, j] = caixa.dataset.qtdPlano.split(':').map(Number);
    const x = propostaPlano.zonas[zi].novas[j];
    x.qtd = Math.max(0, Math.floor(Number(caixa.value) || 0));
    x.area = x.qtd * areaDePe(x.p);
    propostaPlano.editadas[chaveEditada(propostaPlano.zonas[zi], x)] = x.qtd;
  };
  modal.addEventListener('input', ev => { if (ev.target.dataset.qtdPlano !== undefined && ev.target.value !== '') guardarQtd(ev.target); });
  // menuzinho de como começar: fica fora do modal (no corpo da página), então ouve os cliques da página
  document.addEventListener('click', ev => {
    const esc = ev.target.closest('[data-escolher-como]');
    if (esc) { escolherComo(esc.dataset.escolherComo); return; }
    const pl = ev.target.closest('[data-ano-escolher]');
    if (pl) { escolherNoMenuPlantas(pl.dataset.anoEscolher); return; }
    if (!ev.target.closest('.menu-como, [data-como-plano], [data-como-cal], [data-como-info], [data-ano-add], [data-ano-trocar]')) fecharMenuComo();
  });
  document.addEventListener('scroll', fecharMenuComo, true);   // rolar qualquer coisa fecha (o menu não acompanha)
  modal.addEventListener('click', ev => {
    if (ev.target === modal) { fecharPlano(); return; }
    const tdComo = ev.target.closest('[data-como-plano]');
    if (tdComo) { abrirMenuComo(tdComo); return; }
    if (cliqueComo(ev)) return;   // "explica" e as linhas "atual" (o menuzinho do canteiro)
    const acao = ev.target.closest('[data-plano]')?.dataset.plano;
    const trocar = ev.target.closest('[data-trocar-planta]');
    if (trocar) {
      // ↻ só esta planta: o plano pula esta escolha e põe a próxima melhor (fica guardado na horta)
      const k = trocar.dataset.trocarPlanta, zid = Number(k.split('|')[0]);
      const antes = propostaPlano.zonas.find(r => r.zona.id === zid)?.novas.length || 0;
      tirarSugestao(k, false);
      const r = propostaPlano.zonas.find(q => q.zona.id === zid);
      if (r && r.novas.length < antes) avisoNoPlano(`Nada mais serve no ${r.zona.nome} nesse mês. Para ver de novo a planta que saiu, use ↻ Outra sugestão.`);
      return;
    }
    const refazer = ev.target.closest('[data-refazer-zona]');
    if (refazer) { refazerCanteiro(Number(refazer.dataset.refazerZona)); return; }
    const tirar = ev.target.closest('[data-tirar-sug]');
    if (tirar) { tirarSugestao(tirar.dataset.tirarSug, true); return; }
    const nunca = ev.target.closest('[data-sem-plano]');
    if (nunca) { tirarDoPlano(nunca.dataset.semPlano, true); return; }
    const voltar = ev.target.closest('[data-voltar-planta]');
    if (voltar) { tirarDoPlano(voltar.dataset.voltarPlanta, false); return; }
    const por = ev.target.closest('[data-por-plano]')?.dataset.porPlano;
    if (por && por !== opcoesPlano.por) {
      opcoesPlano.por = por;
      opcoesPlano.mesesSel = new Set([mesPadraoDoPlano(por)]);
      opcoesPlano.mesesAntes = null;
      regerarPlano(); return;
    }
    if (ev.target.closest('[data-ano-todo]')) {
      const inicio = propostaPlano.inicio, colher = opcoesPlano.por === 'colher';
      const r = colher ? alternarAnoTodo(opcoesPlano.mesesSel, opcoesPlano.mesesAntes, mesPadraoDoPlano('colher'), mesesDeColher(inicio))
        : alternarAnoTodo(opcoesPlano.mesesSel, opcoesPlano.mesesAntes, mesPadraoDoPlano('plantar'));
      opcoesPlano.mesesSel = r.sel; opcoesPlano.mesesAntes = r.antes;
      regerarPlano(); return;
    }
    const mesB = ev.target.closest('[data-mes-plano]');
    if (mesB) {
      const m = Number(mesB.dataset.mesPlano);
      if (opcoesPlano.mesesSel.has(m)) opcoesPlano.mesesSel.delete(m); else opcoesPlano.mesesSel.add(m);
      opcoesPlano.mesesAntes = null;   // escolheu à mão: "Ano todo" recomeça daqui
      regerarPlano(); return;
    }
    const tipo = ev.target.closest('[data-tipo-plano]')?.dataset.tipoPlano;
    if (tipo) {
      if (opcoesPlano.grupos.has(tipo)) opcoesPlano.grupos.delete(tipo); else opcoesPlano.grupos.add(tipo);
      regerarPlano(); return;
    }
    if (acao === 'cancelar') fecharPlano();
    else if (acao === 'outra') outraSugestao();
    else if (acao === 'meses') { opcoesPlano.verMeses = !opcoesPlano.verMeses; renderModalPlano(); }
    else if (acao === 'aplicar') aplicarPlano();
  });
  modal.addEventListener('change', ev => {
    const op = ev.target.dataset.op;
    if (op === 'manter' || op === 'lista' || op === 'repetir') { opcoesPlano[op] = ev.target.checked; regerarPlano(); }
    else if (ev.target.matches('[data-plano-pessoas]')) { definirPerfil({ pessoas: Math.max(1, Math.min(30, Math.round(Number(ev.target.value) || 1))) }); regerarPlano(); }
    else if (ev.target.matches('[data-plano-objetivo]')) { definirPerfil({ objetivo: ev.target.value }); regerarPlano(); }
    else if (ev.target.matches('[data-plano-sobra]')) { opcoesPlano.sobra = ev.target.value; regerarPlano(); }
    else if (ev.target.dataset.qtdPlano !== undefined) {
      // só muda a quantidade (não sorteia de novo)
      guardarQtd(ev.target);
      redesenharQtd();
    }
    else if (ev.target.dataset.aplicarZona !== undefined) {
      const r = propostaPlano.zonas[Number(ev.target.dataset.aplicarZona)];
      r.aplicar = ev.target.checked;
      if (r.aplicar) propostaPlano.fora.delete(r.zona.id); else propostaPlano.fora.add(r.zona.id);
      renderModalPlano();
    }
  });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && propostaPlano) fecharPlano(); });
  // Botões nos painéis (delegação: os painéis são redesenhados)
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-sugerir-plano]');
    if (b) abrirSugestaoPlano(b.dataset.sugerirPlano);
  });
}
