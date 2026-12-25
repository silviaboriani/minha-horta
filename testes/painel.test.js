'use strict';
// =====================================================================
//  Testes do painel do canteiro (painel da direita, aba Horta): unitários + integrados.
//
//  Como rodar: abra o app numa aba SEPARADA (http://localhost:8080/) e, no console:
//    const s = document.createElement('script'); s.src = 'testes/painel.test.js'; document.body.append(s);
//  O resultado aparece no console e em window.resultadoTestes.
//  Desliga o salvar() e usa a horta de exemplo: nada é gravado no navegador.
// =====================================================================
(async () => {
  window.salvar = () => {};
  const gravarOrig = Storage.prototype.setItem;
  Storage.prototype.setItem = () => {};   // nada de preferências gravadas (vista, larguras…)
  const erros = [];
  window.addEventListener('error', ev => erros.push(ev.message));

  const resultados = [];
  const teste = (nome, fn) => {
    if (fn.constructor.name === 'AsyncFunction') {   // testes que esperam (perguntas, por exemplo)
      return fn().then(ok => resultados.push({ nome, ok: ok === true, detalhe: ok === true ? '' : String(ok) }),
        e => resultados.push({ nome, ok: false, detalhe: 'erro: ' + e.message }));
    }
    try { const ok = fn(); resultados.push({ nome, ok: ok === true, detalhe: ok === true ? '' : String(ok) }); }
    catch (e) { resultados.push({ nome, ok: false, detalhe: 'erro: ' + e.message }); }
  };
  const planta = id => todasPlantas().find(p => p.id === id);
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b) || `esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`;

  // Canteiro 1 da horta de exemplo, só com brócolis, selecionado na aba Horta
  function abrir(pes = 3) {
    estado = migrar(criarExemploHorta()); invalidarSol();
    document.querySelectorAll('.modal').forEach(m => m.classList.add('oculto'));
    if (modo !== 'mapa') trocarModo('mapa');
    if (editandoDesenho) alternarDesenho(false);
    const z = estado.zonas.find(x => x.nome === 'Canteiro 1');
    Object.assign(z, { plantas: ['brocolis'], qtd: { brocolis: pes }, plantio: { brocolis: mesSol + 1 }, pos: {}, origem: {} });
    zonaAtiva = z.id; formZonaId = null; buscaPlanta = '';
    atualizarPaineis();
    return z;
  }

  // ---------------------------------------------------------------- unitários
  teste('naoCabe: sem espaço para o mínimo de pés → não cabe', () => {
    const alface = planta('alface');
    const umPe = areaDePe(alface);
    return (naoCabe(0, alface) && !naoCabe(umPe * Math.max(1, minPes(alface)), alface)) || 'errado';
  });
  teste('livreNosMeses: conta o que já está no canteiro nos meses em que a nova ficaria', () => {
    const p = planta('alface');
    const ents = [{ p, ativos: new Set([1, 2]), pos: [], qtd: 2 }];
    const ocupado = 2 * areaDePe(p);
    return (Math.abs(livreNosMeses(4, ents, new Set([2, 3])) - (4 - ocupado)) < 1e-9 && livreNosMeses(4, ents, new Set([5])) === 4) || 'errado';
  });

  // ---------------------------------------------------------------- integrados
  teste('topo do painel: nome, sol e ocupação ficam juntos e fixos', () => {
    abrir();
    const topo = $('zTopo');
    return ($('zTitulo').textContent.includes('Canteiro 1') && !!topo.querySelector('.resumo-area')
      && getComputedStyle(topo).position === 'sticky' && !$('zPlantio').querySelector('.resumo-area')) || 'topo incompleto';
  });

  teste('rolando o painel, o topo continua no alto', () => {
    abrir();
    const painel = document.querySelector('.painel.direita');
    const altura = painel.style.maxHeight;
    painel.style.maxHeight = '300px';   // garante que dá para rolar, qualquer que seja o tamanho da janela
    painel.scrollTop = 400;
    const ok = painel.scrollTop > 0 && Math.abs($('zTopo').getBoundingClientRect().top - painel.getBoundingClientRect().top) < 2;
    painel.scrollTop = 0; painel.style.maxHeight = altura;
    return ok || 'o topo rolou junto';
  });

  // painel da direita = as plantas; painel da esquerda = o desenho
  teste('fora do desenho: à direita só as plantas (sem nome/tipo/cor nem "Salvar"); "✏️ editar" abre o desenho com a área à esquerda', () => {
    abrir();
    const vis = el => !!el && !!el.offsetParent;
    const direitaLimpa = !$('secZona').querySelector('#zNome, #zTipo, #zSalvar, #zExcluir, #zDuplicar') && !vis($('secAreaDesenho'));
    document.querySelector('[data-editar-area]').click();
    const abriu = editandoDesenho && vis($('secAreaDesenho')) && vis($('zNome')) && vis($('zDuplicar')) && vis($('zExcluir'));
    $('zNome').value = 'Alfaces'; $('zNome').dispatchEvent(new Event('input', { bubbles: true }));
    const nome = zonaPorId(zonaAtiva).nome === 'Alfaces' && $('zTitulo').textContent.includes('Alfaces');
    const plantasContinuam = vis($('zPlantio'));
    alternarDesenho(false);
    return (direitaLimpa && abriu && nome && plantasContinuam) || JSON.stringify({ direitaLimpa, abriu, nome, plantasContinuam });
  });

  teste('desenhando: os dados da área ficam à esquerda; ao sair do desenho, somem', () => {
    abrir();
    const vis = el => !!el && !!el.offsetParent;
    alternarDesenho(true); atualizarPaineis();
    const esquerda = vis($('secAreaDesenho')) && $('secAreaDesenho').closest('.painel.esquerda') !== null;
    alternarDesenho(false); atualizarPaineis();
    const some = !vis($('secAreaDesenho'));
    return (esquerda && some) || `à esquerda no desenho: ${esquerda}, some depois: ${some}`;
  });

  teste('painel do canteiro: ✨ Sugerir o que plantar aqui, a busca e as boas do mês (a lista voltou em 16/12; sem o modo Plantar/Colher)', () => {
    abrir();
    const box = $('zPlantio');
    return (!!box.querySelector('[data-sugerir-plano="zona"]') && !!box.querySelector('[data-busca-planta]')
      && !box.querySelector('.modo-sug') && !!box.querySelector('[data-sugestoes] .grupo-sug')) || 'algo sobrando ou faltando';
  });

  teste('caminhos, muros etc.: sem a faixa das plantas à direita', () => {
    abrir();
    const muro = estado.zonas.find(z => !TIPOS_PLANTAVEIS.includes(z.tipo));
    zonaAtiva = muro.id; atualizarPaineis();
    return $('zResumoArea').innerHTML === '' || 'faixa sobrando';
  });

  teste('buscar e pôr uma planta pelo nome: põe, e a busca continua à mostra', () => {
    abrir(1);
    const busca = document.querySelector('[data-busca-planta]');
    busca.value = 'alface'; busca.dispatchEvent(new Event('input', { bubbles: true }));
    const sug = document.querySelector('#zPlantio .sug[data-add-planta]');
    const id = sug?.dataset.addPlanta;
    sug?.click();
    return (!!id && zonaPorId(zonaAtiva).plantas.includes(id) && !!document.querySelector('#zPlantio [data-busca-planta]')) || 'não pôs, ou a busca sumiu';
  });

  teste('canteiro cheio: os resultados da busca ficam vermelhos', () => {
    abrir(40);   // brócolis demais: não sobra espaço
    const busca = document.querySelector('[data-busca-planta]');
    busca.value = 'alface'; busca.dispatchEvent(new Event('input', { bubbles: true }));
    const sugs = [...document.querySelectorAll('#zPlantio .sug[data-add-planta]')];
    return (sugs.length > 0 && sugs.every(s => s.classList.contains('nao-cabe'))) || `sugestões ${sugs.length}`;
  });

  teste('✨ Sugerir o que plantar aqui abre o Plano do ano com sugestões só deste canteiro', () => {
    abrir();
    document.querySelector('#zPlantio [data-sugerir-plano="zona"]').click();
    const ok = !!propostaPlano && propostaPlano.zonas.length === 1 && propostaPlano.zonas[0].zona.id === zonaAtiva && vistaCal === 'ano';
    fecharPlano(); vistaCal = 'mes'; aplicarVisibilidadeModo();
    return ok || 'não abriu só com este canteiro';
  });

  teste('"Usar as quantidades sugeridas" (na faixa do topo) continua funcionando', () => {
    abrir();
    const z = zonaPorId(zonaAtiva);
    Object.assign(z, { plantas: ['alface', 'cenoura'], qtd: {}, plantio: { alface: mesSol + 1, cenoura: mesSol + 1 } });
    invalidarSol(); atualizarPaineis();
    const b = document.querySelector('#zResumoArea [data-preencher]');
    if (!b) return 'botão não apareceu';
    b.click();
    return (Object.keys(zonaPorId(zonaAtiva).qtd).length === 2) || 'não preencheu';
  });

  // ---- erros da revisão geral (24/11)
  teste('planta sem quantidade: o canteiro não aparece "vazio" (conta como a bolinha)', () => {
    const z = abrir();
    Object.assign(z, { plantas: ['brocolis'], qtd: {}, plantio: { brocolis: mesSol + 1 } });
    invalidarSol(); atualizarPaineis();
    const txt = $('zResumoArea').textContent;
    const sit = situacaoEspaco(z.id);
    return (!/vazio/.test(txt) && /ocupado/.test(txt) && sit.tipo !== 'livre') || `"${txt.replace(/s+/g, ' ')}", bolinha ${sit.tipo}`;
  });
  teste('canteiro sem nenhuma planta não diz que está ocupado', () => {
    const z = abrir();
    Object.assign(z, { plantas: [], qtd: {}, plantio: {} });
    invalidarSol(); atualizarPaineis();
    return !/ocupado/.test($('zResumoArea').textContent) || $('zResumoArea').textContent;
  });
  teste('variedades valem como a cultura nas amigas e inimigas (couve × tomate-cereja, tomate-cereja × milho-pipoca)', () =>
    (saoInimigas('couve', 'tomate-cereja') && saoInimigas('milho-pipoca', 'tomate-cereja') && saoInimigas('tomate', 'milho-verde')
      && !saoInimigas('tomate', 'tomate-cereja') && saoAmigas('tomate-cereja', 'manjericao')) || 'relações erradas');
  teste('canteiro a ~1,2 m do milho-pipoca: tomate-cereja é sugerido com o aviso do vizinho', () => {
    estado = migrar(estadoVazio({ largura: 10, comprimento: 10 })); invalidarSol();
    const a = criarZonaRet({ c0: 5, r0: 5, c1: 9, r1: 19 }, 'canteiro');    // 1 × 3 m
    const b = criarZonaRet({ c0: 5, r0: 26, c1: 24, r1: 35 }, 'canteiro');  // 6 quadrados (1,2 m) abaixo
    Object.assign(b, { plantas: ['milho-pipoca'], qtd: { 'milho-pipoca': 10 }, plantio: { 'milho-pipoca': 10 } });
    invalidarSol();
    const viz = vizinhasDeZonas()[a.id];
    const r = sugestoesPara(a, 'tomate', { mes: 10 }).find(x => x.p.id === 'tomate-cereja');
    const aviso = r && r.etiquetas.some(t => t.tipo === 'perto');
    return (!!viz?.has(b.id) && aviso) || `vizinhas ${viz && [...viz]}, aviso ${aviso}`;
  });

  // ---------------------------------------------------------------- Etapa 6
  teste('sugestões: a melhor variedade de cada cultura vem antes das outras variedades', () => {
    const r = id => ({ p: planta(id) });
    const lista = variedadesNoFim([r('abobora-moranga'), r('abobora-cabotia'), r('alface'), r('cenoura')].filter(x => x.p));
    const nomes = lista.map(x => x.p.id);
    return (nomes.indexOf('alface') < nomes.indexOf('abobora-cabotia') || !planta('abobora-cabotia')) || nomes.join(',');
  });
  teste('sugestões: planta grande num canteiro pequeno perde pontos; a pequena ganha', () => {
    const grande = todasPlantas().find(p => areaDePe(p) >= 1), pequena = planta('cenoura');
    return (pontosDeEspaco(1.5, grande) < 0 && pontosDeEspaco(1.5, pequena) > 0) || `grande ${pontosDeEspaco(1.5, grande)}, pequena ${pontosDeEspaco(1.5, pequena)}`;
  });
  teste('sugestões: num canteiro pequeno e vazio, as primeiras não são variedades repetidas', () => {
    const z = abrir(); z.plantas = []; z.qtd = {}; invalidarSol();
    const topo = sugestoesPara(z, '').slice(0, 8).map(r => r.p.base || r.p.id);
    return new Set(topo).size === topo.length || topo.join(',');
  });
  teste('sugestões: variedade repetida desce, mas continua acima das que têm aviso', () => {
    const r = (id, etiquetas = []) => ({ p: planta(id), ok: true, etiquetas });
    const nomes = variedadesNoFim([r('abobora-moranga'), r('abobora-cabotia'), r('alface'), r('cenoura', [{ tipo: 'ruim' }])]).map(x => x.p.id);
    return igual(nomes, ['abobora-moranga', 'alface', 'abobora-cabotia', 'cenoura']);
  });
  teste('aceitar a quantidade sugerida não muda o espaço ocupado', () => {
    const z = abrir(); z.plantas = ['abobrinha']; z.qtd = {}; z.plantio = { abobrinha: mesSol + 1 }; invalidarSol();
    const sug = analiseHorta().porZona[z.id].plantas.find(x => x.id === 'abobrinha').sugestao;
    const antes = situacaoEspaco(z.id).livre;
    z.qtd = { abobrinha: sug }; invalidarSol();
    const depois = situacaoEspaco(z.id).livre;
    return (sug > 1 && Math.abs(antes - depois) < 1e-9) || `sugestão ${sug}, livre antes ${antes}, depois ${depois}`;
  });
  teste('sem o norte: o sol do canteiro diz "aproximado", e o botão abre o desenho com a bússola grande', () => {
    abrir(); estado.norteDefinido = false; atualizarPaineis();
    const b = document.querySelector('#painelZona [data-ir-norte], .resumo-area [data-ir-norte]');
    if (!b) return 'sem o botão';
    b.click();
    const ok = modo === 'mapa' && editandoDesenho && bussolaNoCentro();
    alternarDesenho(false);
    estado.norteDefinido = true; atualizarPaineis();
    const some = !document.querySelector('.resumo-area [data-ir-norte]');
    return (ok && some) || `desenho ${ok}, some com o norte ${some}`;
  });
  teste('lugar e medidas no menu ☰; sem lugar, o menu e o quadro do sol avisam', () => {
    abrir(); estado.norteDefinido = false; zonaAtiva = null;
    estado.local = { nome: '', lat: -23.55, lon: -46.63, definido: false };
    ligarSol(true); atualizarPaineis();
    const semLugar = /não definido/.test($('sLugar').textContent) && !$('qsSemLugar').classList.contains('oculto');
    const aviso = !$('avisoNorte').classList.contains('oculto');
    const juntos = ['secLugar', 'secTerreno'].every(id => $('menuLateral').contains($(id)));   // lugar e medidas ficam no menu ☰
    estado.local = { nome: 'Piraquara, Paraná', lat: -25.44, lon: -49.06, definido: true }; atualizarPaineis();
    const comLugar = /Piraquara - PR/.test($('sLugar').textContent) && $('qsSemLugar').classList.contains('oculto');
    ligarSol(false);
    return (semLugar && aviso && juntos && comLugar) || JSON.stringify({ semLugar, aviso, juntos, comLugar });
  });
  teste('textos: singular e plural pelo número; "passe o mouse" só nas abas com mapa', () => {
    const palavras = [plural(1, 'plantio', 'plantios'), plural(2, 'plantio', 'plantios'), plural(0, 'mês', 'meses')];
    trocarModo('plantas');
    const escondido = $('stPos').offsetParent === null;
    trocarModo('mapa');
    const volta = $('stPos').offsetParent !== null;
    return (igual(palavras, ['plantio', 'plantios', 'meses']) === true && escondido && volta) || `${palavras}, escondido ${escondido}, volta ${volta}`;
  });

  // ---- tela estreita (iPad em pé): os painéis por cima fecham sozinhos
  teste('tela estreita: tocar no mapa fecha o painel da esquerda; trocar de aba fecha os dois', () => {
    abrir();
    const guardar = window.guardarPaineis, antes = JSON.stringify(estadoPaineis);
    window.guardarPaineis = () => {};   // não grava a escolha dos painéis neste navegador
    Object.defineProperty(telaEstreita, 'matches', { configurable: true, get: () => true });
    try {
      estadoPaineis.estreito = { esq: false, dir: true }; aplicarPaineis();
      const r = canvas.getBoundingClientRect();
      canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 7, pointerType: 'touch', clientX: r.right - 5, clientY: r.bottom - 5 }));
      canvas.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 7, pointerType: 'touch' }));
      const esqFechou = document.body.classList.contains('fecha-esq');
      estadoPaineis.estreito = { esq: true, dir: false }; aplicarPaineis();
      trocarModo('plantas');
      const dirFechou = document.body.classList.contains('fecha-dir');
      trocarModo('mapa');
      return (esqFechou && dirFechou) || `esquerda fechou: ${esqFechou}, direita fechou: ${dirFechou}`;
    } finally {
      delete telaEstreita.matches;
      window.guardarPaineis = guardar; estadoPaineis = JSON.parse(antes); aplicarPaineis();
    }
  });
  teste('tela larga: tocar no mapa não fecha painel nenhum', () => {
    abrir();
    const antes = JSON.stringify(estadoPaineis.largo);
    const r = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 8, pointerType: 'mouse', clientX: r.right - 5, clientY: r.bottom - 5 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 8, pointerType: 'mouse', clientX: r.right - 5, clientY: r.bottom - 5 }));
    return telaEstreita.matches || JSON.stringify(estadoPaineis.largo) === antes || 'mudou';
  });

  // ---------------------------------------------------------------- Minhas Plantas
  teste('Minhas Plantas: passos de cada planta (semear direto, muda, sem bandeja) — puras', () => {
    const tom = plantaPorId('tomate'), cen = plantaPorId('cenoura');
    const ids = (p, c) => passosDaPlanta(p, 10, c).map(x => x.id).join(',');
    const comTutor = tom.tutor ? ',tutor' : '';
    const semente = ids(tom, 'semente') === 'plantar' + comTutor + ',colher' && passosDaPlanta(tom, 10, 'semente')[0].texto === 'Semear no canteiro';
    const muda = ids(tom, 'muda') === 'comprar,plantar' + comTutor + ',colher' && passosDaPlanta(tom, 10, 'muda')[1].texto === 'Plantar no canteiro';
    const direto = !aceitaMuda(cen) && ids(cen, 'muda') === 'plantar,colher' && passosDaPlanta(cen, 10, 'semente')[0].texto === 'Semear no canteiro';
    // começa no mês do plantio (nada antes): a linha do tempo nunca volta no tempo
    const fase = faseNoMes(tom, 10, 9) === null && faseNoMes(tom, 10, 10) === 'plantar';
    // sem escolha: planta de muda vai como muda; com escolha, vale a escolha
    const padrao = comecoDe({}, 'tomate', tom) === 'muda' && comecoDe({ comeco: { tomate: 'semente' } }, 'tomate', tom) === 'semente'
      && comecoDe({}, 'alface', plantaPorId('alface')) === (plantaPorId('alface').forma === 'muda' ? 'muda' : 'semente')
      && comecoDe({ comeco: { cenoura: 'muda' } }, 'cenoura', cen) === 'semente';
    return (semente && muda && direto && fase && padrao) || JSON.stringify({ semente, muda, direto, fase, padrao });
  });
  teste('Planta de muda semeada direto: ciclo inteiro (colhe mais tarde) e época de semear; como muda, desconta a bandeja', () => {
    const tom = plantaPorId('tomate'), dir = comoVaiProCanteiro(tom, 'semente');
    const mb = mesesBandeja(tom), a = cicloDe(tom), b = cicloDe(dir);
    const ok = tom.forma === 'muda' && mb >= 1 && mesesBandeja(dir) === 0 && b.c0 === Math.min(11, Math.max(1, Math.round(tom.col[0] / 30))) && b.c0 > a.c0
      && comoVaiProCanteiro(tom, 'muda') === tom && comoVaiProCanteiro(plantaPorId('cenoura'), 'semente') === plantaPorId('cenoura')
      && igual(mesesDeIrProCanteiro(dir), [...tom.sem, ...tom.tr]) === true && !tom.semeadaDireto;
    // no canteiro: a entrada com 🌰 colhe mais tarde que a com 🌱
    const z = { id: 999, plantas: ['tomate', 'tomate#2'], plantio: { tomate: 10, 'tomate#2': 10 }, comeco: { tomate: 'semente', 'tomate#2': 'muda' } };
    const [s, m] = entradasDaZona(z);
    const primeiraColheita = e => [...Array(12)].map((_, k) => mesMais(10, k)).find(mm => statusNoMes(e.p, e.inicio, mm) === 'colher');
    const canteiro = s.comeco === 'semente' && m.comeco === 'muda' && s.p.semeadaDireto && !m.p.semeadaDireto
      && primeiraColheita(s) === mesMais(primeiraColheita(m), b.c0 - a.c0);
    return (ok && canteiro) || JSON.stringify({ ok, canteiro, a, b, mb });
  });
  teste('Minhas Plantas: só conta o Diário deste ciclo; registro antigo sem "entrada" vale só para a planta principal (puras)', () => {
    const z = { id: 5 }, ps = { id: 'plantar', tipo: 'plantio', mes: 2 };
    const velho = { id: 'a', zona: 5, planta: 'alface', entrada: 'alface', tipo: 'plantio', data: '2026-02-10' };
    const novo = { ...velho, id: 'b', data: '2027-02-03' };
    const semEntrada = { id: 'c', zona: 5, planta: 'alface', tipo: 'plantio', data: '2026-12-02' };
    const ok = registroDoPasso(z, 'alface', ps, [velho], '2026-12-11', 1) === null           // em dez, o plantio de fev passado não conta
      && registroDoPasso(z, 'alface', ps, [velho, novo], '2027-03-01', 1)?.id === 'b'
      && registroDoPasso(z, 'alface#2', ps, [semEntrada], '2026-12-11', 12) === null
      && registroDoPasso(z, 'alface', ps, [semEntrada], '2026-12-11', 12)?.id === 'c'
      && inicioDoCiclo(1, '2026-12-11') === '2026-12-01' && inicioDoCiclo(3, '2026-12-11') === '2026-02-01';
    const semEscolha = !aceitaMuda(plantaPorId('alho') || { forma: 'bulbo' }) && aceitaMuda({ forma: 'ambos' })
      && aceitaMuda(plantaPorId('calendula')) && !aceitaMuda(plantaPorId('cenoura')) && !aceitaMuda(plantaPorId('feijao'));
    const tom = plantaPorId('tomate'), ci = cicloDe(tom);
    const et = etapasDaPlanta(tom, 10, 'semente'), etMuda = etapasDaPlanta(tom, 10, 'muda');
    const etapas = et.map(x => x.nome).join() === 'semear,crescer,colher' && etMuda.map(x => x.nome).join() === 'plantar,crescer,colher'
      && et[1].mes === null && et[2].mes === mesMais(10, ci.c0) && et[0].mes === 10
      && etapaDaFase(et, 'crescendo') === 1 && etapaDaFase(et, 'florindo') === 2
      && etapasDaPlanta(plantaPorId('calendula'), 10, 'semente').map(x => x.nome).join() === 'semear,crescer,florir';
    return (ok && semEscolha && etapas) || JSON.stringify({ ok, semEscolha, etapas: et });
  });
  teste('Minhas Plantas: cartões por canteiro e por planta; 🌰/🌱 troca entre semear direto e muda', () => {
    abrir(); mesSol = 11; trocarModo('minhas');
    renderMinhas();
    const porCanteiro = document.querySelectorAll('#areaMinhas .mp-cartao').length > 0 && /Minhas Plantas/.test($('areaMinhas').textContent);
    const semBandeja = !$('areaMinhas').querySelector('.mp-bandeja, .mp-aviso-atraso') && !/bandeja/i.test($('areaMinhas').querySelector('.mp-grade').textContent);
    const chip = document.querySelector('#areaMinhas .mp-comeco[data-mp-comeco]');
    if (!chip) { trocarModo('mapa'); return 'nenhuma planta aceita muda'; }
    const [zonaId, entrada] = partirChave(chip.dataset.mpComeco), z = zonaPorId(Number(zonaId)), p = plantaPorId(idDaEntrada(entrada));
    const antes = comecoDe(z, entrada, p);
    chip.click();
    const trocou = comecoDe(z, entrada, p) !== antes && (analiseHorta().entradasPorZona[z.id] || []).find(e => e.entrada === entrada).comeco === comecoDe(z, entrada, p);
    document.querySelector('#areaMinhas [data-mp-vista="planta"]').click();
    const porPlanta = vistaMinhas === 'planta' && [...document.querySelectorAll('#areaMinhas .mp-cartao h3')].some(h => h.textContent.includes(p.nome));
    document.querySelector('#areaMinhas [data-mp-vista="canteiro"]').click();
    trocarModo('mapa');
    return (porCanteiro && semBandeja && trocou && porPlanta) || JSON.stringify({ porCanteiro, semBandeja, trocou, porPlanta });
  });
  teste('Estufa: bandejas do Diário, etapa pela semana, sugestões do mês (puras)', () => {
    const tom = plantaPorId('tomate'), [d0] = diasBandeja(tom);
    const diario = [
      { id: 'a', tipo: 'semeadura', planta: 'tomate', data: '2026-12-01', qtd: 12 },
      { id: 'b', tipo: 'semeadura', planta: 'alface', data: '2026-12-05', fim: '2026-12-06' },                 // tirada
      { id: 'c', tipo: 'semeadura', planta: 'couve', data: '2026-01-02' },                                     // antiga demais
      { id: 'd', tipo: 'semeadura', planta: 'pimentao', zona: 3, data: '2026-11-01' },                         // de um canteiro…
      { id: 'e', tipo: 'plantio', planta: 'pimentao', zona: 3, data: '2026-12-02' },                           // …e já plantada nele
    ];
    const lista = bandejasNaEstufa(diario, '2026-12-11').map(r => r.id).join();
    const etapas = estadoDaBandeja(tom, 3).etapa === 'semente' && estadoDaBandeja(tom, 14).etapa === (14 >= d0 - 7 ? 'aclimatar' : 'broto')
      && estadoDaBandeja(tom, d0 - 3).etapa === 'aclimatar' && estadoDaBandeja(tom, d0).etapa === 'pronta' && estadoDaBandeja(tom, 15).semana === 3;
    return (lista === 'a' && etapas) || JSON.stringify({ lista, etapas });
  });
  await teste('Estufa: semear uma bandeja, ver na prateleira e levar ao canteiro (vai como muda, neste mês, com plantio no Diário)', async () => {
    abrir(); estado.diario = []; trocarModo('minhas');
    const perguntarOrig = window.perguntar;
    window.perguntar = async () => '8';   // "quantas células?" → 8
    document.querySelector('[data-aba="estufa"]').click();
    const vazia = modo === 'estufa' && !!$('areaMinhas').querySelector('.es-vazia') && !!$('painelMinhas').querySelector('[data-es-semear]');
    const id = $('painelMinhas').querySelector('[data-es-semear]').dataset.esSemear;
    const destino = destinoDoPlano(id);   // se a planta está no plano, a bandeja nasce ligada ao canteiro dele
    await semearNaEstufa(id);
    window.perguntar = perguntarOrig;
    const r = estado.diario[0];
    const semeou = estado.diario.length === 1 && r.tipo === 'semeadura' && r.planta === id && r.qtd === 8 && r.estufa === true && (r.zona || null) === (destino.zona || null) && temSemente(id);   // semear marca que tem a semente
    const naPrateleira = $('areaMinhas').querySelectorAll('.es-bandeja').length === 1 && $('areaMinhas').querySelectorAll('.es-celulas span').length === 8;
    const z = zonaPorId(destinoDaBandeja(r)) || zonasPlantaveis()[0];   // o canteiro do plano, ou o primeiro (como se escolhido no ✎)
    if (!destinoDaBandeja(r)) r.destino = z.id;
    $('areaMinhas').querySelector('[data-es-levar]').click(); await new Promise(q => setTimeout(q, 40));
    $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await new Promise(q => setTimeout(q, 40));
    const entrada = estado.diario.find(x => x.tipo === 'plantio' && x.zona === z.id)?.entrada, mes = new Date().getMonth() + 1;
    const jaPlanejada = (zonaPorId(z.id).plantas || []).filter(x => idDaEntrada(x) === id).length === 1;   // não criou outra entrada da mesma planta
    const levou = idDaEntrada(entrada) === id && z.plantio[entrada] === mes && z.comeco[entrada] === 'muda' && !!r.fim
      && estado.diario.some(x => x.tipo === 'plantio' && x.zona === z.id && x.entrada === entrada)
      && bandejasNaEstufa().length === 0 && !!$('areaMinhas').querySelector('.es-vazia');
    desfazer();
    const desfez = !estado.diario.find(x => x.id === r.id)?.fim && !estado.diario.some(x => x.tipo === 'plantio' && x.zona === z.id && x.entrada === entrada);
    // semeadura antiga, feita para um canteiro onde a planta já está: não duplica a planta
    const z2 = zonasPlantaveis().find(q => (q.plantas || []).length), e2 = z2.plantas[0], qtos = z2.plantas.length;
    estado.diario.push({ id: 'velha', tipo: 'semeadura', planta: idDaEntrada(e2), zona: z2.id, entrada: e2, data: hojeISO() });
    levarAoCanteiro('velha', z2.id);
    const semDuplicar = z2.plantas.length === qtos && z2.comeco[e2] === 'muda' && estado.diario.some(x => x.tipo === 'plantio' && x.entrada === e2 && x.zona === z2.id);
    trocarModo('mapa');
    if (!semDuplicar) return 'duplicou a planta da semeadura antiga';
    return (vazia && semeou && naPrateleira && levou && desfez && jaPlanejada) || JSON.stringify({ vazia, semeou, naPrateleira, levou, desfez, jaPlanejada });
  });
  teste('Minhas Plantas: abrir a planta mostra foto e checklist; marcar registra no Diário, desmarcar tira', () => {
    abrir(); mesSol = 11; estado.diario = []; trocarModo('minhas');
    const abrirBtn = document.querySelector('#areaMinhas [data-mp-abrir]');
    const chave = abrirBtn.dataset.mpAbrir; abrirBtn.click();
    const quadro = document.querySelector('#areaMinhas .mp-item.escolhida') && document.querySelector('#painelMinhas .mp-quadro') && getComputedStyle(document.querySelector('.painel.direita')).display !== 'none' && document.querySelector('#painelMinhas .mp-quadro');
    const passo = quadro?.querySelector('[data-mp-passo][data-passo="plantar"]');
    if (!passo) { trocarModo('mapa'); return 'sem o passo plantar'; }
    passo.click();
    const marcou = estado.diario.length === 1 && estado.diario[0].passo === 'plantar' && estado.diario[0].tipo === 'plantio' && estado.diario[0].entrada === chave.split('|')[1];
    const riscado = !!document.querySelector('#painelMinhas .mp-passo.feito');
    document.querySelector('#painelMinhas [data-passo="plantar"]').click();
    const desmarcou = estado.diario.length === 0;
    document.querySelector(`#areaMinhas [data-mp-abrir="${CSS.escape(chave)}"]`).click();   // clicar de novo fecha
    const fechou = plantaMinhas === null && !document.querySelector('#painelMinhas .mp-quadro');
    plantaMinhas = null; trocarModo('mapa');
    if (!fechou) return 'clicar de novo não fechou o painel';
    return (marcou && riscado && desmarcou) || JSON.stringify({ marcou, riscado, desmarcou, diario: estado.diario.length });
  });

  teste('Sementes da Estufa: todas as plantas (semente, dente, rama…); onde semear, filtro (tenho/favoritos/todos), busca; as da época primeiro, depois as outras (puras)', () => {
    const ps = [{ id: 'a', nome: 'Alface', forma: 'ambos', sem: [3, 4] }, { id: 'b', nome: 'Beterraba', forma: 'direto', sem: [12] },
      { id: 'c', nome: 'Couve', forma: 'muda', sem: [1, 12], alias: ['couve-manteiga'] }, { id: 'd', nome: 'Dente', forma: 'bulbo', sem: [12] },
      { id: 'e', nome: 'Erva', forma: 'muda', sem: [] }];
    const e = { sementes: ['c', 'a'], minhaLista: ['b'] };
    const ids = (filtro, busca = '') => listaDeSementes(filtro, busca, 12, ps, e).map(x => `${x.p.id}:${x.grupo}`).join(' ');
    return igual([ids('todos'), ids('tenho'), ids('favoritos'), ids('todos', 'manteiga'), ids('todos', 'xyz'),
      ondeSemear(ps[0]), ondeSemear(ps[1]), ondeSemear(ps[2]), ondeSemear(ps[3]), proximoMesDeSemear(ps[0], 12), proximoMesDeSemear(ps[4], 4)],
      ['b:Boas para esta época c:Boas para esta época d:Boas para esta época a:Outras e:Outras', 'c:Boas para esta época a:Outras', 'b:Boas para esta época', 'c:Boas para esta época', '',
        'ambos', 'canteiro', 'estufa', null, 3, null]);
  });
  teste('Sem tempo de fazer a muda (puro): conta os dias até o fim do mês de plantar contra os dias de bandeja', () => {
    const tom = { diasBandeja: [45, 60] }, alf = { diasBandeja: [10, 20] };
    return igual([semTempoDeMuda(tom, 12, '2026-12-17'), semTempoDeMuda(tom, 1, '2026-12-20'), semTempoDeMuda(tom, 2, '2026-12-17'),
      semTempoDeMuda(alf, 12, '2026-12-17'), semTempoDeMuda(alf, 12, '2026-12-25'), semTempoDeMuda(tom, 11, '2026-12-17')],
      [true, true, false, false, true, false]);
  });
  teste('Sementes: a lateral da Estufa marca 🌰 "tenho", filtra, busca sem perder o foco e a tarefa do mês lembra de semear', () => {
    abrir(); estado.diario = []; estado.sementes = []; filtroSementes = null; buscaSementes = '';   // nada marcado: não abre em Tenho
    trocarModo('estufa');
    const caixa = () => $('painelMinhas');
    const ativo = () => caixa().querySelector('.es-filtro .ativa')?.dataset.esFiltro, padrao = ativo();
    const todosPadrao = padrao === filtroPadraoSementes() && padrao !== 'tenho';
    const m = new Date().getMonth() + 1;
    const p = todasPlantas().find(q => comecaNaBandeja(q) && (q.sem || []).includes(m));
    const direta = todasPlantas().find(q => ondeSemear(q) === 'canteiro');
    caixa().querySelector('[data-es-filtro="todos"]').click();
    const semente = todasPlantas().find(q => q.forma === 'bulbo');   // alho: o dente é a "semente"
    if (!caixa().querySelector(`[data-es-tenho="${direta.id}"]`) || !caixa().querySelector(`[data-es-tenho="${semente.id}"]`)) return 'Todos não mostra as de semear direto ou as de dente';
    if (caixa().querySelector(`[data-es-tenho="${direta.id}"]`).closest('.es-item').querySelector('small')) return 'Todos: a linha "direto no canteiro / estufa" saiu (tudo pode começar na bandeja)';
    caixa().querySelector(`[data-es-tenho="${p.id}"]`).click();
    const marcou = estado.sementes.includes(p.id) && caixa().querySelector(`[data-es-tenho="${p.id}"]`).classList.contains('on')
      && ativo() === 'todos';   // o filtro não muda ao marcar
    caixa().querySelector('[data-es-filtro="tenho"]').click();
    const soTenho = [...caixa().querySelectorAll('[data-es-tenho]')].map(b => b.dataset.esTenho).join() === p.id;
    caixa().querySelector('[data-es-filtro="todos"]').click();
    const busca = caixa().querySelector('[data-es-busca]');
    busca.focus(); busca.value = p.nome; busca.dispatchEvent(new Event('input', { bubbles: true }));
    const achou = [...caixa().querySelectorAll('.es-item b')].some(b => b.textContent === p.nome) && document.activeElement === busca;
    const tarefa = /Semear/.test(htmlEstufaResumo()) && htmlEstufaResumo().includes(escapar(p.nome));
    caixa().querySelector(`[data-es-tenho="${p.id}"]`).click();
    const tirou = !estado.sementes.includes(p.id);
    buscaSementes = ''; filtroSementes = null; trocarModo('mapa');
    return (todosPadrao && marcou && soTenho && achou && tarefa && tirou) || JSON.stringify({ todosPadrao, marcou, soTenho, achou, tarefa, tirou });
  });

  teste('Minhas Plantas: as bandejas da Estufa aparecem como um cartão "Estufa" (e com o lugar "Estufa" por planta); clicar mostra a bandeja no painel', () => {
    abrir(); estado.diario = []; mesSol = new Date().getMonth();
    const p = todasPlantas().find(q => comecaNaBandeja(q));
    estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: p.id, qtd: 6, estufa: true }));
    trocarModo('minhas');
    const cartao = document.querySelector('#areaMinhas .mp-bandeja');
    const titulos = [...document.querySelectorAll('#areaMinhas .mp-secao h3')].map(h => h.textContent).join('|');
    const noCartao = !!cartao && /Estufa/.test(titulos) && /Horta/.test(titulos) && cartao.textContent.includes(p.nome);
    cartao.querySelector('[data-mp-abrir]').click();
    const painel = !!document.querySelector('#painelMinhas .es-bandeja [data-es-levar]') && document.querySelector('#painelMinhas h3').textContent === p.nome;
    document.querySelector('#areaMinhas [data-mp-vista="planta"]').click();
    const porPlanta = [...document.querySelectorAll('#areaMinhas .mp-nome')].some(n => n.textContent === 'Estufa');
    document.querySelector('#areaMinhas [data-mp-vista="canteiro"]').click();
    const semSeletor = !document.querySelector('[data-mp-lugar]');
    plantaMinhas = null; trocarModo('mapa');
    return (noCartao && painel && porPlanta && semSeletor) || JSON.stringify({ noCartao, painel, porPlanta, semSeletor });
  });
  teste('Estufa: o que semear agora para o plano — pelo mês de plantar e o tempo de bandeja; junta canteiros; tira o que já está na estufa ou foi plantado (pura)', () => {
    const tom = { id: 'tom', nome: 'Tomate', forma: 'muda', diasBandeja: [45, 60] }, alf = { id: 'alf', nome: 'Alface', forma: 'ambos', diasBandeja: [25, 35] };
    const cen = { id: 'cen', nome: 'Cenoura', forma: 'direto' };
    const z1 = { id: 1, nome: 'C1' }, z2 = { id: 2, nome: 'C2' }, z3 = { id: 3, nome: 'C3', plantio: { tom: 12 } };   // C3: mês escolhido (atrasada só assim)
    const ent = {
      1: [{ entrada: 'tom', p: tom, comeco: 'muda', inicio: 2, qtd: 4 }, { entrada: 'alf', p: alf, comeco: 'muda', inicio: 1, qtd: 10 }, { entrada: 'cen', p: cen, comeco: 'semente', inicio: 12, qtd: 50 }],
      2: [{ entrada: 'tom', p: tom, comeco: 'muda', inicio: 2, qtd: 2 }, { entrada: 'alf2', p: alf, comeco: 'semente', inicio: 1, qtd: 10 }],
      3: [{ entrada: 'alf', p: alf, comeco: 'muda', inicio: 3, qtd: 10 }, { entrada: 'tom', p: tom, comeco: 'muda', inicio: 12, qtd: 3 }],
    };
    const ver = (naEstufa = new Set(), diario = []) => semearParaOPlano([z1, z2, z3], ent, 12, naEstufa, diario, '2026-12-14')
      .filter(x => x.agora).map(x => `${x.p.id}:${x.zonas.map(z => z.id).join('+')}:${x.celulas}:${x.atrasada ? 'atrasada' : x.mesPlantar}`).join(' ');
    const plantou = [{ tipo: 'plantio', planta: 'tom', zona: 3, entrada: 'tom', data: '2026-12-05' }];
    // dez: tomate (2 meses de bandeja) para fev em C1+C2 (6 pés → 9 células) e, noutra linha, atrasado em C3; alface (1 mês) para jan; a de mar ainda não; cenoura nunca
    return igual([ver(), ver(new Set(['tom'])), ver(new Set(), plantou)],
      ['alf:1:15:1 tom:1+2:9:2', 'alf:1:15:1', 'alf:1:15:1 tom:1+2:9:2']);   // tomate de dez em C3: sem tempo de muda (vai para 🛒 comprar)
  });
  await teste('Estufa: "✨ O que semear agora" aparece e "+ Semear" já traz as células sugeridas', async () => {
    abrir(); estado.diario = [];
    const z = zonasPlantaveis()[0], m = new Date().getMonth() + 1;
    z.plantas = [...(z.plantas || []), 'repolho']; z.plantio = { ...(z.plantio || {}), repolho: mesMais(m, 1) }; z.comeco = { ...(z.comeco || {}), repolho: 'muda' }; z.qtd = { ...(z.qtd || {}), repolho: 4 };
    mudou(); trocarModo('estufa');
    const { plano } = sugestoesDaEstufa();
    document.querySelector('[data-es-filtro="sugestao"]').click();   // abre em Todos; o plano fica em "Do plano"
    const quadro = document.querySelector('#painelMinhas .es-lista');
    const alvo = plano.find(x => x.p.id === 'repolho');
    if (!alvo || alvo.celulas !== 6) { trocarModo('mapa'); return 'repolho para o mês que vem não foi sugerida com 6 células: ' + JSON.stringify(alvo && { c: alvo.celulas, z: alvo.zonas.map(q => q.nome) }); }
    plano.splice(0, plano.length, alvo);
    const btn = quadro?.querySelector('[data-es-semear="repolho"]');
    if (!btn) { trocarModo('mapa'); return 'sem o botão + Semear do repolho'; }
    btn.click();
    await new Promise(r => setTimeout(r, 50));
    const valor = document.querySelector('#dialogoCaixa .dialogo-campo')?.value;
    document.querySelector('#dialogoCaixa [data-resp="nao"]')?.click();
    await new Promise(r => setTimeout(r, 50));
    const tarefa = htmlEstufaResumo().includes(`Semear ${escapar(plano[0].p.nome)} na bandeja`);
    trocarModo('mapa');
    return (valor === String(plano[0].celulas) && tarefa) || JSON.stringify({ valor, esperado: plano[0].celulas, tarefa });
  });
  teste('Estufa: boas para semear agora não dependem de ter a semente; favoritas primeiro; mês de plantar depois da bandeja (pura)', () => {
    const tom = { id: 'tom', nome: 'Tomate', forma: 'muda', sem: [12], tr: [2, 3], diasBandeja: [45, 60] };
    const alf = { id: 'alf', nome: 'Alface', forma: 'ambos', sem: [12], tr: [], diasBandeja: [25, 35] };
    const fora = { id: 'fora', nome: 'Pimenta', forma: 'muda', sem: [8], tr: [10], diasBandeja: [50, 60] };
    const e = { sementes: [], minhaLista: ['tom'] };
    const r = boasParaSemearAgora(12, new Set(), [alf, tom, fora], e).map(x => `${x.p.id}:${x.mesPlantar}`).join(' ');
    return igual(r, 'tom:2 alf:1');
  });
  teste('Sugerir: como a planta começa — na estufa se dá tempo de bandeja; senão muda comprada ou direto (pura)', () => {
    const tom = { id: 'tom', forma: 'muda', diasBandeja: [45, 60] }, alf = { id: 'alf', forma: 'ambos', diasBandeja: [25, 35] };
    const cen = { id: 'cen', forma: 'direto' };
    const r = [comoComeca(tom, 2, 12), comoComeca(tom, 1, 12), comoComeca(alf, 1, 12), comoComeca(alf, 12, 12), comoComeca(cen, 1, 12)]
      .map(x => `${x.como}:${x.semear}`);
    return igual(r, ['estufa:12', 'comprada:null', 'estufa:12', 'direto:12', 'direto:1']);
  });
  await teste('Sugerir (um só, também na Estufa): abre no Plano do ano da Horta, com o bloco 🪴 Estufa; a caixinha muda os pés; aceitar marca muda e ela aparece na ✨ Sugestão da Estufa', async () => {
    abrir(); estado.diario = []; trocarModo('estufa');
    filtroSementes = 'sugestao'; renderMinhas();
    document.querySelector('#painelMinhas [data-sugerir-plano="horta"]').click();
    Object.assign(opcoesPlano, { por: 'plantar', manter: true });
    const m = new Date().getMonth() + 1;
    opcoesPlano.mesesSel = new Set([mesMais(m, 2), mesMais(m, 3)]); regerarPlano();
    const abreNosCanteiros = modo === 'mapa' && vistaCal === 'ano' && !!document.querySelector('#areaAno tr.sugerida');
    const blocoEs = document.querySelector('#areaAno .bloco-estufa');
    const linhasEs = blocoEs ? blocoEs.querySelectorAll('tr.nova').length : -1;
    const nomesNoBloco = blocoEs ? [...blocoEs.querySelectorAll('tr.nova .nome-pl')].filter(s => s.textContent.trim()).length : -1;
    const sementesEs = blocoEs ? [...blocoEs.querySelectorAll('td')].filter(td => td.textContent.includes('🌰')).length : -1;
    const doEs = todasNovas(propostaPlano).filter(({ x, r }) => x.como === 'estufa' && x.qtd > 0 && r.aplicar);
    const estufaNoPlano = new Set(doEs.map(({ x }) => x.id + '|' + x.semear + '|' + x.inicio)).size;   // uma linha por bandeja
    const semeaduras = estufaNoPlano;   // um 🌰 por bandeja
    const nomesEs = new Set(doEs.map(({ x }) => x.id)).size;   // o nome só na 1ª linha de cada planta
    const emoji = !!document.querySelector('#areaAno tr.sugerida td.na-bandeja') === estufaNoPlano > 0;   // a casinha nos meses de bandeja (sem vasinho ao lado do nome)
    const todas = todasNovas(propostaPlano);
    const certo = todas.every(({ x }) => x.como !== 'estufa' || (comecaNaBandeja(x.p) && x.semear === mesMais(x.inicio, -mesesNaBandeja(x.p))));
    const alvo = todas.find(({ x }) => x.como === 'estufa');
    if (!alvo) { fecharPlano(); trocarModo('mapa'); return 'nenhuma sugestão começa na estufa'; }
    const soCanteiros = !document.querySelector('#areaAno [data-vista-plano], #areaAno .cartao-pl');   // só a vista dos canteiros (teste de uso, 15/12)
    const caixa = document.querySelector(`#areaAno [data-qtd-plano="${alvo.chave}"]`);
    caixa.value = '7'; caixa.dispatchEvent(new Event('input', { bubbles: true })); caixa.dispatchEvent(new Event('change', { bubbles: true }));
    const outro = alvo.r.zona;
    aplicarPlano();
    const zz = zonaPorId(outro.id);
    const chave = zz.plantas.find(q => idDaEntrada(q) === alvo.x.id && zz.plantio[q] === alvo.x.inicio);
    const muda = !!chave && zz.comeco?.[chave] === 'muda' && zz.qtd[chave] === 7;
    trocarModo('estufa'); filtroSementes = 'sugestao'; renderMinhas();
    const naSugestao = !!document.querySelector(`#painelMinhas .es-lista [data-es-semear="${alvo.x.id}"][data-celulas]`);
    vistaCal = 'mes'; trocarModo('mapa');
    const estufaOk = abreNosCanteiros && linhasEs === estufaNoPlano && sementesEs === semeaduras && nomesNoBloco === nomesEs && emoji;
    return (soCanteiros && certo && muda && naSugestao && estufaOk) || JSON.stringify({ soCanteiros, certo, muda, naSugestao, abreNosCanteiros, linhasEs, estufaNoPlano, sementesEs, semeaduras, nomesNoBloco, nomesEs, emoji });
  });
  teste('lista do canteiro: bolinhas ao lado do nome (●○○ a ●●●) dizem quanto combina; uma vermelha se não combina (ganha); no cartão só combina e avisos, numa linha com |, "não combina" primeiro; o que está bem vai na dica', () => {
    const p = todasPlantas()[0];
    const ruim = { tipo: 'ruim', icone: 'nao', texto: 'não combina com ' + 'Abobrinha, '.repeat(12) };
    const bem = { nivel: 'bem', icone: 'combina', combina: true, texto: 'combina com Alface' };
    const base = { p, ok: true, motivos: [bem, { nivel: 'bem', icone: 'sol', texto: 'sol ok' }, { nivel: 'info', icone: 'espaco', texto: 'cabem até 8' }, { nivel: 'atencao', icone: 'nuvem', texto: 'sol um pouco curto' }], etiquetas: [] };
    const el = r => { const d = document.createElement('div'); d.innerHTML = linhaSugestao(r); return d.firstElementChild; };
    const cheias = r => el(r).querySelectorAll('.bolinhas i.sim').length;
    const r = {
      graus: [1, 2, 3, 5].map(n => cheias({ ...base, combina: n }) === Math.min(3, n) && el({ ...base, combina: n }).querySelectorAll('.bolinhas i').length === 3).every(Boolean),
      vermelha: (() => { const s = el({ ...base, combina: 2, naoCombina: true, etiquetas: [ruim] }); return s.querySelectorAll('.bolinhas i').length === 1 && !!s.querySelector('.bolinhas i.nao'); })(),
      semNada: !el({ ...base, motivos: [], combina: 0 }).querySelector('.bolinhas'),
      naoServeSemVerde: !el({ ...base, ok: false, combina: 2 }).querySelector('.bolinhas'),
      semFaixa: !el({ ...base, combina: 2 }).className.includes('combina'),
    };
    const s = el({ ...base, combina: 1, naoCombina: true, etiquetas: [ruim] });
    const infos = [...s.querySelectorAll('.infos .info-sug')].map(e => e.className);
    r.umaLinha = infos.length === 3 && infos[0].includes('ruim') && infos[1].includes('bem') && infos[2].includes('atencao') && s.querySelectorAll('.infos .sep-info').length === 2 && [...s.querySelectorAll('.info-sug')].every(e => e.querySelector('svg.ico'));
    r.bemNaDica = !s.querySelector('.infos').textContent.includes('sol ok') && s.title.includes('sol ok') && s.title.includes('cabem até 8');
    r.semNadaSemLinha = !el({ ...base, motivos: [{ nivel: 'bem', icone: 'sol', texto: 'sol ok' }], combina: 0 }).querySelector('.infos');
    // sem combina nem aviso: linha cinza com época e espaço (não fica vazio)
    const neutro = el({ ...base, combina: 0, motivos: [{ nivel: 'bem', icone: 'sol', texto: 'sol ok' }, { nivel: 'bem', icone: 'epoca', texto: 'melhor época' }, { nivel: 'info', icone: 'espaco', texto: 'cabem até 34' }] });
    r.neutra = [...neutro.querySelectorAll('.infos .info-sug.info')].map(e => e.textContent).join() === 'melhor época,cabem até 34';
    r.semEmoji = !/[\u{1F300}-\u{1FAFF}]/u.test(s.querySelector('.infos').textContent);
    // o aviso longo fica dentro do cartão
    trocarModo('mapa');
    const caixa = document.createElement('div'); caixa.style.width = '260px'; caixa.appendChild(s); document.body.appendChild(caixa);
    r.quebra = s.querySelector('.info-sug.ruim').getBoundingClientRect().right <= s.getBoundingClientRect().right + 1;
    caixa.remove();
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });
  teste('detalhesDaSugestao (puro): época explicada (melhor / possível, com o melhor mês / fora), sol com as horas, quantos cabem e colheita', () => {
    const p = todasPlantas().find(q => temMelhor(q) && mesesDeIrProCanteiro(q).some(m => !mesesBons(q).includes(m)));
    const fora = [...Array(12)].map((_, i) => i + 1).find(m => !mesesDeIrProCanteiro(p).includes(m));
    const possivel = mesesDeIrProCanteiro(p).find(m => !mesesBons(p).includes(m)), bom = mesesBons(p)[0];
    const d = (mes, extra = {}) => detalhesDaSugestao(p, { mes, inicio: mes, ativos: mesesAtivos(p, mes), horas: p.sol + 1, livre: 4, area: 4, cabem: 10, ...extra });
    const tit = det => det.map(x => x.titulo).join(' / ');
    const r = {
      melhor: tit(d(bom)).startsWith('Melhor época'),
      possivel: d(possivel)[0].titulo === 'Época possível' && d(possivel)[0].texto.includes('não é o ideal') && d(possivel)[0].texto.includes('Melhor:'),
      fora: fora === undefined || d(fora)[0].titulo === 'Fora de época',
      sol: d(bom)[1].titulo === 'Sol ok' && d(bom)[1].texto.includes('h'), solCurto: d(bom, { horas: p.sol - 0.5 })[1].titulo === 'Sol um pouco curto',
      semMedida: d(bom, { horas: null })[1].texto.includes('não foi medido'),
      cabem: d(bom)[2].titulo === 'Cabem até 10 pés', naoCabe: d(bom, { cabem: 0, livre: 0.1 })[2].titulo === 'Não cabe',
      colheita: d(bom).some(x => ['Colheita', 'Flores'].includes(x.titulo)),
    };
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });
  teste('lista do canteiro: abrir uma planta mostra "Neste canteiro" com as explicações; o nome da planta tem a letra do Catálogo', () => {
    estado = migrar(criarExemploHorta()); invalidarSol(); trocarModo('mapa');
    zonaAtiva = estado.zonas.find(z => z.nome === 'Canteiro 1').id; buscaPlanta = ''; mudou();
    const linha = document.querySelector('.sug[data-abrir-sug]'); if (!linha) return 'sem lista';
    const st = e => { const s = getComputedStyle(e); return [s.fontFamily, s.fontSize, s.fontStyle, s.fontWeight].join('|'); };
    const nome = st(linha.querySelector('.n > b'));
    linha.click();
    const info = [...document.querySelectorAll('.sug-detalhe .sug-info li')].map(li => li.textContent);
    const r = { titulo: [...document.querySelectorAll('.sug-detalhe .rotulo-rel')].some(e => e.textContent === 'Neste canteiro'),
      epoca: info.some(s => /época/i.test(s)), espaco: info.some(s => /cabe/i.test(s)), sol: info.some(s => /sol/i.test(s)) };
    sugAberta = null; trocarModo('plantas');
    const c = document.querySelector('.card-planta .c-nome');
    r.letra = !!c && st(c) === nome && nome.includes('14px');
    trocarModo('mapa');
    return Object.values(r).every(Boolean) || JSON.stringify({ ...r, info, nome });
  });
  teste('Catálogo: o cartão mostra 🌰 quando você tem para plantar', () => {
    abrir(); const p = todasPlantas()[0];
    estado.sementes = []; const sem = !cardPlanta(p).includes('c-semente');
    estado.sementes = [p.id]; const com = cardPlanta(p).includes('🌰');
    estado.sementes = [];
    return (sem && com) || JSON.stringify({ sem, com });
  });
  teste('Catálogo: "⊘ Tirar do plano" marca a planta como Fora do plano (selo no cartão) e desmarca', () => {
    abrir(); estado.semPlano = []; trocarModo('plantas');
    const p = todasPlantas()[0]; plantaAtiva = p.id; renderDetalhe();
    document.querySelector('#detalhePlanta [data-acao="sem-plano"]').click();
    const b = () => document.querySelector('#detalhePlanta [data-acao="sem-plano"]');
    const r = { marcou: estado.semPlano.includes(p.id) && b().classList.contains('on') && b().textContent.includes('Fora do plano') };
    r.selo = cardPlanta(p).includes('Fora do plano');
    b().click();
    r.tirou = !estado.semPlano.includes(p.id) && !cardPlanta(p).includes('Fora do plano');
    trocarModo('mapa');
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });
  teste('Catálogo: "🌰 Tenho para plantar" marca e desmarca (também as de semear direto); as sem semente (alho, batata) também têm o botão', () => {
    abrir(); estado.sementes = []; trocarModo('plantas');
    const cen = todasPlantas().find(q => ondeSemear(q) === 'canteiro');
    plantaAtiva = cen.id; renderDetalhe();
    document.querySelector('#detalhePlanta [data-acao="semente"]').click();
    const marcou = temSemente(cen.id) && document.querySelector('#detalhePlanta [data-acao="semente"]').classList.contains('on');
    document.querySelector('#detalhePlanta [data-acao="semente"]').click();
    const tirou = !temSemente(cen.id);
    const sem = todasPlantas().find(q => !ondeSemear(q));
    plantaAtiva = sem.id; renderDetalhe();
    const semBotao = !!document.querySelector('#detalhePlanta [data-acao="semente"]');
    trocarModo('mapa');
    return (marcou && tirou && semBotao) || JSON.stringify({ marcou, tirou, semBotao });
  });
  teste('Painéis: arrastar a borda muda a largura (entre 200 px e meia janela); duplo clique volta ao normal', () => {
    const limites = igual([limitarLargura(120, 1400), limitarLargura(350.4, 1400), limitarLargura(900, 1400), limitarLargura(500, 300)], [200, 350, 700, 200]);
    if (limites !== true) return limites;
    const antes = { ...largurasPaineis }, gravar = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {};   // não grava a largura de verdade
    largurasPaineis = { dir: 380 }; aplicarLarguras();
    const largou = document.body.style.getPropertyValue('--larg-dir') === `${limitarLargura(380, window.innerWidth)}px`;   // (o painel anima 0,2 s até chegar lá)
    $('puxaDir').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    const voltou = !largurasPaineis.dir && !document.body.style.getPropertyValue('--larg-dir');
    largurasPaineis = antes; aplicarLarguras(); Storage.prototype.setItem = gravar;
    return (largou && voltou) || JSON.stringify({ largou, voltou, largura: document.querySelector('.painel.direita').offsetWidth });
  });

  teste('Canteiro: "Plantas desta área" só com o mês escolhido; as dos outros meses ficam separadas', () => {
    estado = migrar(criarExemploHorta()); trocarModo('mapa');
    const z = zonasPlantaveis().find(q => q.tipo === 'canteiro');
    const mesAntes = mesSol;
    mesSol = 5; invalidarSol();
    const p1 = todasPlantas().find(p => !p.perene && mesesDeIrProCanteiro(p).includes(6));
    // uma no mês (jun) e outra só no fim do ano (nov)
    const p2 = todasPlantas().find(p => p.id !== p1.id && !p.perene && !mesesAtivos(p, 11).has(6) && mesesDeIrProCanteiro(p).includes(11));
    z.plantas = [p1.id, p2.id]; z.qtd = {}; z.plantio = { [p1.id]: 6, [p2.id]: 11 };
    zonaAtiva = z.id; outrosMesesAbertos.delete(z.id); mudou();
    const box = $('zPlantio');
    const doMes = [...box.querySelectorAll('.plantas-area:not(.outros-meses) > li b')].map(b => b.textContent);
    const botao = box.querySelector('[data-outros-meses]')?.textContent || '';
    box.querySelector('[data-outros-meses]')?.click();
    const outros = [...$('zPlantio').querySelectorAll('.outros-meses > li b')].map(b => b.textContent);
    const meses = [...$('zPlantio').querySelectorAll('.outros-meses-lista .titulo-mes')].map(e => e.textContent);
    outrosMesesAbertos.delete(z.id); mesSol = mesAntes; invalidarSol();
    const ok = doMes.length === 1 && doMes[0].includes(p1.nome) && botao.includes('(1)') && outros.length === 1 && outros[0].includes(p2.nome) && meses.join() === 'Novembro';
    return ok || JSON.stringify({ doMes, botao, outros, meses });
  });

  teste('porMesDePlantar (puro): um grupo por mês a partir do mês escolhido, até o último com planta; mês vazio no meio fica com []', () => {
    const g = porMesDePlantar([{ inicio: 2 }, { inicio: 12 }, { inicio: 2 }, { inicio: 3 }, { inicio: 5 }], 10);   // a partir de novembro
    const r = g.map(x => x.mes + ':' + x.itens.length).join(' ');
    return igual(r, '12:1 1:0 2:2 3:1 4:0 5:1') === true && porMesDePlantar([], 3).length === 0 || r;
  });

  teste('calendário do canteiro: clicar no mês de plantar abre o menuzinho; "Fazer muda na estufa" põe na lista da Estufa (mesmo a que costuma ir direto), mostra a casinha e avisa (teste de uso 21/12)', () => {
    estado = migrar(criarExemploHorta()); invalidarSol(); trocarModo('mapa');
    const z = zonasPlantaveis().find(q => q.tipo === 'canteiro'), p = todasPlantas().find(q => q.id === 'rucula');
    const hoje = new Date().getMonth() + 1, mes = mesMais(hoje, mesesNaBandeja(p) + 1);
    z.plantas = [p.id]; z.qtd = { [p.id]: 6 }; z.plantio = { [p.id]: mes }; z.comeco = {}; z.compra = {}; z.viaEstufa = {};
    zonaAtiva = z.id; mudou();
    const td = () => $('zAno').querySelector('td[data-como-cal]');
    const r = { celula: !!td(), semente: !!td()?.classList.contains('semente'), antes: !planoDaEstufa([z], analiseHorta().entradasPorZona).some(l => l.p.id === p.id) };
    td()?.click();
    const menu = document.querySelector('.menu-como');
    r.menu = !!menu && !!menu.querySelector('.op-direto.on');
    $('aviso').textContent = '';
    menu?.querySelector('.op-estufa')?.click();
    r.naEstufa = planoDaEstufa([z], analiseHorta().entradasPorZona).some(l => l.p.id === p.id);
    r.casinha = !!$('zAno').querySelector('td.na-bandeja') && !td()?.classList.contains('semente');
    r.aviso = /adicionada à Estufa/.test($('aviso').textContent);
    r.fechou = !document.querySelector('.menu-como');
    // e voltar a semear tira da Estufa
    td()?.click(); document.querySelector('.menu-como .op-direto')?.click();
    r.voltou = !planoDaEstufa([z], analiseHorta().entradasPorZona).some(l => l.p.id === p.id) && !z.viaEstufa?.[p.id];
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  teste('símbolos de traço iguais em todo lugar: mapa do mês, painel do mês, tarefas da Estufa e legenda do mapa (sem 🌱🌰🪴🧺 de status) (teste de uso 21/12)', () => {
    estado = migrar(criarExemploHorta()); invalidarSol(); trocarModo('mapa');
    const r = { legenda: $('legendaMapa').querySelectorAll('.sb').length === 5 };
    // um mês com plantar e colher em algum canteiro
    let achou = false;
    for (let k = 0; k < 12 && !achou; k++) {
      mesSol = k; invalidarSol(); zonaAtiva = null; atualizarPaineis();
      const painel = $('painelCal');
      achou = !!painel.querySelector('.sub-t .sb-semente, .sub-t .sb-broto');
      if (achou) r.painelSemEmoji = ![...painel.querySelectorAll('.sub-t > span')].some(s => /🌱|🧺/.test(s.textContent));
    }
    r.painel = achou;
    const z = zonasPlantaveis().find(q => linhasCalendario(q, null).some(l => l && l.sb));
    r.mapa = !!z && linhasCalendario(z, null).every(l => typeof l === 'string' ? !/^(🌱|🪴|🧺|🌸)/.test(l) : !!desenhoDoSimbolo(l.sb));
    r.cor = !!getComputedStyle(document.documentElement).getPropertyValue('--s-semente').trim();
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  teste('cartão da planta (área selecionada): "Começo" abre o mesmo menuzinho e muda semente/estufa/comprada (teste de uso 21/12)', () => {
    estado = migrar(criarExemploHorta()); invalidarSol(); trocarModo('mapa');
    const z = zonasPlantaveis().find(q => q.tipo === 'canteiro'), p = todasPlantas().find(q => q.id === 'rucula');
    const hoje = new Date().getMonth() + 1, mes = mesMais(hoje, mesesNaBandeja(p) + 1);
    z.plantas = [p.id]; z.qtd = { [p.id]: 6 }; z.plantio = { [p.id]: mes }; z.comeco = {}; z.compra = {}; z.viaEstufa = {};
    zonaAtiva = z.id; mesSol = mes - 1; mudou();
    const btn = () => $('zPlantio').querySelector('.como-btn');
    if (!btn()) $('zPlantio').querySelector('[data-abrir-planta]')?.click();   // abre o cartão
    const r = { botao: /Semear no canteiro/.test(btn()?.textContent || '') };
    btn()?.click();
    r.menu = !!document.querySelector('.menu-como .op-direto.on');
    document.querySelector('.menu-como .op-comprada')?.click();
    r.comprada = !!z.compra?.[p.id] && /Muda comprada/.test(btn()?.textContent || '');
    return Object.values(r).every(Boolean) || JSON.stringify(r) + ' ' + $('zPlantio').innerHTML.slice(0, 300);
  });

  teste('Plano do ano (tela Ano): ↻ trocar, × tirar, quantidade e "+ planta" mudam o canteiro na hora; Ctrl+Z desfaz (teste de uso 21/12)', () => {
    estado = migrar(criarExemploHorta()); invalidarSol(); trocarModo('mapa');
    vistaCal = 'ano'; renderCalendario();
    const area = $('areaAno'), r = {};
    const z = zonasPlantaveis().find(q => (q.plantas || []).length >= 2 && q.tipo === 'canteiro');
    const linhas = () => [...area.querySelectorAll('[data-ano-tirar]')].filter(b => b.dataset.anoTirar.startsWith(z.id + '|'));
    r.titulo = /Plano do ano/.test(area.textContent);
    r.barra = !!document.querySelector('#faixaMeses [data-vista="ano"].ativo') && !!document.querySelector('#faixaMeses [data-vista="mes"]') && !/Voltar ao mapa/.test(area.textContent);
    r.botoes = linhas().length === z.plantas.length && !!area.querySelector(`[data-qtd-ano^="${z.id}|"]`) && !!area.querySelector(`[data-ano-add="${z.id}"]`);
    // quantidade
    const ent0 = z.plantas[0], q = area.querySelector(`[data-qtd-ano="${z.id}|${encodeURIComponent(ent0)}"]`);
    q.value = '7'; q.dispatchEvent(new Event('change', { bubbles: true }));
    r.qtd = z.qtd[ent0] === 7;
    // trocar (pelo menuzinho)
    const ent1 = zonaPorId(z.id).plantas[1], mes1 = analiseHorta().entradasPorZona[z.id].find(q => q.entrada === ent1).inicio;
    area.querySelector(`[data-ano-trocar="${z.id}|${encodeURIComponent(ent1)}"]`)?.click();
    const op = document.querySelector('.menu-plantas [data-ano-escolher]');
    const novoId = op?.dataset.anoEscolher.split('|')[3];
    op?.click();
    const zz = zonaPorId(z.id), nova = zz.plantas[1];
    r.trocou = !!novoId && idDaEntrada(nova) === novoId && !zz.plantas.includes(ent1) && zz.plantio[nova] === mes1;
    r.menuFechou = !document.querySelector('.menu-plantas');
    // + planta
    const antes = zz.plantas.length;
    area.querySelector(`[data-ano-add="${z.id}"]`).click();
    document.querySelector('.menu-plantas [data-ano-escolher]')?.click();
    r.mais = zonaPorId(z.id).plantas.length === antes + 1 && zonaPorId(z.id).plantio[zonaPorId(z.id).plantas.at(-1)] === mesSol + 1;
    // tirar
    const ult = zonaPorId(z.id).plantas.at(-1);
    area.querySelector(`[data-ano-tirar="${z.id}|${encodeURIComponent(ult)}"]`).click();
    r.tirou = !zonaPorId(z.id).plantas.includes(ult);
    // desfazer volta o que foi tirado
    desfazer();
    r.desfez = zonaPorId(z.id).plantas.includes(ult);
    vistaCal = 'mes'; renderCalendario();
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  teste('faixa de meses fixa no alto: a mesma em Horta, Estufa, Minhas Plantas e Diário (some no Catálogo); um mês e uma vista para todas; Sol e sombra só na Horta (teste de uso 21/12)', () => {
    estado = migrar(criarExemploHorta()); invalidarSol(); vistaCal = 'mes'; mesSol = 2; trocarModo('plantas');
    const r = {}, visivel = id => !$(id).classList.contains('fora-do-modo') && $(id).offsetParent !== null;
    for (const m of ['mapa', 'estufa', 'minhas', 'diario']) { trocarModo(m); r[m] = visivel('faixaApp') && !!$('faixaMeses').querySelector('[data-mes-cal="2"].ativo'); }
    trocarModo('plantas'); r.catalogoSem = !visivel('faixaApp'); const lay = document.querySelector('.layout').getBoundingClientRect(), st = document.querySelector('.status').getBoundingClientRect(); r.catalogoInteiro = Math.round(st.bottom) <= innerHeight + 1 && Math.round(lay.bottom) <= Math.round(st.top) + 1 && st.height > 20;
    trocarModo('mapa'); r.solNaHora = visivel('btnVerSol'); trocarModo('estufa'); r.solSoHorta = !visivel('btnVerSol');
    // Ano vale para todas: Minhas Plantas mostra o ano inteiro (só ver)
    $('faixaMeses').querySelector('[data-vista="ano"]').click();
    trocarModo('minhas'); r.minhasAno = !!$('areaMinhas').querySelector('table.gantt.leitura') && !$('areaMinhas').querySelector('[data-ano-tirar]');
    trocarModo('estufa'); r.estufaAno = !!$('areaMinhas').querySelector('.es-plano');
    $('faixaMeses').querySelector('[data-vista="mes"]').click();
    r.voltouMes = vistaCal === 'mes';
    trocarModo('mapa');
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  teste('Diário com a faixa: Mês mostra os registros daquele mês (de todos os anos); Ano mostra todos (teste de uso 21/12)', () => {
    estado = migrar(criarExemploHorta()); invalidarSol();
    const z = zonasPlantaveis()[0];
    estado.diario = [
      { id: 'tm1', data: '2025-03-10', tipo: 'nota', zona: z.id, texto: 'março passado' },
      { id: 'tm2', data: '2026-03-02', tipo: 'nota', zona: z.id, texto: 'março deste ano' },
      { id: 'tm3', data: '2026-05-20', tipo: 'nota', zona: z.id, texto: 'maio' }];
    filtroDiario.tipo = ''; filtroDiario.zona = ''; filtroDiario.planta = ''; filtroDiario.ano = '';
    vistaCal = 'mes'; mesSol = 2; trocarModo('diario');
    const r = { puro: registrosDoMes(estado.diario, 3).length === 2 };
    r.mes = $('areaDiario').querySelectorAll('.registro').length === 2 && !/maio/.test($('areaDiario').textContent.replace(/Maio de/g, ''));
    mesSol = 6; renderDiario(); r.vazio = /Nada registrado em julho/.test($('areaDiario').textContent);
    $('faixaMeses').querySelector('[data-vista="ano"]').click();
    r.ano = $('areaDiario').querySelectorAll('.registro').length === 3;
    vistaCal = 'mes'; mesSol = new Date().getMonth(); estado.diario = []; trocarModo('mapa');
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  teste('planoDaEstufa (puro): só as de muda que começam na bandeja; semear = transplantar − meses na bandeja', () => {
    const alface = plantaPorId('alface'), cenoura = plantaPorId('cenoura');
    const z = { id: 1, nome: 'C1' };
    const ents = { 1: [{ p: alface, entrada: 'alface', inicio: 3, comeco: 'muda', qtd: 10 }, { p: alface, entrada: 'alface#2', inicio: 5, comeco: 'semente', qtd: 5 }, { p: cenoura, entrada: 'cenoura', inicio: 3, comeco: 'muda', qtd: 5 }] };
    const l = planoDaEstufa([z], ents);
    const esperado = comecaNaBandeja(cenoura) ? 2 : 1;
    const x = l.find(q => q.e.entrada === 'alface');
    return (l.length === esperado && x && x.semear === mesMais(3, -mesesNaBandeja(alface)) && x.celulas === celulasPara(10)) || JSON.stringify(l.map(q => [q.e.entrada, q.semear, q.celulas]));
  });

  teste('Estufa: faixa de meses; no mês, pacotinhos do plano (sem pés e canteiro: isso fica na bandeja semeada); em Ano, a tabela de bandejas', () => {
    estado = migrar(criarExemploHorta()); mudou();
    abrirSugestaoPlano('horta'); document.querySelector('[data-ano-todo]').click(); aplicarPlano(); vistaCal = 'mes';
    trocarModo('estufa');
    const an = analiseHorta(), plano = planoDaEstufa(zonasPlantaveis(), an.entradasPorZona, (e, z) => pesDaEntrada(an, z, e));
    const mes = plano[0]?.semear;
    if (!mes) return 'nada no plano da estufa';
    document.querySelector(`#faixaMeses [data-mes-cal="${mes - 1}"]`).click();
    const noMes = new Set(plano.filter(x => x.semear === mes).map(x => x.p.id + '|' + x.inicio + '|' + chaveDoPlantio(x))).size;   // um pacotinho por canteiro
    const faixa = !!document.querySelector('#faixaApp:not(.fora-do-modo) #faixaMeses [data-mes-cal]');
    const cartoes = document.querySelectorAll('.es-bandeja.plano').length;
    const fechada = !document.querySelector('[data-es-qtd]');
    document.querySelector('.es-bandeja.plano').click();   // clicar não abre nada
    const naoAbre = !document.querySelector('.es-chao [data-es-qtd], .es-chao [data-es-mover]');
    document.querySelector('#faixaMeses [data-vista="ano"]').click();
    const linhas = document.querySelectorAll('.es-plano tr.nova').length;
    const cortados = [...document.querySelectorAll('.es-plano .quando, .es-plano .quando > span')].filter(s => s.scrollWidth > s.clientWidth + 1).map(s => s.textContent);   // nomes dos canteiros inteiros
    const an2 = analiseHorta(), bandejas = new Set(planoDaEstufa(zonasPlantaveis(), an2.entradasPorZona).map(x => x.p.id + '|' + x.semear + '|' + x.inicio)).size;
    vistaCal = 'mes'; mesSol = new Date().getMonth(); trocarModo('mapa');
    return (faixa && fechada && naoAbre && cartoes === noMes && linhas === bandejas && !cortados.length) || JSON.stringify({ cortados, faixa, fechada, naoAbre, cartoes, noMes, linhas, bandejas });
  });

  await teste('Estufa, duas prateleiras: 🌰 Semear passa a bandeja vazia para "Na estufa", ligada ao canteiro; Semear as N; tirar devolve; mudar o canteiro leva o diário junto', async () => {
    estado = migrar(criarExemploHorta());
    const hoje = new Date().getMonth() + 1;
    const doPlano = todasPlantas().filter(p => comecaNaBandeja(p) && !p.perene).slice(0, 3);
    const zs = zonasPlantaveis().filter(z => z.tipo === 'canteiro').slice(0, 2);
    for (const z of zs) { z.plantas = []; z.qtd = {}; z.plantio = {}; z.comeco = {}; }
    doPlano.forEach((p, i) => { const z = zs[0]; z.plantas.push(p.id); z.qtd[p.id] = 4 + i; z.plantio[p.id] = mesMais(hoje, mesesNaBandeja(p)); z.comeco[p.id] = 'muda'; });
    estado.diario = []; mesSol = hoje - 1; vistaCal = 'mes'; mudou(); trocarModo('estufa'); renderMinhas();
    const vazias = () => document.querySelectorAll('.es-bandeja.plano').length;
    const reais = () => document.querySelectorAll('.es-prateleira:not(.vazia) .es-bandeja').length;
    const todasBtn = () => document.querySelector('.es-rot [data-es-semear-plano]');
    const todasAntes = todasBtn()?.dataset.esSemearPlano.split('\n').length;
    document.querySelector('.es-bandeja.plano [data-es-semear-plano]').click();
    const pede = $('dialogoCaixa').textContent.includes('Para seguir o plano');
    await new Promise(q => setTimeout(q, 30)); $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await new Promise(q => setTimeout(q, 30));
    const r1 = bandejasNaEstufa()[0];
    const ligada = r1 && r1.zona === zs[0].id && r1.entrada && r1.qtd === celulasPara(zonaPorId(r1.zona).qtd[r1.entrada]);
    const feito = vazias() === 2 && reais() === 1;
    todasBtn()?.click();
    await new Promise(q => setTimeout(q, 30)); $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await new Promise(q => setTimeout(q, 30));
    const tres = bandejasNaEstufa().length === 3 && vazias() === 0 && reais() === 3 && !todasBtn();
    // tirar uma bandeja (não vingou): volta para "Para semear"
    const rt = estado.diario.find(q => q.id === bandejasNaEstufa()[2].id); rt.fim = hojeISO(); renderMinhas();
    const volta = vazias() === 1 && reais() === 2; rt.fim = undefined; renderMinhas();
    // mudar o canteiro de um plantio já semeado: a bandeja vai junto
    moverPlantio(zs[0].id, r1.entrada, zs[1].id);
    const r1d = estado.diario.find(r => r.id === r1.id);
    const junto = r1d.zona === zs[1].id && zs[1].plantas.includes(r1d.entrada) && vazias() === 0;
    trocarModo('mapa');
    return (pede && todasAntes === 3 && ligada && feito && tres && volta && junto) || JSON.stringify({ pede, todasAntes, ligada, feito, tres, volta, junto });
  });

  teste('Teste de uso (15/12, mudado em 21/12): o mês escolhido continua ao trocar de aba (faixa única); a ficha da planta é a do Catálogo (Minhas Plantas só leva até lá)', () => {
    estado = migrar(criarExemploHorta()); mudou();
    trocarModo('estufa'); document.querySelector('#faixaMeses [data-mes-cal="' + ((new Date().getMonth() + 3) % 12) + '"]').click();
    const mudou1 = mesSol !== new Date().getMonth();
    document.querySelector('[data-aba="mapa"]').click(); const volta = mesSol === (new Date().getMonth() + 3) % 12;   // continua no mês escolhido
    mesSol = new Date().getMonth();
    // um link para a Horta (não a aba de cima) leva o mês junto
    mesSol = (new Date().getMonth() + 2) % 12; trocarModo('minhas'); trocarModo('mapa'); const linkLeva = mesSol === (new Date().getMonth() + 2) % 12;
    trocarModo('minhas'); vistaMinhas = 'canteiro'; renderMinhas();
    document.querySelector('[data-mp-abrir]').click();
    const painel = $('painelMinhas'), semFicha = !painel.querySelector('.mp-foto, dl') && !!painel.querySelector('[data-ver-planta]');
    vistaMinhas = 'planta'; renderMinhas();
    const cab = document.querySelector('.mp-cartao h3 [data-ver-planta]'), id = cab.dataset.verPlanta;
    cab.click();
    const abriu = modo === 'plantas' && plantaAtiva === id;
    vistaMinhas = 'canteiro'; trocarModo('mapa');
    return (mudou1 && volta && linkLeva && semFicha && abriu) || JSON.stringify({ mudou1, volta, linkLeva, semFicha, abriu });
  });

  teste('Teste de uso (15/12): muda comprada no plano não vira bandeja; atrasadas na prateleira; + liga a bandeja ao canteiro do plano', () => {
    estado = migrar(criarExemploHorta());
    const hoje = new Date().getMonth() + 1;
    const p = todasPlantas().find(q => comecaNaBandeja(q) && !q.perene && mesesNaBandeja(q) >= 1);
    const zs = zonasPlantaveis().filter(z => z.tipo === 'canteiro').slice(0, 3);
    for (const z of zonasPlantaveis()) { z.plantas = []; z.qtd = {}; z.plantio = {}; z.comeco = {}; z.compra = {}; }
    estado.diario = []; mudou();
    // 1. o plano escolheu "muda comprada": fica anotado e a Estufa não pede para semear
    propostaPlano = { zonas: [{ aplicar: true, zona: zs[0], novas: [{ id: p.id, inicio: hoje, qtd: 4, como: 'comprada' }] }] };
    aplicarPlano();
    const an = analiseHorta();
    const comprada = zs[0].compra?.[p.id] === true && !planoDaEstufa(zonasPlantaveis(), an.entradasPorZona).length && !sugestoesDaEstufa().plano.length;
    // trocar à mão (semente ↔ muda) esquece a compra
    trocarComeco(zs[0].id, p.id); trocarComeco(zs[0].id, p.id);
    const esquece = !zs[0].compra?.[p.id];
    // 2. atrasada (o mês de semear passou, vai ao canteiro este mês): aparece na prateleira de baixo e no painel da direita
    vistaCal = 'mes'; mesSol = hoje - 1; trocarModo('estufa'); renderMinhas();
    // sem tempo de fazer a muda até o fim do mês: vira 🛒 Comprar mudas (sai da prateleira e da direita)
    const semTempo = semTempoDeMuda(p, hoje);
    const naPrateleira = semTempo ? !!document.querySelector('.es-comprar')?.textContent.includes(p.nome) && ![...document.querySelectorAll('.es-bandeja.plano')].some(b => b.textContent.includes(p.nome))
      : [...document.querySelectorAll('.es-bandeja.plano')].some(b => b.textContent.includes(p.nome) && b.querySelector('.es-tag.atrasada'));
    const naDireita = semTempo ? !sugestoesDaEstufa().plano.some(x => x.p.id === p.id) : sugestoesDaEstufa().plano.some(x => x.p.id === p.id && x.atrasada);
    // 3. + da lista (sem passar pela prateleira): a bandeja vai para o canteiro do plano, não para o primeiro da lista
    zs[0].plantas = []; zs[0].qtd = {}; zs[0].plantio = {}; zs[0].comeco = {};
    const longe = mesMais(hoje, mesesNaBandeja(p) + 1);
    zs[2].plantas = [p.id]; zs[2].qtd = { [p.id]: 5 }; zs[2].plantio = { [p.id]: longe }; zs[2].comeco = { [p.id]: 'muda' };
    mudou();
    const d = destinoDoPlano(p.id);
    const ligada = d.zona === zs[2].id && d.entrada === p.id;
    // revisão: o + de uma linha vai para o mês dela; um plantio já plantado à mão não recebe bandeja
    zs[1].plantas = [p.id]; zs[1].qtd = { [p.id]: 3 }; zs[1].plantio = { [p.id]: mesMais(hoje, mesesNaBandeja(p)) }; zs[1].comeco = { [p.id]: 'muda' }; mudou();
    const doMes = destinoDoPlano(p.id, longe).zona === zs[2].id && destinoDoPlano(p.id).zona === zs[1].id;
    estado.diario.push(novoRegistro({ tipo: 'plantio', zona: zs[1].id, planta: p.id, entrada: p.id, passo: 'plantar' })); mudou();
    const pulaPlantada = destinoDoPlano(p.id).zona === zs[2].id;
    // revisão: a comprada do plano não volta como "boa para semear agora"
    zs[0].plantas = [p.id]; zs[0].qtd = { [p.id]: 2 }; zs[0].plantio = { [p.id]: hoje }; zs[0].comeco = { [p.id]: 'muda' }; zs[0].compra = { [p.id]: true };
    zs[1].plantas = []; zs[2].plantas = []; mudou();
    const naoBoa = !sugestoesDaEstufa().boas.some(x => x.p.id === p.id);
    // revisão: copiar um canteiro não leva a compra
    zonaAtiva = zs[0].id; const antes = estado.zonas.length; duplicarZona?.(zs[0].id);
    const copia = estado.zonas.length > antes ? estado.zonas.at(-1) : null;
    const limpa = !copia || (!Object.keys(copia.compra || {}).length && !Object.keys(copia.comeco || {}).length);
    trocarModo('mapa'); mesSol = hoje - 1;
    return (comprada && esquece && naPrateleira && naDireita && ligada && doMes && pulaPlantada && naoBoa && limpa) || JSON.stringify({ comprada, esquece, naPrateleira, naDireita, ligada, doMes, pulaPlantada, naoBoa, limpa });
  });

  await teste('Estufa: a mesma planta em dois canteiros, no mesmo mês = um pacotinho e uma bandeja por canteiro; cada uma vai ao seu', async () => {
    estado = migrar(criarExemploHorta());
    const hoje = new Date().getMonth() + 1, pausa = () => new Promise(q => setTimeout(q, 30));
    const p = todasPlantas().find(q => comecaNaBandeja(q) && !q.perene);
    const zs = zonasPlantaveis().filter(z => z.tipo === 'canteiro').slice(0, 2);
    zs.forEach((z, i) => { z.plantas = [p.id]; z.qtd = { [p.id]: 4 + i * 2 }; z.plantio = { [p.id]: mesMais(hoje, mesesNaBandeja(p)) }; z.comeco = { [p.id]: 'muda' }; });
    estado.diario = []; mesSol = hoje - 1; vistaCal = 'mes'; mudou(); trocarModo('estufa'); renderMinhas();
    const cartoes = [...document.querySelectorAll('.es-bandeja.plano')].filter(c => c.textContent.includes(p.nome));
    const doisCartoes = cartoes.length === 2 && zs.every(z => cartoes.some(c => c.textContent.includes(z.nome)));
    // Semear as N: uma janela, duas bandejas, cada uma ligada ao seu canteiro, com as células de cada uma
    document.querySelector('.es-chao .es-rot [data-es-semear-plano]').click(); await pausa();
    $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await pausa();
    const bs = bandejasNaEstufa();
    const duasBandejas = bs.length === 2 && zs.every((z, i) => bs.some(r => r.zona === z.id && !r.destinos && r.qtd === celulasPara(4 + i * 2))) && !document.querySelector('.es-bandeja.plano');
    // cada uma vai ao seu canteiro, uma de cada vez
    const r0 = bs.find(r => r.zona === zs[0].id);
    document.querySelector(`[data-es-levar="${r0.id}"]`).click(); await pausa();
    $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await pausa();
    const vezes = z => estado.diario.filter(q => q.tipo === 'plantio' && q.zona === z.id && q.planta === p.id).length;
    const umaFoi = vezes(zs[0]) === 1 && vezes(zs[1]) === 0 && bandejasNaEstufa().length === 1;
    trocarModo('mapa');
    return (doisCartoes && duasBandejas && umaFoi) || JSON.stringify({ doisCartoes, n: cartoes.length, duasBandejas, bs: bs.map(r => [r.zona, r.qtd, r.destinos]), umaFoi });
  });

  teste('Faixa de meses e ano da Horta começam no mês de hoje; o ano que vem marcado antes de janeiro', () => {
    const hoje = new Date().getMonth();
    const div = document.createElement('div'); div.innerHTML = htmlFaixaMeses('mes');
    const meses = [...div.querySelectorAll('[data-mes-cal]')].map(b => Number(b.dataset.mesCal));
    const ano = div.querySelector('.ano-sep');
    const certo = meses.length === 12 && meses[0] === hoje && meses.every((m, k) => m === (hoje + k) % 12)
      && (hoje === 0 ? !ano : ano?.nextElementSibling?.dataset.mesCal === '0' && ano.textContent == new Date().getFullYear() + 1);
    estado = migrar(criarExemploHorta()); mudou();
    const tab = document.createElement('div'); tab.innerHTML = tabelaAno(zonasPlantaveis().slice(0, 1), 'compacta');
    const cab = [...tab.querySelectorAll('tr:first-child th[data-mes-cal]')].map(th => Number(th.dataset.mesCal));
    return (certo && cab[0] === hoje && cab.length === 12) || JSON.stringify({ meses, ano: ano?.textContent, cab });
  });

  teste('Canteiro: sem buscar, aparecem as boas do mês por tipo; clicar abre Combinam / Manter longe; + Pôr no canteiro põe', () => {
    const z = abrir();
    const box = $('zPlantio');
    const grupos = box.querySelectorAll('.grupo-sug').length, linha = box.querySelector('[data-abrir-sug]');
    if (!linha) return 'sem sugestões';
    const id = linha.dataset.abrirSug;
    linha.click();
    const det = $('zPlantio').querySelector('.sug-detalhe');
    const rotulos = [...(det?.querySelectorAll('.rotulo-rel') || [])].map(e => e.textContent);
    det?.querySelector('[data-add-planta]').click();
    const pos = (z.plantas || []).some(x => idDaEntrada(x) === id);
    const fechou = !$('zPlantio').querySelector('.sug-detalhe');
    return (grupos > 0 && igual(rotulos, ['Neste canteiro', 'Combinam', 'Manter longe']) === true && pos && fechou) || JSON.stringify({ grupos, rotulos, pos, fechou });
  });

  teste('Canteiro: "ver mais" mostra o resto do tipo', () => {
    abrir(); gruposAbertos.clear();
    const btn = $('zPlantio').querySelector('[data-ver-mais]');
    if (!btn) return true;
    const g = btn.closest('.grupo-sug'), antes = g.querySelectorAll('.sug').length;
    btn.click();
    const depois = [...$('zPlantio').querySelectorAll('.grupo-sug')].find(x => x.querySelector('.grupo-sug-titulo').textContent === g.querySelector('.grupo-sug-titulo').textContent).querySelectorAll('.sug').length;
    gruposAbertos.clear();
    return (antes === 4 && depois > 4) || JSON.stringify({ antes, depois });
  });

  teste('Canteiro: ano e 🧹 Limpar sempre à mostra (sem "Mais" recolhido); canteiro vazio não mostra', () => {
    const z = abrir();
    const comPlantas = !$('zMais').classList.contains('oculto') && !document.querySelector('#zMais summary') && $('zMais').tagName !== 'DETAILS';
    z.plantas = []; z.qtd = {}; z.plantio = {}; atualizarPaineis();
    const vazio = $('zMais').classList.contains('oculto');
    return (comPlantas && vazio) || JSON.stringify({ comPlantas, vazio });
  });

  teste('Limpar plantio na horta toda limpa também a estufa (opção ligada); só um canteiro não mexe na estufa', () => {
    abrir();
    estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: 'alface', qtd: 12, unidade: 'células', estufa: true }));
    Object.assign(opcoesLimpar, { escopo: 'zona', oque: 'tudo', perenes: true, estufa: true });
    const naZona = bandejasParaLimpar().length;
    abrirLimpar('horta');
    const temOpcao = !!document.querySelector('#modalGeralCaixa [data-limpar-check="estufa"]');
    executarLimpar();
    const sobrou = bandejasNaEstufa().length, plantas = estado.zonas.reduce((s, z) => s + (z.plantas || []).filter(e => !plantaPorId(idDaEntrada(e) || '')?.perene).length, 0);
    const registro = estado.diario.some(r => r.tipo === 'semeadura' && r.planta === 'alface' && r.fim);
    desfazer();
    const voltou = bandejasNaEstufa().length;
    return (naZona === 0 && temOpcao && sobrou === 0 && plantas === 0 && registro && voltou === 1) || JSON.stringify({ naZona, temOpcao, sobrou, plantas, registro, voltou });
  });

  teste('Limpar plantio com "Limpar também a estufa" desmarcado: as bandejas ficam; Enter na busca vazia não abre planta', () => {
    abrir();
    estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: 'alface', qtd: 12, unidade: 'células', estufa: true }));
    Object.assign(opcoesLimpar, { escopo: 'horta', oque: 'tudo', perenes: true, estufa: false });
    executarLimpar();
    const ficou = bandejasNaEstufa().length;
    opcoesLimpar.estufa = true;
    abrir();
    const busca = $('zPlantio').querySelector('[data-busca-planta]');
    busca.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const abriu = !!$('zPlantio').querySelector('.sug-detalhe');
    return (ficou === 1 && !abriu) || JSON.stringify({ ficou, abriu });
  });

  teste('Janela Limpar: sem "Onde" (o título diz o que limpa); todas as opções no mesmo formato', () => {
    const z = abrir();
    abrirLimpar('horta');
    const cx = $('modalGeralCaixa');
    const horta = cx.querySelector('h3').textContent.includes('horta toda') && !cx.querySelector('[data-limpar-op="escopo"]');
    const formatos = new Set([...cx.querySelectorAll('.check')].map(l => getComputedStyle(l).borderRadius + getComputedStyle(l).display));
    abrirLimpar('zona');
    const canteiro = $('modalGeralCaixa').querySelector('h3').textContent.includes(z.nome) && !$('modalGeralCaixa').querySelector('[data-limpar-check="estufa"]');
    $('modalGeral').classList.add('oculto');
    return (horta && canteiro && formatos.size === 1) || JSON.stringify({ horta, canteiro, formatos: [...formatos] });
  });

  await teste('🧹 Limpar estufa (aba Estufa): pergunta e tira as bandejas', async () => {
    abrir();
    estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: 'alface', qtd: 12, unidade: 'células', estufa: true }));
    trocarModo('estufa');
    const btn = document.querySelector('[data-limpar-estufa]');
    if (!btn) { trocarModo('mapa'); return 'sem botão'; }
    btn.click();
    await new Promise(r => setTimeout(r, 50));
    $('dialogoCaixa').querySelector('[data-resp="sim"]')?.click();
    await new Promise(r => setTimeout(r, 50));
    const sobrou = bandejasNaEstufa().length;
    trocarModo('mapa');
    return sobrou === 0 || 'sobrou ' + sobrou;
  });

  await teste('Estufa: pacotinhos (nome, canteiro em, sem semanas); planejar à mão, semear e tirar', async () => {
    estado = migrar(criarExemploHorta()); mudou();
    const hoje = new Date().getMonth() + 1, pausa = () => new Promise(r => setTimeout(r, 50));
    mesSol = hoje - 1; vistaCal = 'mes'; trocarModo('estufa'); renderMinhas();
    // pura: só as do mês
    const pura = planejadasNoMes([{ id: 'a', mes: 3 }, { id: 'b', mes: 4 }], 3).map(s => s.id).join() === 'a';
    // planejar pelo 📋 da lista ao lado (filtro Todos); de novo no mesmo mês não repete
    filtroSementes = 'todos'; buscaSementes = 'tagetes'; renderMinhas();
    // 📋 pergunta o canteiro; pode repetir: 1ª num canteiro (entra nele como muda), 2ª "Ainda não sei"
    const planejar = async canteiro => {
      document.querySelector('#painelMinhas [data-es-planejar-planta="tagetes"]').click(); await pausa();
      $('dialogoCaixa').querySelector('.pl-canteiro').value = canteiro;
      $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await pausa();
    };
    const zc = zonasPlantaveis().find(z => !(z.plantas || []).includes('tagetes'));
    await planejar(String(zc.id));
    const entrou = zc.plantas.includes('tagetes') && zc.origem.tagetes === 'prancheta' && zc.comeco.tagetes === 'muda' && !estado.semearPlanejado.length;
    const pacCant = [...document.querySelectorAll('.es-pacote')].find(c => c.textContent.includes('Tagetes') && c.textContent.includes(zc.nome));
    await planejar('');
    const marcado = document.querySelector('#painelMinhas [data-es-planejar-planta="tagetes"]').classList.contains('on')
      && document.querySelector('#painelMinhas [data-es-planejar-planta="tagetes"] .es-nb')?.textContent === String(planejadasNaTela(hoje).get('tagetes'));
    // ✕ do pacotinho com canteiro: sai do plano e do canteiro; o sem canteiro fica
    document.querySelector(`[data-es-tirar-prancheta="${zc.id}|tagetes"]`).click();
    const tirouDeNovo = entrou && !!pacCant && !zc.plantas.includes('tagetes') && estado.semearPlanejado.length === 1;
    buscaSementes = '';
    estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: 'alface', qtd: 6, unidade: 'células', estufa: true })); mudou();
    const plantinha = document.querySelector('#painelMinhas [data-es-semear="alface"]')?.classList.contains('on') && !document.querySelector('#painelMinhas [data-es-semear="tagetes"]')?.classList.contains('on');
    filtroSementes = 'sugestao'; renderMinhas();
    const naSugestao = document.querySelectorAll('#painelMinhas [data-es-semear="alface"].on').length > 0 || !sugestoesDaEstufa(true).boas.concat(sugestoesDaEstufa(true).plano).some(x => x.p.id === 'alface');
    filtroSementes = 'todos'; renderMinhas();
    estado.diario.pop(); mudou();
    const s = estado.semearPlanejado[0];
    const criou = marcado && tirouDeNovo && plantinha === true && naSugestao && estado.semearPlanejado.length === 1 && s?.planta === 'tagetes' && s.mes === hoje;
    const semCelulas = !!document.querySelector('.es-chao .es-rot .ico') && document.querySelector('.es-chao .es-rot').textContent.includes('Planejados para');
    const pac = [...document.querySelectorAll('.es-pacote')].find(c => c.textContent.includes('Tagetes'));
    const desenho = !!pac && pac.classList.contains('cat-flores') && pac.textContent.includes('canteiro em') && !pac.textContent.includes('Semana')
      && !pac.textContent.includes('células') && !pac.querySelector('.es-semanas');
    const naTarefa = htmlEstufaResumo().includes('Semear Tagetes na bandeja') && !htmlEstufaResumo().includes('semana');
    // semear: pergunta as células, vira bandeja e sai do plano
    document.querySelector('[data-es-semear-planejada]').click(); await pausa();
    $('dialogoCaixa').querySelector('.dialogo-campo').value = '9';
    $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await pausa();
    const b = bandejasNaEstufa().find(r => r.planta === 'tagetes');
    const semeou = b?.qtd === 9 && estado.semearPlanejado.length === 0;
    // tirar (✕)
    estado.semearPlanejado = [{ id: 'x1', planta: 'alface', mes: hoje }]; mudou();
    document.querySelector('[data-es-tirar-planejada="x1"]').click();
    const tirou = estado.semearPlanejado.length === 0;
    trocarModo('mapa');
    return (pura && semCelulas && criou && desenho && naTarefa && semeou && tirou)
      || JSON.stringify({ pura, semCelulas, criou, desenho, naTarefa, semeou, tirou });
  });

  await teste('Planejadas: cancelar as células mantém; meses passados somem', async () => {
    estado = migrar(criarExemploHorta()); mudou();
    const hoje = new Date().getMonth() + 1, pausa = () => new Promise(r => setTimeout(r, 50));
    mesSol = hoje - 1; vistaCal = 'mes'; trocarModo('estufa'); renderMinhas();
    // a prancheta de uma que já está no plano (✨) pergunta o canteiro de mais uma; cancelar não muda nada
    abrirSugestaoPlano('horta'); document.querySelector('[data-ano-todo]').click(); aplicarPlano(); vistaCal = 'mes'; document.querySelectorAll('.modal-fundo').forEach(m => m.classList.add('oculto')); trocarModo('estufa');
    const doPl = [...planejadasNaTela(hoje).keys()][0], nAntes = planejadasNaTela(hoje).get(doPl);
    let ambiguo = false;
    if (doPl) {
      const pr = planejarPlanta(doPl, hoje); await pausa();
      const pergunta = !!$('dialogoCaixa').querySelector('.pl-canteiro');
      $('dialogoCaixa').querySelector('[data-resp="nao"]').click(); await pr;
      ambiguo = pergunta && !estado.semearPlanejado.length && planejadasNaTela(hoje).get(doPl) === nAntes;
    }
    estado.semearPlanejado = [{ id: 'k1', planta: 'tagetes', mes: hoje, ano: anoDoMes(hoje) }]; mudou();
    document.querySelector('[data-es-semear-planejada="k1"]').click(); await pausa();
    $('dialogoCaixa').querySelector('[data-resp="nao"]').click(); await pausa();
    const ficou = estado.semearPlanejado.length === 1 && !bandejasNaEstufa().length;
    const d = new Date(2027, 5, 10);   // junho de 2027
    const validas = planejadasValidas([{ id: 'v', mes: 5, ano: 2027 }, { id: 'w', mes: 6, ano: 2027 }, { id: 'x', mes: 1, ano: 2028 }], d).map(s => s.id).join() === 'w,x';
    const ano = anoDoMes(5, d) === 2028 && anoDoMes(6, d) === 2027;
    trocarModo('mapa');
    return (ambiguo && ficou && validas && ano) || JSON.stringify({ doPl, ambiguo, ficou, validas, ano });
  });

  teste('Bandeja de mudas: 8 células; menos de 8 espalhadas sempre no mesmo lugar; mais de 8, a última vira +N', () => {
    const c3 = celulasDaBandeja(3, 'abc'), c3b = celulasDaBandeja(3, 'abc'), c3c = celulasDaBandeja(3, 'xyz9');
    const tres = c3.length === 8 && c3.filter(x => x === 'muda').length === 3 && c3.join() === c3b.join();
    const espalha = c3.join() !== 'muda,muda,muda,,,,,' || c3c.join() !== 'muda,muda,muda,,,,,';
    const oito = celulasDaBandeja(8, 'a').every(x => x === 'muda');
    const doze = celulasDaBandeja(12, 'a'); const mais = doze.slice(0, 7).every(x => x === 'muda') && doze[7] === '+5';
    const nomes = partesDoNome('Espinafre da Nova Zelândia').join('|') === 'Espinafre|da Nova Zelândia' && partesDoNome('Tomate (outros tipos)').join('|') === 'Tomate|outros tipos' && partesDoNome('Couve').join('|') === 'Couve|';
    return (tres && espalha && oito && mais && nomes) || JSON.stringify({ c3, c3c, oito, doze, n1: partesDoNome('Espinafre da Nova Zelândia'), n2: partesDoNome('Tomate (outros tipos)') });
  });

  await teste('Bandeja: nome em duas linhas; ✎ variedade escreve, aparece na plaquinha, no Diário e vai junto ao canteiro', async () => {
    estado = migrar(criarExemploHorta()); estado.diario = []; mudou();
    const pausa = () => new Promise(q => setTimeout(q, 40));
    estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: 'tomate', qtd: 8, unidade: 'células', estufa: true }));
    mesSol = new Date().getMonth(); vistaCal = 'mes'; trocarModo('estufa'); renderMinhas();
    const b = document.querySelector('.es-muda [data-es-variedade]');
    const duas = document.querySelector('.es-muda .es-pac-nome').textContent.includes('Tomate') && !document.querySelector('.es-muda .es-pac-nome').textContent.includes('(') && b.textContent.replace('✎', '').trim() === 'outros tipos' && b.textContent.includes('✎');
    b.click(); await pausa();
    $('dialogoCaixa').querySelector('.dialogo-campo').value = '<b>x</b> Cereja';
    $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await pausa();
    const escapado = !document.querySelector('.es-muda .es-plaquinha b') && document.querySelector('.es-muda [data-es-variedade]').textContent.includes('<b>');
    document.querySelector('.es-muda [data-es-variedade]').click(); await pausa();
    $('dialogoCaixa').querySelector('.dialogo-campo').value = 'Cereja Preto';
    $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await pausa();
    const r = estado.diario[0];
    const escreveu = r.variedade === 'Cereja Preto' && document.querySelector('.es-muda [data-es-variedade]').textContent.replace('✎', '').trim() === 'Cereja Preto';
    const noDiario = cartaoRegistro(r).includes('Cereja Preto');
    const z = zonasPlantaveis()[0];
    levarAoCanteiro(r.id, z.id);
    const plantio = estado.diario.find(q => q.tipo === 'plantio' && q.planta === 'tomate');
    const junto = plantio?.variedade === 'Cereja Preto';
    trocarModo('mapa');
    return (duas && escapado && escreveu && noDiario && junto) || JSON.stringify({ duas, escapado, escreveu, noDiario, junto });
  });

  teste('Estufa › Ano: Por planta (juntas, nome uma vez) ou Por tempo (na ordem de semear, nome em todas) (teste de uso 25/12)', () => {
    estado = migrar(criarExemploHorta()); estado.diario = [];
    const hoje = new Date().getMonth() + 1, ps = todasPlantas().filter(p => comecaNaBandeja(p) && !p.perene).slice(0, 2), zs = zonasPlantaveis().filter(z => z.tipo === 'canteiro').slice(0, 2);
    zonasPlantaveis().forEach(z => { z.plantas = []; z.qtd = {}; z.plantio = {}; z.comeco = {}; });
    const por = (z, p, meses) => { z.plantas.push(p.id); z.qtd[p.id] = 4; z.plantio[p.id] = mesMais(hoje, meses); z.comeco[p.id] = 'muda'; };
    por(zs[0], ps[0], 3); por(zs[0], ps[1], 5); por(zs[1], ps[0], 8);   // a 1ª planta antes e depois da 2ª
    const antes = ordemPlanoEstufa; vistaCal = 'ano'; mudou(); trocarModo('estufa');
    const ver = o => { document.querySelector(`[data-es-ordem="${o}"]`).click(); return [...document.querySelectorAll('.es-plano tr.nova')].map(tr => ({ nome: tr.querySelector('.nome-pl').title, mes: [...tr.children].findIndex(td => td.querySelector('.cel-es')) })); };
    const A = ps[0].nome, B = ps[1].nome, nomes = l => l.map(x => x.nome).join();
    const planta = ver('planta'), tempo = ver('tempo'), ativa = document.querySelector('.es-plano .seg .ativa')?.dataset.esOrdem === 'tempo';
    ordemPlanoEstufa = antes; vistaCal = 'mes'; trocarModo('mapa');
    const r = { planta: nomes(planta) === [A, '', B].join(), tempo: nomes(tempo) === [A, B, A].join(), emOrdem: tempo.every((x, i) => !i || x.mes >= tempo[i - 1].mes), ativa };
    return Object.values(r).every(Boolean) || JSON.stringify({ ...r, planta, tempo });
  });

  teste('Estufa: arrastar muda a ordem das bandejas (bancada) e dos pacotinhos (chão); só dentro do mesmo lugar; Ctrl+Z volta', () => {
    const pura = naOrdem(['a', 'b', 'c'], x => x, ['c', 'a']).join() === 'c,a,b'
      && moverNaOrdem(['a', 'b', 'c'], 'c', 'a').join() === 'c,a,b' && moverNaOrdem(['a', 'b', 'c'], 'a', 'c', true).join() === 'b,c,a'
      && moverNaOrdem(['a', 'b'], 'x', 'a').join() === 'a,b';
    estado = migrar(criarExemploHorta()); estado.diario = []; mudou();
    const hoje = new Date().getMonth() + 1;
    ['alface', 'couve', 'tomate'].forEach(id => estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: id, qtd: 6, unidade: 'células', estufa: true })));
    estado.semearPlanejado = ['tagetes', 'cosmos'].map((id, i) => ({ id: 'm' + i, planta: id, mes: hoje, ano: anoDoMes(hoje) }));
    mesSol = hoje - 1; vistaCal = 'mes'; mudou(); trocarModo('estufa'); renderMinhas();
    const bancada = () => [...document.querySelectorAll('#areaMinhas [data-arrastar^="bancada|"]')].map(el => plantaPorId(estado.diario.find(r => r.id === el.dataset.arrastar.slice(8)).planta).id).join();
    const chao = () => [...document.querySelectorAll('#areaMinhas [data-arrastar^="chao|mao|"]')].map(el => el.dataset.arrastar).join();
    const antes = bancada();
    const arrastar = (de, para, depois) => {
      const dt = new DataTransfer(), b = para.getBoundingClientRect(), x = depois ? b.right - 2 : b.left + 2, y = b.top + 5;
      de.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      para.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
      para.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
      de.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    };
    const bs = () => [...document.querySelectorAll('#areaMinhas [data-arrastar^="bancada|"]')];
    arrastar(bs()[2], bs()[0], false);   // a 3ª vai para o começo
    const moveu = bancada() === 'tomate,alface,couve' && antes === 'alface,couve,tomate';
    estado.ordemEstufa.chao = ['outro|1'];   // ordem de outro mês: não pode sumir
    const ps = () => [...document.querySelectorAll('#areaMinhas [data-arrastar^="chao|mao|"]')];
    arrastar(ps()[0], ps()[1], true);   // a 1ª depois da 2ª
    const chaoMoveu = chao() === 'chao|mao|m1,chao|mao|m0' && estado.ordemEstufa.chao.includes('outro|1');
    arrastar(bs()[0], ps()[0], false);   // bandeja no chão: não muda nada
    const separado = bancada() === 'tomate,alface,couve' && chao() === 'chao|mao|m1,chao|mao|m0';
    desfazer(); renderMinhas();
    const desfez = chao() === 'chao|mao|m0,chao|mao|m1';
    // no vazio depois da última: vai para o fim da fileira (teste de uso 25/12)
    const cx = [{ left: 0, right: 10, top: 0, bottom: 10 }, { left: 20, right: 30, top: 0, bottom: 10 }, { left: 0, right: 10, top: 20, bottom: 30 }];
    const perto = maisPerto(cx, 90, 5) === 1 && maisPerto(cx, 90, 25) === 2 && maisPerto(cx, 5, 5) === 0 && maisPerto([], 1, 1) === -1;
    const ids = () => bs().map(el => el.dataset.arrastar), ordem0 = ids(), ult = bs().at(-1).getBoundingClientRect(), prat = bs()[0].parentElement, dt = new DataTransfer();
    const ev = (el, tipo) => el.dispatchEvent(new DragEvent(tipo, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: ult.right + 6, clientY: ult.top + 30 }));
    let img = null; dt.setDragImage = el => { img = el; };
    ev(bs()[0], 'dragstart');
    const foto = !!img && img !== bs()[0] && img.isConnected && img.offsetHeight > 100 && ['::before', '::after'].every(q => getComputedStyle(img, q).content === 'none')   // a imagem: só a bandeja, sem a prateleira
      && getComputedStyle(bs()[0]).opacity === '1';   // clareia só o conteúdo dela: as vizinhas não mudam
    ev(prat, 'dragover');
    const linha = bs().at(-1).classList.contains('soltar-depois');
    ev($('areaMinhas'), 'dragover'); const semLinha = !document.querySelector('.soltar-depois, .soltar-antes');
    ev(prat, 'drop');
    const noFim = ids().join() === [...ordem0.slice(1), ordem0[0]].join();
    trocarModo('mapa');
    return (pura && moveu && chaoMoveu && separado && desfez && perto && linha && semLinha && noFim && foto) || JSON.stringify({ foto, perto, linha, semLinha, noFim, pura, antes, b: bancada(), c: chao(), moveu, chaoMoveu, separado, desfez });
  });

  await teste('Estufa: 🧹 Limpar planejados tira os meus; os do ✨ Sugerir só marcando (saem dos canteiros); outros meses ficam', async () => {
    estado = migrar(criarExemploHorta()); mudou();
    const pausa = () => new Promise(q => setTimeout(q, 40)), hoje = new Date().getMonth() + 1, outro = hoje % 12 + 1;
    abrirSugestaoPlano('horta'); document.querySelector('[data-ano-todo]').click(); aplicarPlano(); vistaCal = 'mes'; document.querySelectorAll('.modal-fundo').forEach(m => m.classList.add('oculto'));
    estado.semearPlanejado = [{ id: 'a', planta: 'tagetes', mes: hoje, ano: anoDoMes(hoje) }, { id: 'b', planta: 'cosmos', mes: outro, ano: anoDoMes(outro) }];
    mesSol = hoje - 1; vistaCal = 'mes'; mudou(); trocarModo('estufa'); renderMinhas();
    const sugAntes = planoDoMes(hoje, bandejasNaEstufa()).semear.flatMap(g => g.falta).length;
    // 1ª vez: sem marcar — só os meus deste mês
    document.querySelector('[data-limpar-planejados]').click(); await pausa();
    const temOpcao = !!$('dialogoCaixa').querySelector('[data-lp-sug]') === (sugAntes > 0);
    $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await pausa();
    const soMeus = estado.semearPlanejado.map(s => s.id).join() === 'b' && planoDoMes(hoje, bandejasNaEstufa()).semear.flatMap(g => g.falta).length === sugAntes;
    // 2ª vez: marcando os do Sugerir
    let comSug = true;
    if (sugAntes) {
      document.querySelector('[data-limpar-planejados]').click(); await pausa();
      $('dialogoCaixa').querySelector('[data-lp-sug]').checked = true;
      $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await pausa();
      comSug = planoDoMes(hoje, bandejasNaEstufa()).semear.flatMap(g => g.falta).length === 0 && !document.querySelector('[data-limpar-planejados]');
    }
    trocarModo('mapa');
    return (sugAntes > 0 && temOpcao && soMeus && comSug) || JSON.stringify({ sugAntes, temOpcao, soMeus, comSug });
  });

  teste('Estufa: duas bandejas da mesma planta para o mesmo canteiro — levar uma não leva a outra; a plantinha mostra quantas há', () => {
    estado = migrar(criarExemploHorta()); estado.diario = []; mudou();
    const z = estado.zonas.find(x => TIPOS_PLANTAVEIS.includes(x.tipo));
    const a = novoRegistro({ tipo: 'semeadura', planta: 'abobrinha', qtd: 6, unidade: 'células', estufa: true, zona: z.id, entrada: 'abobrinha' });
    const b = novoRegistro({ tipo: 'semeadura', planta: 'abobrinha', qtd: 6, unidade: 'células', estufa: true, zona: z.id, entrada: 'abobrinha' });
    estado.diario.push(a, b); mudou(); trocarModo('estufa'); renderMinhas();
    const nb = document.querySelector('[data-es-semear="abobrinha"] .es-nb')?.textContent === '2';
    levarAoCanteiro(a.id, z.id);
    const ficou = bandejasNaEstufa().map(r => r.id).join() === b.id;
    levarAoCanteiro(b.id, z.id);
    const foi = bandejasNaEstufa().length === 0 && estado.diario.filter(r => r.tipo === 'plantio' && r.planta === 'abobrinha').length === 2;
    trocarModo('mapa');
    return (nb && ficou && foi) || JSON.stringify({ nb, ficou, foi });
  });

  await teste('Bandeja: "Levar ao <canteiro>" abre os botõezinhos (o do plano já marcado, com a ocupação do mês); sem canteiro, escolhe na hora', async () => {
    estado = migrar(criarExemploHorta()); estado.diario = []; mudou();
    const pausa = () => new Promise(q => setTimeout(q, 40));
    const [z1, z2] = zonasPlantaveis().sort(ordemNome);
    const a = novoRegistro({ tipo: 'semeadura', planta: 'alface', qtd: 6, unidade: 'células', estufa: true });
    const b = novoRegistro({ tipo: 'semeadura', planta: 'couve', qtd: 6, unidade: 'células', estufa: true }); b.destino = z1.id;
    estado.diario.push(a, b); mesSol = new Date().getMonth(); vistaCal = 'mes'; mudou(); trocarModo('estufa'); renderMinhas();
    const btA = document.querySelector(`[data-es-levar="${a.id}"]`), btB = document.querySelector(`[data-es-levar="${b.id}"]`);
    const textos = !document.querySelector('.es-muda select') && btA.textContent.trim() === 'Levar ao canteiro ›' && btB.textContent.includes(z1.nome);
    // com canteiro: abre já marcado, com bolinhas; confirmar leva
    btB.click(); await pausa();
    const marcado = $('dialogoCaixa').querySelector('.pl-cants .on')?.dataset.plCant === String(z1.id) && !!$('dialogoCaixa').querySelector('.pl-cants .pl-sit') && !!$('dialogoCaixa').querySelector('.pl-legenda');
    $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await pausa();
    const levouB = b.levadaPara === z1.id;
    // sem canteiro: escolhe o 2º na hora
    document.querySelector(`[data-es-levar="${a.id}"]`).click(); await pausa();
    $('dialogoCaixa').querySelector(`[data-pl-cant="${z2.id}"]`).click();
    $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await pausa();
    const levouA = a.levadaPara === z2.id && estado.diario.some(q => q.tipo === 'plantio' && q.zona === z2.id && q.planta === 'alface');
    trocarModo('mapa');
    return (textos && marcado && levouB && levouA) || JSON.stringify({ textos, marcado, levouB, levouA });
  });

  teste('Estufa: bandeja solta vale para um plantio do plano só; o planejado pela 📋 sempre vira pacotinho', () => {
    estado = migrar(criarExemploHorta()); estado.diario = []; mudou();
    const hoje = new Date().getMonth() + 1, p = plantaPorId('alho-poro');
    const zs = zonasPlantaveis().filter(z => z.tipo === 'canteiro').slice(0, 3);
    const mesPl = mesDePlantarAMuda(p, hoje);
    // dois do ✨ e dois da 📋
    zs.slice(0, 2).forEach(z => { z.plantas = [...z.plantas, 'alho-poro']; z.plantio['alho-poro'] = mesPl; z.comeco['alho-poro'] = 'muda'; z.origem = { ...(z.origem || {}), 'alho-poro': 'plano' }; });
    [zs[0], zs[2]].forEach(z => { z.plantas = [...z.plantas, 'alho-poro#9']; z.plantio['alho-poro#9'] = mesPl; z.comeco['alho-poro#9'] = 'muda'; z.origem = { ...(z.origem || {}), 'alho-poro#9': 'prancheta' }; });
    estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: 'alho-poro', qtd: 6, unidade: 'células', estufa: true }));   // uma solta
    mudou();
    const falta = planoDoMes(hoje, bandejasNaEstufa()).semear.filter(g => g.p.id === 'alho-poro' && g.falta.length);
    const daPr = falta.filter(g => g.itens[0].z.origem[g.itens[0].e.entrada] === 'prancheta').length;
    return (falta.length === 3 && daPr === 2) || JSON.stringify({ n: falta.length, daPr });
  });

  await teste('Revisão v24: 📋 com canteiro aparece no mês planejado; Limpar planejados não tira o já semeado; solta com canteiro escolhido não cobre outro; Levar trocando o canteiro = um Ctrl+Z', async () => {
    estado = migrar(criarExemploHorta()); estado.diario = []; mudou();
    const hoje = new Date().getMonth() + 1, pausa = () => new Promise(q => setTimeout(q, 40));
    let zs = zonasPlantaveis().filter(z => z.tipo === 'canteiro').sort(ordemNome);
    // 1. 📋 num canteiro: o pacotinho fica no mês da tela (mesmo quando o transplante teria folga)
    const testadas = todasPlantas().filter(p => comecaNaBandeja(p)).slice(0, 25);
    const fora = [];
    for (const p of testadas) {
      const pr = planejarPlanta(p.id, hoje); await pausa();
      $('dialogoCaixa').querySelector('.pl-canteiro').value = String(zs[0].id);
      $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await pr;
      if (!daPrancheta(hoje).some(x => x.p.id === p.id)) fora.push(p.id);
    }
    // 2. já semeado (bandeja ligada) não entra no Limpar planejados
    const x = daPrancheta(hoje)[0];
    estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: x.p.id, qtd: 6, unidade: 'células', estufa: true, zona: x.z.id, entrada: x.e.entrada }));
    const limpa = !daPrancheta(hoje).some(y => y.z.id === x.z.id && y.e.entrada === x.e.entrada);
    // 3. solta com canteiro escolhido: cobre só o plantio daquele canteiro
    estado = migrar(criarExemploHorta()); estado.diario = [];
    zs = zonasPlantaveis().filter(z => z.tipo === 'canteiro').sort(ordemNome);
    const p = plantaPorId('alho-poro'), mesPl = mesMais(hoje, mesesNaBandeja(p));
    zs.slice(0, 2).forEach(z => { z.plantas = [...z.plantas, 'alho-poro']; z.plantio['alho-poro'] = mesPl; z.comeco['alho-poro'] = 'muda'; z.origem = { ...(z.origem || {}), 'alho-poro': 'plano' }; });
    estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: 'alho-poro', qtd: 6, unidade: 'células', estufa: true, destino: zs[1].id }));
    mudou();
    const falta = planoDoMes(hoje, bandejasNaEstufa()).semear.filter(g => g.p.id === 'alho-poro' && g.falta.length).map(g => g.itens[0].z.id);
    const cobre = falta.length === 1 && falta[0] === zs[0].id;
    // 4. Levar trocando o canteiro: um Ctrl+Z volta tudo
    estado.diario = [novoRegistro({ tipo: 'semeadura', planta: 'alho-poro', qtd: 6, unidade: 'células', estufa: true, zona: zs[0].id, entrada: 'alho-poro' })];
    historico = []; mudou();
    const rid = estado.diario[0].id, antes = JSON.stringify(estado);
    const lv = levarDaBandeja(rid); await pausa();
    $('dialogoCaixa').querySelector(`[data-pl-cant="${zs[2].id}"]`).click();
    $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await lv;
    const levou = !!estado.diario.find(r => r.id === rid)?.levadaPara;
    const umZ = historico.length === 1 && (desfazer(), JSON.stringify(estado) === antes);
    // 5. foco não vai para o campo escondido: Enter funciona
    const pf = planejarPlanta('alface', hoje); await new Promise(q => setTimeout(q, 80));
    const foco = document.activeElement?.type !== 'hidden' && $('dialogoCaixa').contains(document.activeElement);
    $('dialogoCaixa').querySelector('[data-resp="nao"]').click(); await pf;
    return (!fora.length && limpa && cobre && levou && umZ && foco) || JSON.stringify({ fora, limpa, falta, levou, umZ, h: historico.length, foco });
  });

  await teste('Estufa: "Semear todos (N)" conta e semeia também os planejados sem canteiro', async () => {
    estado = migrar(criarExemploHorta()); estado.diario = [];
    const hoje = new Date().getMonth() + 1, pausa = () => new Promise(q => setTimeout(q, 40));
    const p = plantaPorId('alho-poro'), z = zonasPlantaveis().find(q => q.tipo === 'canteiro');
    z.plantas = [...z.plantas, 'alho-poro']; z.plantio['alho-poro'] = mesDePlantarAMuda(p, hoje); z.comeco['alho-poro'] = 'muda';
    estado.semearPlanejado = [{ id: 'm1', planta: 'cosmos', mes: hoje, ano: anoDoMes(hoje) }];
    mesSol = hoje - 1; vistaCal = 'mes'; mudou(); trocarModo('estufa'); renderMinhas();
    const bt = document.querySelector('.es-chao .es-rot [data-es-semear-plano]');
    const n = planoDoMes(hoje, bandejasNaEstufa()).semear.filter(g => g.falta.length).length + 1;
    const conta = !!bt && bt.textContent.includes(`Semear todos (${n})`);
    bt.click(); await pausa();
    const linhas = $('dialogoCaixa').querySelectorAll('[data-pl-cel]').length === n && $('dialogoCaixa').textContent.includes(z.nome);
    // o sem canteiro escolhe aqui: ➜ Ainda não sei ✎ abre os botõezinhos
    const outro = zonasPlantaveis().find(q => q.id !== z.id);
    $('dialogoCaixa').querySelector('[data-pl-abrir]').click();
    $('dialogoCaixa').querySelector(`.pl-linha:has([data-pl-abrir]) [data-pl-cant="${outro.id}"]`).click();
    const mostrou = $('dialogoCaixa').querySelector('[data-pl-abrir]').textContent.includes(outro.nome);
    $('dialogoCaixa').querySelector('[data-resp="sim"]').click(); await pausa();
    const bs = bandejasNaEstufa();
    const semeou = bs.length === n && bs.some(r => r.planta === 'cosmos' && !r.zona && r.destino === outro.id) && bs.some(r => r.planta === 'alho-poro' && r.zona === z.id) && !estado.semearPlanejado.length;
    trocarModo('mapa');
    return (conta && linhas && mostrou && semeou) || JSON.stringify({ conta, n, txt: bt?.textContent, linhas, mostrou, semeou, bs: bs.length });
  });

  // REGRA DAS LETRAS: nada abaixo de 12. Acrescentar aqui cada tela ou janela nova.
  teste('Estufa: muda sem tempo de fazer (plantar neste mês) sai do semear e vira 🛒 Comprar mudas, também na Lista de compras', () => {
    abrir(); estado.diario = []; estado.semearPlanejado = [];
    const m = new Date().getMonth() + 1, z = zonasPlantaveis()[0];
    const p = todasPlantas().find(q => comecaNaBandeja(q) && !q.perene && diasBandeja(q)[0] >= 31);   // nunca dá tempo no mesmo mês
    z.plantas = [...z.plantas, p.id]; z.plantio = { ...z.plantio, [p.id]: m }; z.comeco = { ...(z.comeco || {}), [p.id]: 'muda' }; z.qtd = { ...(z.qtd || {}), [p.id]: 3 };
    invalidarSol(); mudou();
    const pl = planoDoMes(m, bandejasNaEstufa());
    const r = { comprar: pl.comprar.some(g => g.p.id === p.id), semear: !pl.semear.some(g => g.p.id === p.id && g.itens.some(x => x.z.id === z.id)),
      direita: !sugestoesDaEstufa().plano.some(x => x.p.id === p.id && x.zonas.includes(z)) };
    mesSol = m - 1; vistaCal = 'mes'; trocarModo('estufa');
    const linha = document.querySelector('#areaMinhas .es-comprar, .es-comprar');
    r.linha = !!linha && linha.textContent.includes('Comprar mudas') && linha.textContent.includes(p.nome);
    const mudas = itensDeCompra(m, 1).Mudas || [];
    r.compras = mudas.some(it => it.p.id === p.id && it.semTempo && /compre prontas/.test(extraDaCompra(it)));
    trocarModo('mapa');
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });
  await teste('Estufa: pacotinho com o nome em cima e a variedade (✎) embaixo; a variedade escrita vai para a bandeja ao semear', async () => {
    abrir(); estado.diario = []; estado.semearPlanejado = [];
    const m = new Date().getMonth() + 1, z = zonasPlantaveis()[0];
    const p = todasPlantas().find(q => comecaNaBandeja(q) && !q.perene && /\(/.test(q.nome) && mesesNaBandeja(q) === 1)   // ex.: "Tomate (outros tipos)"
      || todasPlantas().find(q => comecaNaBandeja(q) && !q.perene && mesesNaBandeja(q) === 1);
    const ini = mesMais(m, 1);
    z.plantas = [...z.plantas, p.id]; z.plantio = { ...z.plantio, [p.id]: ini }; z.comeco = { ...(z.comeco || {}), [p.id]: 'muda' }; z.qtd = { ...(z.qtd || {}), [p.id]: 3 };
    invalidarSol(); mudou();
    mesSol = m - 1; vistaCal = 'mes'; trocarModo('estufa');
    const k = `${z.id}|${p.id}`, botao = () => document.querySelector(`[data-es-var-pacote="${k}"]`);
    const [nome, detalhe] = partesDoNome(p.nome);
    const pac = botao()?.closest('.es-pacote');
    const r = { nome: !!pac && pac.querySelector('.es-pac-nome').textContent.trim() === nome,
      lapis: !!botao() && botao().textContent.includes('✎') && (!detalhe || botao().textContent.includes(detalhe)) };
    const orig = window.perguntar;
    window.perguntar = async () => 'Cereja Preto';
    await nomearVariedadePacote(k);
    r.escrita = zonaPorId(z.id).variedade?.[p.id] === 'Cereja Preto' && botao()?.textContent.includes('Cereja Preto');
    window.perguntar = async () => [{ n: 6, cant: null }];
    await semearDoPlano([k]);
    window.perguntar = orig;
    const b = estado.diario.find(q => q.tipo === 'semeadura' && q.planta === p.id);
    r.bandeja = b?.variedade === 'Cereja Preto';
    trocarModo('mapa');
    return Object.values(r).every(Boolean) || JSON.stringify({ ...r, p: p.id });
  });
  teste('Estufa: a lista abre em Todos; "Do plano" por mês de semear (Semear agora, depois cada mês; mês vazio diz "Nada planejado"), sem linhas de detalhe', () => {
    abrir(); estado.diario = []; filtroSementes = null; buscaSementes = '';
    const m = new Date().getMonth() + 1, z = zonasPlantaveis()[0];
    const p = todasPlantas().find(q => comecaNaBandeja(q) && !q.perene && mesesNaBandeja(q) === 1 && !(z.plantas || []).includes(q.id));
    z.plantas = [...z.plantas, p.id]; z.plantio = { ...z.plantio, [p.id]: mesMais(m, 4) }; z.comeco = { ...(z.comeco || {}), [p.id]: 'muda' }; z.qtd = { ...(z.qtd || {}), [p.id]: 3 };   // semear daqui a 3 meses
    invalidarSol(); mudou(); trocarModo('estufa');
    const r = { todos: document.querySelector('#painelMinhas .es-filtro .ativa')?.dataset.esFiltro === 'todos' };
    document.querySelector('[data-es-filtro="sugestao"]').click();
    const lista = document.querySelector('#painelMinhas .es-lista');
    const titulos = [...lista.querySelectorAll('.es-mes')].map(e => e.textContent);
    const mes3 = MESES[mesMais(m, 3) - 1];
    r.ordem = titulos[0] === 'Semear agora' && titulos.indexOf(mes3) > 0;
    const k = [...lista.children].findIndex(e => e.textContent === mes3);
    r.noMes = [...lista.children].slice(k + 1).find(e => !e.matches('.es-mes'))?.querySelector('b')?.textContent === p.nome
      || [...lista.children].slice(k + 1, [...lista.children].findIndex((e, i) => i > k && e.matches('.es-mes'))).some(e => e.querySelector('b')?.textContent === p.nome);
    r.vazios = [...lista.querySelectorAll('.es-mes')].every(e => !e.nextElementSibling || !e.nextElementSibling.matches('.es-mes'));   // título sem nada embaixo não fica sozinho
    r.semDetalhe = !lista.querySelector('.es-item small');
    filtroSementes = null; trocarModo('mapa');
    return Object.values(r).every(Boolean) || JSON.stringify({ ...r, titulos });
  });
  teste('padrão visual: os títulos de grupo de lista (Áreas, Tarefas, lista de sementes, meses das plantas do canteiro) têm a mesma letra de subtítulo e a mesma faixa', () => {
    abrir(); filtroSementes = 'todos';
    const estilo = e => { const s = getComputedStyle(e); return [s.fontFamily, s.fontSize, s.fontStyle, s.fontWeight, s.backgroundColor].join('|'); };
    const letra = e => e ? estilo(e).split('|').slice(0, 4).join('|') : 'faltou', fundo = e => e ? getComputedStyle(e).backgroundColor : 'faltou';
    const r = { letras: [], fundos: [] };
    const medir = (texto, caixa) => { r.letras.push(letra(document.querySelector(texto))); r.fundos.push(fundo(document.querySelector(caixa))); };
    trocarModo('mapa');
    medir('.grupo-zonas .nome', '.grupo-zonas'); medir('.tarefas:not(.canteiro-t) > summary', '.tarefas:not(.canteiro-t) > summary');
    const zc = estado.zonas.find(z => (z.plantas || []).length > 1); zonaAtiva = zc.id; outrosMesesAbertos.add(zc.id); mudou();
    medir('#zPlantio .titulo-mes', '#zPlantio .titulo-mes'); outrosMesesAbertos.delete(zc.id);
    trocarModo('estufa');
    medir('#painelMinhas .es-lista .es-mes', '#painelMinhas .es-lista .es-mes');
    trocarModo('mapa'); filtroSementes = null;
    return (new Set(r.letras).size === 1 && r.letras[0].includes('14px') && new Set(r.fundos).size === 1 && r.fundos[0] !== 'rgba(0, 0, 0, 0)') || JSON.stringify(r);
  });
  teste('Plano do ano com ✨ sugestões: tracejadas e misturadas por mês; ✓ aceita (as outras ficam); Ctrl+Z desfaz e a sugestão volta; "sugerir" do canteiro; Fechar (teste de uso 21/12)', () => {
    estado = migrar(criarExemploHorta()); invalidarSol(); estado.semPlano = []; vistaCal = 'mes'; trocarModo('estufa');
    const conta = () => estado.zonas.reduce((s, z) => s + (z.plantas || []).length, 0), n0 = conta();
    document.querySelector('[data-sugerir-plano="horta"]').click();   // da Estufa: vai para a Horta › Ano
    const r = { abriu: modo === 'mapa' && vistaCal === 'ano' && !!document.querySelector('#areaAno .sug-plano') && !document.getElementById('modalPlano'),
      tracejadas: !!document.querySelector('#areaAno tr.sugerida') && getComputedStyle(document.querySelector('#areaAno tr.sugerida th')).borderTopStyle === 'dashed' };
    const b = document.querySelector('#areaAno [data-aceitar-sug]'), nome = b.closest('tr').querySelector('.nome-pl').textContent.trim();
    const linhas0 = document.querySelectorAll('#areaAno tr.sugerida:not(.vazia)').length;
    b.click();
    r.aceitou = conta() === n0 + 1 && !!propostaPlano && document.querySelectorAll('#areaAno tr.sugerida:not(.vazia)').length >= linhas0 - 1
      && [...document.querySelectorAll('#areaAno table.editavel tr:not(.sugerida) .nome-pl')].some(s => s.textContent.trim() === nome);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    r.desfez = conta() === n0 && [...document.querySelectorAll('#areaAno tr.sugerida .nome-pl')].some(s => s.textContent.trim() === nome);
    const z = zonasPlantaveis().find(q => q.tipo === 'canteiro');
    document.querySelector(`#areaAno [data-sugerir-plano="zona"][data-zona="${z.id}"]`)?.click();
    r.doCanteiro = propostaPlano?.zonas.length === 1 && propostaPlano.zonas[0].zona.id === z.id;
    document.querySelector('[data-plano="cancelar"]').click();
    r.fechou = !propostaPlano && !document.querySelector('#areaAno tr.sugerida') && !!document.querySelector('#areaAno [data-sugerir-plano="horta"]');
    vistaCal = 'mes'; aplicarVisibilidadeModo(); mudou();
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  teste('Sugestões (revisão 21/12): depois de um × (plano travado), ✓ e Ctrl+Z devolvem a sugestão; sem "Manter", o ✓ sozinho não vale; o canteiro sugerido some = fecha sem erro; um clique abre uma vez só', () => {
    estado = migrar(criarExemploHorta()); invalidarSol(); estado.semPlano = []; delete estado.sugestao; vistaCal = 'mes'; trocarModo('mapa'); mudou();
    const r = {};
    let aberturas = 0; const orig = abrirSugestaoPlano; abrirSugestaoPlano = (...a) => { aberturas++; return orig(...a); };
    zonaAtiva = null; atualizarPaineis(); document.querySelector('#painelCal [data-sugerir-plano="horta"]').click();
    abrirSugestaoPlano = orig; r.umaVez = aberturas === 1;
    document.querySelector('[data-ano-todo]').click();
    const zs = propostaPlano.zonas.find(q => q.novas.length >= 2);
    const tira = zs.novas[0], fica = zs.novas[1], nomeFica = fica.p.nome;
    document.querySelector(`#areaAno [data-tirar-sug="${chavePulo(zs.zona.id, tira.id, tira.inicio)}"]`).click();   // trava o plano
    const ch = [...document.querySelectorAll('#areaAno [data-aceitar-sug]')].find(b => b.closest('tr').querySelector('.nome-pl').textContent.includes(nomeFica) && propostaPlano.zonas[b.dataset.aceitarSug.split(':')[0]].zona.id === zs.zona.id);
    ch.click();
    const sugDe = () => propostaPlano.zonas.find(q => q.zona.id === zs.zona.id).novas.filter(y => y.id === fica.id && y.inicio === fica.inicio).length;
    r.semDuplicar = sugDe() === 0;
    desfazer();
    r.voltou = sugDe() === 1;
    // sem "Manter": ✓ desligado
    document.querySelector('#areaAno [data-op="manter"]').click();
    r.semManter = !!document.querySelector('#areaAno [data-aceitar-sug][disabled]');
    fecharPlano();
    // canteiro sugerido some
    const z = zonasPlantaveis().find(q => q.tipo === 'canteiro');
    abrirSugestaoPlano('zona', z.id);
    registrar(); estado.zonas = estado.zonas.filter(q => q.id !== z.id);
    try { mudou(); r.semErro = !propostaPlano; } catch (e) { r.semErro = false; }
    desfazer(); vistaCal = 'mes'; aplicarVisibilidadeModo(); mudou();
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  await teste('Plano do ano (revisão da v25): quantidade digitada + clique noutro botão ou caixa vale as duas coisas; planta já anotada no Diário ganha chave nova; variedade vai junto e não sobra', async () => {
    const pausa = () => new Promise(q => setTimeout(q, 30));
    estado = migrar(criarExemploHorta()); estado.diario = []; fecharPlano(); trocarModo('mapa'); vistaCal = 'ano'; aplicarVisibilidadeModo(); mudou();
    const z = zonasPlantaveis().find(q => q.tipo === 'canteiro' && q.plantas.length >= 3), [a, b, c] = z.plantas, r = {};
    const caixa = e => document.querySelector(`#areaAno [data-qtd-ano="${z.id}|${encodeURIComponent(e)}"]`);
    const digitar = (e, n, alvo) => {   // como o navegador faz: apertar → sai da caixa (change) → soltar (click)
      const q = caixa(e); q.focus(); q.value = n;
      alvo.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); q.dispatchEvent(new Event('change', { bubbles: true }));
      r.noLugar = (r.noLugar ?? true) && alvo.isConnected; if (alvo.matches('input')) alvo.focus(); alvo.click();
    };
    digitar(a, 17, caixa(b)); await pausa();
    r.caixa = z.qtd[a] === 17 && document.activeElement === caixa(b);
    const tirar = document.querySelector(`#areaAno [data-ano-tirar="${z.id}|${encodeURIComponent(c)}"]`);
    digitar(a, 18, tirar); await pausa();
    r.botao = z.qtd[a] === 18 && !z.plantas.includes(c);
    // chave nova quando o Diário já fala da antiga
    const id = todasPlantas().find(p => !z.plantas.includes(p.id) && !p.perene).id;
    estado.diario.push(novoRegistro({ tipo: 'plantio', zona: z.id, planta: id, entrada: id }));
    plantarNoPlano(z.id, id, 3); r.chave = z.plantas.at(-1) === `${id}#2`;
    // variedade: vai para o outro canteiro e não sobra
    const d = zonasPlantaveis().find(q => q.tipo === 'canteiro' && q !== z);
    z.variedade = { [a]: 'Cereja Preto', [b]: 'Outra' }; moverPlantio(z.id, a, d.id); tirarPlanta(z.id, b);
    r.variedade = d.variedade?.[d.plantas.at(-1)] === 'Cereja Preto' && !z.variedade[a] && !z.variedade[b];
    abrirNaHorta(z.id); r.mapa = vistaCal === 'mes';
    zonaAtiva = null; vistaCal = 'mes'; aplicarVisibilidadeModo(); mudou();
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  teste('Aceitar todas sem "Manter": só troca os canteiros que receberam sugestão (revisão da v25)', () => {
    estado = migrar(criarExemploHorta()); invalidarSol(); delete estado.sugestao; vistaCal = 'mes'; trocarModo('mapa'); mudou();
    const manter = opcoesPlano.manter; abrirSugestaoPlano('horta'); opcoesPlano.manter = false; regerarPlano();
    const cheio = propostaPlano.zonas.filter(q => q.zona.plantas.length), vazio = cheio[0], outro = cheio.find(q => q !== vazio && q.novas.some(x => x.qtd > 0));
    if (!vazio || !outro) { opcoesPlano.manter = manter; fecharPlano(); return 'exemplo sem dois canteiros para comparar'; }
    vazio.novas = []; const antes = vazio.zona.plantas.join(), n = outro.novas.filter(x => x.qtd > 0).length;
    aplicarPlano();
    const r = { fica: vazio.zona.plantas.join() === antes, troca: outro.zona.plantas.length === n };
    opcoesPlano.manter = manter; vistaCal = 'mes'; aplicarVisibilidadeModo(); mudou();
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  await teste('nenhum texto abaixo de 12 (telas e janelas)', async () => {
    estado = migrar(criarExemploHorta()); estado.diario = [];
    const pausa = () => new Promise(q => setTimeout(q, 60)), hoje = new Date().getMonth() + 1;
    const p = plantaPorId('alho-poro'), z = zonasPlantaveis().find(q => q.tipo === 'canteiro');
    z.plantas = [...z.plantas, 'alho-poro']; z.plantio['alho-poro'] = mesDePlantarAMuda(p, hoje); z.comeco['alho-poro'] = 'muda';
    estado.semearPlanejado = [{ id: 'm1', planta: 'cosmos', mes: hoje, ano: anoDoMes(hoje) }];
    estado.diario.push(novoRegistro({ tipo: 'semeadura', planta: 'couve', qtd: 6, unidade: 'células', estufa: true }));
    mesSol = hoje - 1; vistaCal = 'mes'; mudou();
    const miudas = [];
    const conferir = (onde, raiz = document.body) => raiz.querySelectorAll('*').forEach(el => {
      if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') return;
      if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return;
      const px = parseFloat(getComputedStyle(el).fontSize);
      if (px < 11.9) miudas.push(`${onde}: "${el.textContent.trim().slice(0, 30)}" ${px}px`);
    });
    for (const m of ['mapa', 'estufa', 'minhas', 'plantas', 'diario']) { trocarModo(m); await pausa(); conferir(m); }
    // janelas
    trocarModo('estufa'); await pausa();
    const janela = async (nome, abrir) => { abrir(); await pausa(); conferir(nome, $('dialogoCaixa')); fecharDialogo(false); await pausa(); };
    await janela('semear todos', () => document.querySelector('.es-chao .es-rot [data-es-semear-plano]')?.click());
    await janela('levar', () => document.querySelector('[data-es-levar]')?.click());
    await janela('planejar', () => planejarPlanta('alface', hoje));
    await janela('semear', () => semearNaEstufa('alface', 0));
    await janela('limpar planejados', () => limparPlanejados(hoje));
    // o Plano do ano, com as ✨ sugestões
    abrirSugestaoPlano('horta'); await pausa(); conferir('plano do ano com sugestões', $('areaAno'));
    fecharPlano(); vistaCal = 'mes';
    trocarModo('mapa'); aplicarVisibilidadeModo();
    return !miudas.length || miudas.slice(0, 8).join(' | ');
  });

  teste('nenhum erro no console durante os testes', () => !erros.length || erros.join(' | '));

  const falhas = resultados.filter(r => !r.ok);
  console.log(`painel: ${resultados.length - falhas.length}/${resultados.length} ok`);
  for (const f of falhas) console.warn('FALHOU:', f.nome, '—', f.detalhe);
  Storage.prototype.setItem = gravarOrig;
  window.resultadoTestes = { total: resultados.length, falhas: falhas.length, resultados };
})();
