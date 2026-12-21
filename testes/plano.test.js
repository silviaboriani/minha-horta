'use strict';
// =====================================================================
//  Testes do ✨ Sugerir plano (unitários + integrados), rodados no navegador.
//
//  Como rodar: abra o app numa aba SEPARADA (http://localhost:8080/) e, no console:
//    const s = document.createElement('script'); s.src = 'testes/plano.test.js'; document.body.append(s);
//  O resultado aparece no console e em window.resultadoTestes.
//  Os testes desligam o salvar() antes de tudo e usam a horta de exemplo:
//  nada é gravado no navegador. Mesmo assim, não rode na aba onde você usa sua horta.
// =====================================================================
(() => {
  // nunca gravar nada
  window.salvar = () => {}; window.mudou = () => {}; window.registrar = () => {};
  const erros = [];
  window.addEventListener('error', ev => erros.push(ev.message));

  const resultados = [];
  const teste = (nome, fn) => {
    try { const ok = fn(); resultados.push({ nome, ok: ok === true, detalhe: ok === true ? '' : String(ok) }); }
    catch (e) { resultados.push({ nome, ok: false, detalhe: 'erro: ' + e.message }); }
  };
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b) || `esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`;
  const planta = id => todasPlantas().find(p => p.id === id);

  // horta de exemplo, perfil conhecido, janela aberta com o ano todo
  function abrir(perfil = { pessoas: 2, objetivo: 'fresco' }, sobra = 'outras') {
    estado = migrar(criarExemploHorta()); invalidarSol();   // sem isso, sobra a análise (em cache) da horta anterior
    estado.perfil = perfil;
    estado.semPlano = [];
    document.querySelectorAll('.modal').forEach(m => m.classList.add('oculto'));
    abrirSugestaoPlano('horta');   // abre com as opções padrão; a sobra do teste entra depois
    opcoesPlano.sobra = sobra;
    opcoesPlano.verMeses = false;   // os testes começam na lista (o padrão é 📅 nos meses)
    document.querySelector('[data-ano-todo]').click();
  }
  const foto = () => propostaPlano.zonas.map(r => r.zona.nome + ':' + r.novas.map(x => `${x.id}@${x.inicio}x${x.qtd}`).join(',')).join(' / ');
  const clicar = sel => document.querySelector(sel).click();
  const mudar = (sel, valor) => { const el = document.querySelector(sel); el.value = valor; el.dispatchEvent(new Event('change', { bubbles: true })); };

  // ---------------------------------------------------------------- unitários
  teste('o que ainda vai ser plantado não aparece antes do mês de plantar (berinjela de setembro não colhe em dezembro deste ano); já plantado (Diário) segue o ciclo', () => {
    const p = planta('berinjela'), e = { p, inicio: 9 };
    const colhe = Array.from({ length: 12 }, (_, k) => mesMais(9, k)).find(m => statusNoMes(p, 9, m) === 'colher');
    const antes = statusNaFaixa(e, colhe, colhe);              // hoje = mês da colheita, plantio ainda por vir: nada
    const depois = statusNaFaixa(e, colhe, 9);                 // hoje = setembro: colhe no mês certo
    const plantar = statusNaFaixa(e, 9, colhe);                // mais adiante, no mês de plantar: plantar
    const naTerra = statusNaFaixa({ ...e, naTerra: true }, colhe, colhe);   // já plantada: colhe
    return (antes === null && depois === 'colher' && plantar === 'plantar' && naTerra === 'colher') || JSON.stringify({ colhe, antes, depois, plantar, naTerra });
  });

  teste('✨ Sugerir: no calendário, o que está no plano mas não foi plantado só aparece a partir do mês de plantar; plantado (Diário) mostra o ciclo atual', () => {
    abrir();
    const p = planta('berinjela'), ordem = propostaPlano.ordem, inicio = ordem[6] + 1;   // plantio no meio da faixa
    const ativos = mesesAtivos(p, inicio), comeco = ordem[0] + 1;
    const plan = { p, inicio, ativos, atual: true, naTerra: false }, terra = { ...plan, naTerra: true };
    const antesPlan = ordem.slice(0, 6).some(i => mostrarMes(plan, i)), depoisPlan = mostrarMes(plan, ordem[6]);
    const terraAntes = ativos.has(comeco) ? mostrarMes(terra, ordem[0]) : true;
    fecharPlano();
    return (!antesPlan && depoisPlan && terraAntes) || JSON.stringify({ antesPlan, depoisPlan, terraAntes });
  });

  teste('horta de exemplo: neste mês só aparece o que se planta agora ou já está na terra; um plantio no Diário faz aparecer', () => {
    window.salvar = () => {}; estado = migrar(criarExemploHorta()); cacheAnalise = null;
    const m = new Date().getMonth() + 1, sit = situacaoNoMes(m);
    const erradas = Object.values(sit).flatMap(s => s.ativas).filter(e => e.inicio !== m && !e.naTerra).map(e => e.p.nome);
    const z = estado.zonas.find(q => entradasDaZona(q).some(e => e.p && e.inicio !== m && statusNoMes(e.p, e.inicio, m)));
    if (!z) return erradas.length ? JSON.stringify(erradas) : true;
    const e = entradasDaZona(z).find(x => x.p && x.inicio !== m && statusNoMes(x.p, x.inicio, m));
    const antes = situacaoNoMes(m)[z.id].ativas.some(x => x.entrada === e.entrada);
    estado.diario.push(novoRegistro({ tipo: 'plantio', zona: z.id, planta: e.id, entrada: e.entrada })); cacheAnalise = null;   // no app, mudou() limpa
    const depois = situacaoNoMes(m)[z.id].ativas.some(x => x.entrada === e.entrada);
    estado = migrar(criarExemploHorta()); cacheAnalise = null;
    return (!erradas.length && !antes && depois) || JSON.stringify({ erradas, antes, depois });
  });

  teste('ordemMeses começa no mês pedido', () => igual(ordemMeses(11), [10, 11, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
  teste('ordemMeses(1) é jan–dez', () => igual(ordemMeses(1), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]));
  teste('precisaEspaco: abóbora e batata-doce sim; alface e tomate não', () =>
    igual(['abobora', 'batata-doce', 'alface', 'tomate'].map(id => precisaEspaco(planta(id))), [true, true, false, false]));
  teste('quantidadeAlvo: 2 pessoas comendo fresco = 10 alfaces; sem limite = Infinity', () => {
    estado = migrar(criarExemploHorta());
    estado.perfil = { pessoas: 2, objetivo: 'fresco' };
    const a = quantidadeAlvo(planta('alface'));
    estado.perfil = { pessoas: 2, objetivo: 'espaco' };
    return igual([a, quantidadeAlvo(planta('alface'))], [10, Infinity]);
  });
  teste('sorte: mesma semente e chave → mesmo número; outra semente → outro', () => {
    propostaPlano = { semente: 1 }; const a = sorte('1|alface|11'), a2 = sorte('1|alface|11');
    propostaPlano = { semente: 2 }; const b = sorte('1|alface|11');
    propostaPlano = null;
    return (a === a2 && a !== b && a >= 0 && a < 1) || `${a} ${a2} ${b}`;
  });
  teste('mostrarMes: linha do tempo sem repetir o ciclo', () => {
    propostaPlano = { ordem: ordemMeses(11) };
    const meses = (id, inicio, atual, naTerra = false) => {
      const p = planta(id), x = { p, inicio, ativos: mesesAtivos(p, inicio), atual, naTerra };
      return propostaPlano.ordem.filter(i => x.ativos.has(i + 1) && mostrarMes(x, i)).map(i => MESES_CURTOS[i]);
    };
    const r = {
      novaEmOut: meses('abobora', 10, false),                 // só aparece no fim (out do ano que vem)
      atualDeSet: meses('cenoura', 9, true, true).includes('set'),  // já na terra (Diário): não "volta" em set
      futuraEmMar: meses('alface', 3, true)[0],
      perene: meses('alecrim', 5, true, true).length,         // perene já na terra: o ano todo
      perenePlanejada: meses('alecrim', 5, true)[0],           // perene só planejada: a partir do mês de plantar
    };
    propostaPlano = null;
    return igual(r, { novaEmOut: ['out'], atualDeSet: false, futuraEmMar: 'mar', perene: 12, perenePlanejada: 'mai' });
  });
  teste('outros calendários continuam jan–dez', () =>
    (celulasAno({ p: planta('alface'), inicio: 3 }).match(/title="([^:]+):/) || [])[1] === 'Janeiro' || 'não começa em Janeiro');

  // ---------------------------------------------------------------- integrados
  teste('cabeçalho e botões começam no mês atual, com o ano', () => {
    abrir(); clicar('[data-plano="meses"]');   // a tabela fica em 📅 ver nos meses
    const inicio = propostaPlano.inicio, ano = anoDoPlano(propostaPlano);
    const ths = [...document.querySelector('#modalPlano table.gantt tr').cells].slice(1);
    const botoes = [...document.querySelectorAll('.meses-plano .mes-plano')].map(b => Number(b.dataset.mesPlano));
    const jan = ths.find(th => th.textContent.endsWith('jan'));
    return (ths[0].textContent === ano + MESES_CURTOS[inicio - 1] && botoes[0] === inicio
      && (inicio === 1 || (jan.classList.contains('virada') && jan.textContent === (ano + 1) + 'jan'))) || ths.map(t => t.textContent).join(' ');
  });

  teste('plantas espaçosas vão para os canteiros grandes', () => {
    abrir();
    const cont = contarCelulas(), lado = estado.tamanhoCelulaCm / 100;
    let grande = 0, pequeno = 0;
    for (let k = 0; k < 10; k++) {
      clicar('[data-plano="outra"]');
      for (const r of propostaPlano.zonas) for (const x of r.novas) if (precisaEspaco(x.p)) {
        if ((cont[r.zona.id] || 0) * lado * lado >= 8) grande++; else pequeno++;
      }
    }
    return (grande > 0 && pequeno * 4 <= grande) || `grandes ${grande}, pequenos ${pequeno}`;   // a maioria nos grandes
  });

  teste('canteiros só pequenos não são tomados por plantas espaçosas', () => {
    abrir();
    const pequenos = estado.zonas.filter(z => z.tipo === 'canteiro' && /^Canteiro \d/.test(z.nome));
    let esp = 0, total = 0;
    for (let k = 0; k < 10; k++) {
      propostaPlano.semente = k + 1;
      for (const r of gerarPlano(pequenos, propostaPlano.inicio)) for (const x of r.novas) { total++; if (precisaEspaco(x.p)) esp++; }
    }
    return (total > 0 && esp / total < 0.25) || `${esp} de ${total}`;   // sem canteiro grande, algumas de verão ainda entram
  });

  teste('espaçosa de rama em canteiro pequeno ganha a dica de treliça (e só ela)', () => {
    abrir();
    const pequenos = estado.zonas.filter(z => z.tipo === 'canteiro' && /^Canteiro \d/.test(z.nome));
    // horta vazia: o espaço do ano todo conta, e abóbora/melancia já plantadas em outro canteiro não se repetem
    for (const z of zonasPlantaveis()) { z.plantas = []; z.qtd = {}; z.plantio = {}; }
    invalidarSol();
    opcoesPlano.mesesSel = new Set([9, 10, 11]);   // a época das abóboras (o ano todo enche os pequenos antes)
    const gruposAntes = opcoesPlano.grupos;   // só o grupo das ramas: as de bandeja têm preferência e tomariam o lugar
    opcoesPlano.grupos = new Set(todasPlantas().filter(p => precisaEspaco(p) && podeTrelica(p)).map(grupoDaPlanta));
    try {
    let comDica = 0;
    for (let k = 0; k < 10; k++) {
      propostaPlano.semente = k + 1;
      for (const r of gerarPlano(pequenos, propostaPlano.inicio)) for (const x of r.novas) {
        const deveria = precisaEspaco(x.p) && podeTrelica(x.p);
        if (!!x.trelica !== deveria) return `${x.id} em ${r.zona.nome}: trelica=${x.trelica}`;
        if (x.trelica) { comDica++; if (!x.motivos.some(m => m.includes('treliça'))) return `${x.id} sem o motivo`; }
      }
    }
    // no maior canteiro não aparece
    const maior = estado.zonas.filter(z => z.tipo === 'canteiro').sort((a, b) => (contarCelulas()[b.id] || 0) - (contarCelulas()[a.id] || 0))[0];
    for (const r of gerarPlano([maior], propostaPlano.inicio)) for (const x of r.novas) if (x.trelica) return `${x.id} com treliça no maior canteiro`;
    return comDica > 0 || 'nenhuma dica de treliça em 10 sugestões';
    } finally { opcoesPlano.grupos = gruposAntes; }
  });

  teste('🪜 aparece na linha da planta com a dica; não nas outras', () => {
    abrir();
    const x = propostaPlano.zonas.flatMap(r => r.novas)[0];
    if (!x) return 'plano vazio';
    x.trelica = true; renderModalPlano();
    const naJanela = document.querySelector('#modalPlano .trelica-pl');
    x.trelica = false; renderModalPlano();
    if (!naJanela) return 'faltou na janela';
    const sem = linhaPreview(x, true, '0|0'), com = linhaPreview({ ...x, trelica: true }, true, '0|0');
    return (!sem.includes('🪜') && com.includes('🪜') && !linhaPreview({ ...x, trelica: true }, false, '0|0').includes('🪜')) || 'marca errada';
  });

  teste('alternarAnoTodo: marca tudo e volta aos meses de antes', () => {
    const a = alternarAnoTodo(new Set([11, 3]), null, 11);
    const b = alternarAnoTodo(a.sel, a.antes, 11);
    const c = alternarAnoTodo(new Set([1,2,3,4,5,6,7,8,9,10,11,12]), null, 11);   // sem "antes": só o mês atual
    return (a.sel.size === 12 && igual([...b.sel].sort((p, q) => p - q), [3, 11]) === true && igual([...c.sel], [11]) === true) || 'errado';
  });

  teste('"Ano todo" clicado duas vezes volta aos meses escolhidos; mexer num mês recomeça', () => {
    abrir();   // abre com o ano todo marcado a partir de só o mês atual
    clicar('[data-ano-todo]');
    const atual = propostaPlano.inicio, outro = atual % 12 + 1;
    if (igual([...opcoesPlano.mesesSel], [atual]) !== true) return 'não voltou ao mês atual';
    clicar(`[data-mes-plano="${outro}"]`);
    clicar('[data-ano-todo]');
    if (opcoesPlano.mesesSel.size !== 12) return 'não marcou os 12';
    clicar('[data-ano-todo]');
    const volta = [...opcoesPlano.mesesSel].sort((p, q) => p - q).join();
    if (volta !== [atual, outro].sort((p, q) => p - q).join()) return 'voltou para ' + volta;
    clicar('[data-ano-todo]'); clicar(`[data-mes-plano="${outro}"]`);   // tirou um mês com tudo marcado
    clicar('[data-ano-todo]');   // agora marca de novo (11 → 12)
    if (opcoesPlano.mesesSel.size !== 12) return 'não marcou os 12 depois de mexer';
    clicar('[data-ano-todo]');   // e volta aos 11 escolhidos à mão
    if (opcoesPlano.mesesSel.size !== 11 || opcoesPlano.mesesSel.has(outro)) return 'não voltou aos 11';
    clicar(`[data-mes-plano="${outro}"]`);   // 12 marcados à mão → "Ano todo" volta a só o mês atual
    clicar('[data-ano-todo]');
    return igual([...opcoesPlano.mesesSel], [atual]);
  });

  teste('mudar uma regra e voltar devolve a mesma sugestão', () => {
    abrir();
    const a = foto();
    clicar('[data-op="manter"]'); const b = foto(); clicar('[data-op="manter"]');
    const c = foto();
    mudar('[data-plano-sobra]', 'livre'); mudar('[data-plano-sobra]', 'outras');
    const d = foto();
    clicar('[data-mes-plano="3"]'); clicar('[data-mes-plano="3"]');
    clicar('[data-tipo-plano="flores"]'); clicar('[data-tipo-plano="flores"]');
    return (a !== b && a === c && a === d && a === foto()) || 'a sugestão mudou';
  });

  teste('quantidade digitada e canteiro desmarcado sobrevivem à mudança de regra; "Outra sugestão" sorteia de novo', () => {
    abrir();
    mudar('[data-qtd-plano="0:0"]', 7);
    clicar('[data-aplicar-zona="1"]');
    clicar('[data-op="manter"]'); clicar('[data-op="manter"]');
    const mantidos = propostaPlano.zonas[0].novas[0].qtd === 7 && propostaPlano.zonas[1].aplicar === false;
    const antes = foto();
    clicar('[data-plano="outra"]');
    return (mantidos && foto() !== antes) || `mantidos=${mantidos}`;
  });

  teste('× tira só aquela sugestão e o lugar fica vazio (também a adubação verde, com "Outras plantas" também); o resto fica igual; Outra sugestão recomeça', () => {
    const umaVez = sobra => {
      abrir({ pessoas: 2, objetivo: 'fresco' }, sobra);
      const r = propostaPlano.zonas.find(q => q.novas.length >= 2), x = r.novas[0], m = x.inicio;
      const doMes = () => propostaPlano.zonas.find(q => q.zona.id === r.zona.id).novas.filter(y => y.inicio === m).map(y => y.id);
      const antes = doMes(), outros = foto().split(' / ').filter(s => !s.startsWith(r.zona.nome + ':')).join(' / ');
      clicar(`#modalPlano [data-tirar-sug="${chavePulo(r.zona.id, x.id, m)}"]`);
      const depois = doMes();
      const ok = !depois.includes(x.id) && depois.length === antes.length - 1 && foto().split(' / ').filter(s => !s.startsWith(r.zona.nome + ':')).join(' / ') === outros
        && !(estado.semPlano || []).length;
      clicar('[data-plano="outra"]');
      const recomeca = !(estado.sugestao.fixas?.vazias || []).length;
      fecharPlano();
      return (ok && recomeca) || JSON.stringify({ sobra, antes, depois, recomeca });
    };
    const a = umaVez('outras'), b = umaVez('adubo');
    return (a === true && b === true) || `${a} | ${b}`;
  });

  teste('× em todas as sugestões de um canteiro: ele continua na lista, com "vazio" e um ↻ só para ele', () => {
    abrir();
    const r = propostaPlano.zonas.find(q => q.novas.length), nome = r.zona.nome;
    for (let i = 0; i < 200 && propostaPlano.zonas.find(q => q.zona.id === r.zona.id).novas.length; i++)
      document.querySelector(`#modalPlano [data-tirar-sug^="${r.zona.id}|"]`).click();
    const bloco = [...document.querySelectorAll('#modalPlano .bloco-plano.esvaziado')].find(b => b.textContent.includes(nome));
    const ok = !!bloco && /vazio/.test(bloco.textContent) && !/Você tirou/.test(bloco.textContent);
    // nos meses: o mesmo botão no canteiro vazio
    clicar('[data-plano="meses"]');
    const nosMeses = [...document.querySelectorAll('#modalPlano .bloco-plano')].some(b => b.textContent.includes(nome) && b.querySelector(`[data-refazer-zona="${r.zona.id}"]`));
    clicar('[data-plano="meses"]');
    if (!nosMeses) { fecharPlano(); return 'sem ↻ do canteiro vazio nos meses'; }
    // ↻ só deste canteiro: volta a sugerir ali (sem as que saíram); os outros canteiros não mudam
    const outros = () => foto().split(' / ').filter(s => !s.startsWith(nome + ':')).join(' / '), o = outros();
    const tiradas = new Set(estado.sugestao.pulados);
    document.querySelector(`#modalPlano .bloco-plano.esvaziado [data-refazer-zona="${r.zona.id}"]`)?.click();   // a tela foi redesenhada
    const novas = propostaPlano.zonas.find(q => q.zona.id === r.zona.id).novas;
    const refez = (novas.length > 0 || !!document.querySelector('#modalPlano .aviso-plano')) && novas.every(x => !tiradas.has(chavePulo(r.zona.id, x.id, x.inicio))) && outros() === o;
    fecharPlano();
    return (ok && refez) || JSON.stringify({ ok, refez, n: novas.length });
  });

  // Digitar uma quantidade e clicar direto no × de outra planta, na ordem de eventos de cada aparelho
  const ORDENS = {
    'mouse': ['input', 'down', 'change', 'up', 'click'],
    'toque (iPad/celular)': ['input', 'down', 'up', 'change', 'click'],
    'iPad sem tirar o foco da caixa': ['input', 'down', 'up', 'click'],
  };
  for (const [aparelho, ordem] of Object.entries(ORDENS)) teste(`digitar quantidade e clicar no × não perde o clique (${aparelho})`, () => {
    abrir();
    const caixa = document.querySelector('#modalPlano .linha-sug input.qtd-plano');
    const [zi, j] = caixa.dataset.qtdPlano.split(':').map(Number);
    const outra = propostaPlano.zonas.flatMap(r => r.novas).find(n => n.id !== propostaPlano.zonas[zi].novas[j].id);
    const botao = document.querySelector(`#modalPlano [data-tirar-sug="${chavePulo(outra.zonaOrig, outra.id, outra.inicio)}"]`);
    caixa.focus(); caixa.value = '3';
    const passo = {
      input: () => caixa.dispatchEvent(new Event('input', { bubbles: true })),
      down: () => botao.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })),
      up: () => botao.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })),
      change: () => { caixa.dispatchEvent(new Event('change', { bubbles: true })); caixa.blur(); },
      click: () => botao.click(),
    };
    for (const p of ordem) passo[p]();
    const tirou = estado.sugestao.pulados.includes(chavePulo(outra.zonaOrig, outra.id, outra.inicio));
    const ok = tirou && Object.values(propostaPlano.editadas).includes(3);
    return ok || `tirou=${tirou} editadas=${JSON.stringify(propostaPlano.editadas)}`;
  });

  teste('tipos do Sugerir = tipos do Catálogo: tomate é Frutos, feijão-vagem é Grãos e vagens; desmarcar tira', () => {
    abrir();
    const tipos = GRUPOS_SUGESTAO.map(g => g.id).join() === Object.keys(CATEGORIAS).join()
      && grupoDaPlanta(planta('tomate-cereja') || planta('tomate')) === 'frutos' && grupoDaPlanta(planta('feijao-vagem') || todasPlantas().find(p => /feij.o-vagem/i.test(p.nome))) === 'outras';
    clicar('[data-tipo-plano="frutos"]'); clicar('[data-tipo-plano="outras"]');
    const sobra = propostaPlano.zonas.flatMap(r => r.novas).filter(x => ['frutos', 'outras'].includes(grupoDaPlanta(x.p))).map(x => x.id);
    fecharPlano();
    return (tipos && !sobra.length) || JSON.stringify({ tipos, sobra });
  });

  teste('as opções do Sugerir voltam ao padrão ao abrir de novo (outro canteiro)', () => {
    abrir();
    clicar('[data-tipo-plano="flores"]'); clicar('[data-op="manter"]');
    opcoesPlano.sobra = 'livre'; fecharPlano();
    zonaAtiva = estado.zonas.find(z => TIPOS_PLANO.includes(z.tipo)).id;
    abrirSugestaoPlano('canteiro');
    const ok = opcoesPlano.grupos.has('flores') && opcoesPlano.manter && opcoesPlano.sobra === 'outras' && opcoesPlano.mesesSel.size === 1;
    fecharPlano();
    return ok || JSON.stringify({ g: [...opcoesPlano.grupos], m: opcoesPlano.manter, s: opcoesPlano.sobra });
  });

  teste('⊘ tira a planta do plano de vez (nas duas vistas): some das sugestões, vai para "Fora do plano"; ↺ volta', () => {
    abrir();
    const b = document.querySelector('#modalPlano .linha-sug [data-sem-plano]'), id = b?.dataset.semPlano;
    if (!b) return 'sem ⊘ na lista';
    b.click();
    const r = { fora: estado.semPlano.includes(id), sumiu: !propostaPlano.zonas.some(z => z.novas.some(x => x.id === id)),
      chip: !!document.querySelector(`#modalPlano [data-voltar-planta="${id}"]`) };
    clicar('[data-plano="meses"]');
    r.nosMeses = !!document.querySelector('#modalPlano .gantt [data-sem-plano]') && !!document.querySelector('#modalPlano .gantt [data-trocar-planta]');   // ↻, × e ⊘ também nos meses
    clicar(`#modalPlano [data-voltar-planta="${id}"]`);
    r.voltou = !estado.semPlano.includes(id);
    estado.semPlano = []; fecharPlano();
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  teste('↻ na 1ª linha troca só ela: a nova fica na mesma linha e as de baixo não mudam (teste de uso 17/12)', () => {
    let r = null;
    for (const pessoas of [2, 4, 6]) {
      abrir({ pessoas, objetivo: 'fresco' });
      const z = propostaPlano.zonas.find(q => q.novas.length >= 3 && q.novas[0].inicio === q.novas[1].inicio && q.novas[1].inicio === q.novas[2].inicio);
      if (!z) { fecharPlano(); continue; }
      const zid = z.zona.id, ids = () => propostaPlano.zonas.find(q => q.zona.id === zid).novas.map(x => x.id + '|' + x.inicio);
      const antes = ids(), x = z.novas[0];
      clicar(`#modalPlano [data-trocar-planta="${chavePulo(zid, x.id, x.inicio)}"]`);
      const depois = ids();
      r = { antes, depois, resto: JSON.stringify(depois.length === antes.length ? depois.slice(1) : depois) === JSON.stringify(antes.slice(1)),
        primeira: depois.length === antes.length ? depois[0] !== antes[0] : true };
      fecharPlano(); break;
    }
    if (!r) return 'nenhum canteiro com 3 sugestões no mesmo mês';
    return (r.resto && r.primeira) || JSON.stringify(r);
  });

  teste('↻ no canto do canteiro (nas duas vistas): sugere de novo só ali, sem as que estavam; os outros não mudam', () => {
    abrir();
    const r = propostaPlano.zonas.find(q => q.novas.length), zid = r.zona.id, nome = r.zona.nome;
    const naLista = !!document.querySelector(`#modalPlano .bloco-topo [data-refazer-zona="${zid}"]`);
    clicar('[data-plano="meses"]');
    const nosMeses = !!document.querySelector(`#modalPlano .bloco-topo [data-refazer-zona="${zid}"]`);
    const outros = () => foto().split(' / ').filter(s => !s.startsWith(nome + ':')).join(' / '), o = outros();
    const antes = new Set(r.novas.map(x => chavePulo(zid, x.id, x.inicio)));
    clicar(`#modalPlano .bloco-topo [data-refazer-zona="${zid}"]`);
    const novas = propostaPlano.zonas.find(q => q.zona.id === zid).novas;
    const res = { naLista, nosMeses, mesmosOutros: outros() === o,
      semAsDeAntes: novas.every(x => !antes.has(chavePulo(zid, x.id, x.inicio))) };
    fecharPlano();
    return Object.values(res).every(Boolean) || JSON.stringify(res);
  });

  teste('nos meses, a sugestão fica junto do que já está no canteiro no mesmo mês (mesma ordem da lista)', () => {
    abrir();
    const nomes = sel => [...document.querySelectorAll('#modalPlano .bloco-plano:not(.bloco-estufa):not(.bloco-estufa-lista)')]
      .map(b => [...b.querySelectorAll(sel)].map(e => e.textContent.trim()).join(',')).filter(Boolean);
    const lista = nomes('.linha-sug .nome-pl');
    clicar('[data-plano="meses"]');
    const meses = nomes('.gantt tr:is(.nova, .atual) .nome-pl');
    const misturado = propostaPlano.zonas.some(r => r.atuais.length && r.novas.length);
    fecharPlano();
    return (misturado && igual(meses, lista) === true) || JSON.stringify({ misturado, lista, meses });
  });

  teste('a janela abre em 📅 nos meses (o padrão)', () => {
    abrir(); fecharPlano();
    abrirSugestaoPlano('horta');
    const ok = opcoesPlano.verMeses && !!document.querySelector('#modalPlano .blocos-plano.em-meses');
    fecharPlano();
    return ok || 'abriu na lista';
  });

  teste('lista: a Estufa vem depois dos canteiros — cada bandeja sob o mês de semear, com as células e para onde vai', () => {
    abrir();
    const blocos = [...document.querySelectorAll('#modalPlano .blocos-plano > .bloco-plano')];
    const es = document.querySelector('#modalPlano .bloco-estufa-lista');
    const bandejas = bandejasDe(itensDaEstufa(propostaPlano), propostaPlano.ordem);
    const linhas = es ? [...es.querySelectorAll('.es-sug')] : [];
    const r = { depois: blocos.at(-1) === es, n: linhas.length === bandejas.length,
      sobMes: !!es && es.children[1]?.matches('.mes-sug'),
      vai: linhas.every(l => /🌰 \d+/.test(l.textContent) && /➜ .+ · [a-zç]{3}/.test(l.textContent)) };
    fecharPlano();
    return (bandejas.length > 0 && Object.values(r).every(Boolean)) || JSON.stringify({ ...r, bandejas: bandejas.length });
  });

  teste('sair da caixa de quantidade pelo teclado atualiza a janela na hora', () => {
    abrir();
    const caixa = document.querySelector('#modalPlano [data-qtd-plano="0:0"]');
    caixa.value = '4';
    caixa.dispatchEvent(new Event('change', { bubbles: true }));
    const nova = document.querySelector('#modalPlano [data-qtd-plano="0:0"]');
    return (nova !== caixa && nova.value === '4') || 'não redesenhou';
  });

  teste('× aparece na janela (vista dos canteiros)', () => {
    abrir();
    return document.querySelectorAll('#modalPlano [data-tirar-sug]').length > 0 || 'sem ×';
  });

  teste('lista: ↻, ×, quantidade, como começa e mês sempre visíveis (nomes longos encurtam)', () => {
    abrir({ pessoas: 4, objetivo: 'espaco' });
    const dentro = (el, l) => { if (!el) return false; const b = el.getBoundingClientRect(), t = l.getBoundingClientRect(); return b.width > 0 && b.left >= t.left - 1 && b.right <= t.right + 1; };
    const linhas = [...document.querySelectorAll('#modalPlano .linha-sug:not(.ja-tem):not(.es-sug)')];   // as que já estão no canteiro e as da estufa não têm botões
    const ruins = linhas.filter(l => !['.trocar-pl', '.tirar-pl', 'input.qtd-plano', '.tag-como'].every(s => dentro(l.querySelector(s), l)));
    return (linhas.length > 0 && !ruins.length) || `${ruins.length} de ${linhas.length} linhas cortadas`;
  });

  teste('lista: em cada canteiro, as plantas ficam sob o mês de plantar ("Março de 2027"); o mês de hoje diz "agora"', () => {
    abrir();
    let ok = true, n = 0;
    for (const bloco of document.querySelectorAll('#modalPlano .bloco-plano')) {
      let mes = null;
      for (const el of bloco.children) {
        if (el.matches('.mes-sug')) mes = el.textContent;
        if (el.matches('.linha-sug')) { n++; if (!mes) ok = false; }
      }
    }
    const titulos = [...document.querySelectorAll('#modalPlano .bloco-plano:not(.bloco-estufa-lista) .mes-sug')].map(e => e.textContent);
    const hoje = MESES[new Date().getMonth()].toLowerCase();
    const agora = titulos.filter(s => s.includes('agora'));
    const certos = agora.every(s => s.toLowerCase().includes(hoje));
    const mesesDe = r => new Set([...r.atuais.map(x => x.naTerra ? propostaPlano.inicio : x.inicio), ...r.novas.map(x => x.inicio)]);   // o que já está no canteiro também fica sob o mês
    const cada = propostaPlano.zonas.filter(r => r.novas.length).reduce((s, r) => s + mesesDe(r).size, 0) === titulos.length;   // um título por mês em cada canteiro
    fecharPlano();
    return (ok && n > 0 && certos && cada && titulos.every(s => /^[A-ZÇ][a-zç]+ de \d{4}( · agora)?$/.test(s))) || JSON.stringify({ ok, n, certos, cada, titulos: titulos.slice(0, 4) });
  });

  teste('ver nos meses: as linhas de cada canteiro vêm na ordem em que aparecem na grade (o que só está planejado entra no mês de plantar, não no topo) (teste de uso 21/12)', () => {
    abrir();
    opcoesPlano.mesesSel = new Set([...Array(12)].map((_, i) => i + 1)); regerarPlano(); opcoesPlano.verMeses = true; renderModalPlano();
    const fora = [];
    for (const tab of document.querySelectorAll('#modalPlano .bloco-plano:not(.bloco-estufa) table.gantt')) {
      const primeiras = [...tab.querySelectorAll('tr.atual, tr.nova')].map(tr => [...tr.querySelectorAll('td')].findIndex(td => /\b(plantar|crescendo|colher|florindo)\b/.test(td.className)));
      primeiras.forEach((c, k) => { if (k && c >= 0 && primeiras[k - 1] >= 0 && c < primeiras[k - 1]) fora.push(tab.closest('.bloco-plano').querySelector('.bloco-topo')?.textContent.trim().slice(0, 20) + ' linha ' + k); });
    }
    opcoesPlano.verMeses = false; fecharPlano();
    return fora.length === 0 || JSON.stringify(fora.slice(0, 5));
  });

  teste('ver nos meses: a muda que vem da estufa mostra a casinha da estufa nos meses de bandeja (do semear até antes de ir ao canteiro); as outras não; nada ao lado do nome', () => {
    abrir(); opcoesPlano.verMeses = true; renderModalPlano();
    const r = { estufa: 0, certas: 0, outrasCom: 0, semVasinho: !document.querySelector('#modalPlano .da-estufa') };
    const daEstufa = new Set(todasNovas(propostaPlano).filter(({ x }) => x.como === 'estufa').map(({ chave }) => chave));
    for (const tr of document.querySelectorAll('#modalPlano .bloco-plano:not(.bloco-estufa) tr.nova')) {
      const tds = [...tr.querySelectorAll('td')], band = tds.map((td, k) => td.classList.contains('na-bandeja') ? k : -1).filter(k => k >= 0);
      const plantar = tds.findIndex(td => td.classList.contains('plantar'));
      if (daEstufa.has(tr.querySelector('[data-qtd-plano]')?.dataset.qtdPlano)) {
        r.estufa++;
        const seguidas = band.every((k, j) => k === plantar - band.length + j);
        if (band.length && seguidas && tds[band[0]].querySelector('svg.ico')) r.certas++;
      } else if (band.length) r.outrasCom++;
    }
    opcoesPlano.verMeses = false; fecharPlano();
    return (r.estufa > 0 && r.certas === r.estufa && r.outrasCom === 0 && r.semVasinho) || JSON.stringify(r);
  });

  teste('ver nos meses: símbolos de traço (sem emoji) nas células; no mês de plantar, semente se vai semeada direto e muda se vem da estufa (teste de uso 21/12)', () => {
    abrir(); opcoesPlano.verMeses = true; renderModalPlano();
    const celulas = [...document.querySelectorAll('#modalPlano .bloco-plano:not(.bloco-estufa) table.gantt td')];
    const r = { semEmoji: !celulas.some(td => /[\u{1F300}-\u{1FAFF}]/u.test(td.textContent)), comSimbolo: celulas.filter(td => /plantar|colher|florindo/.test(td.className)).every(td => td.querySelector('svg.ico')) };
    const chaves = { direto: [], estufa: [] };
    for (const { x, chave } of todasNovas(propostaPlano)) if (x.como === 'estufa' || (x.como === 'direto' && semeiaNoCanteiro(x.p, 'semente'))) chaves[x.como].push(chave);   // rama, rebento, dente: plantados (broto)
    const celPlantar = ch => document.querySelector(`#modalPlano [data-qtd-plano="${ch}"]`)?.closest('tr').querySelector('td.plantar');
    r.direto = chaves.direto.length > 0 && chaves.direto.every(ch => celPlantar(ch)?.classList.contains('semente'));
    r.estufa = chaves.estufa.length > 0 && chaves.estufa.every(ch => celPlantar(ch) && !celPlantar(ch).classList.contains('semente'));
    opcoesPlano.verMeses = false; fecharPlano();
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  teste('opcoesDeComeco (puro): semear, estufa (só se dá tempo; senão "Já passou") e comprar; sem escolha para quem não aceita muda ou vai por pedaço', () => {
    const alface = planta('alface'), cenoura = planta('cenoura'), batata = todasPlantas().find(p => p.forma === 'rama');
    const mb = mesesNaBandeja(alface), hoje = 1, longe = mesMais(hoje, mb), perto = mesMais(hoje, mb - 1);
    const o = opcoesDeComeco(alface, longe, hoje), op = opcoesDeComeco(alface, perto, hoje);
    const r = {
      tres: o.map(x => x.como).join() === 'direto,estufa,comprada',
      daTempo: o[1].pode && o[1].semear === mesMais(longe, -mb) && /^semear em /.test(o[1].nota),
      passou: !op[1].pode && /^Já passou/.test(op[1].nota),
      semEscolha: opcoesDeComeco(cenoura, 5, 1).length === 0 && (!batata || opcoesDeComeco(batata, 5, 1).length === 0),
    };
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  teste('ver nos meses: clicar no mês de plantar abre o menuzinho; escolher "Fazer muda na estufa" põe a casinha antes e fica guardado (teste de uso 21/12)', () => {
    abrir(); opcoesPlano.verMeses = true; renderModalPlano();
    const hoje = new Date().getMonth() + 1;
    const alvo = todasNovas(propostaPlano).find(({ x }) => x.como === 'direto' && opcoesDeComeco(x.p, x.inicio, hoje)[1]?.pode);
    if (!alvo) { fecharPlano(); return 'nenhuma sugestão semeada direto que possa ir para a estufa'; }
    const td = () => document.querySelector(`#modalPlano [data-qtd-plano="${alvo.chave}"]`)?.closest('tr').querySelector('td.plantar');
    td().click();
    const menu = document.querySelector('.menu-como');
    const r = { menu: !!menu, tres: menu?.querySelectorAll('.op-como').length === 3, marcada: !!menu?.querySelector('.op-direto.on') };
    menu?.querySelector('.op-estufa')?.click();
    const x = todasNovas(propostaPlano).find(q => q.chave === alvo.chave)?.x;
    const linha = td()?.closest('tr');
    r.fechou = !document.querySelector('.menu-como');
    r.estufa = x?.como === 'estufa' && !!linha?.querySelector('td.na-bandeja') && !td().classList.contains('semente');
    r.guardada = Object.values(estado.sugestao.como || {}).includes('estufa');
    r.aviso = /adicionada à Estufa/.test(propostaPlano.aviso || '');
    // fora do menu fecha sem mudar
    td().click(); document.body.click();
    r.foraFecha = !document.querySelector('.menu-como');
    // marquinha no canto de quem tem escolha; quem não tem, explica ao clicar
    r.marquinha = getComputedStyle(td(), '::after').content === '""';
    const semEscolha = document.querySelector('#modalPlano td[data-como-info]');
    if (semEscolha) { semEscolha.click(); r.explica = /Vai direto para o canteiro|Adubação verde/.test(document.querySelector('.menu-como.so-info')?.textContent || ''); document.body.click(); }
    // pôr no plano: a planta entra na lista da Estufa (mesmo a que costuma ir direto)
    const zona = alvo.r.zona, id = alvo.x.p.id;
    aplicarPlano();
    invalidarSol();   // aqui o mudou() dos testes não refaz a análise
    r.naEstufa = planoDaEstufa([zonaPorId(zona.id)], analiseHorta().entradasPorZona).some(l => l.p.id === id);   // o canteiro de agora (o plano grava numa cópia nova)
    opcoesPlano.verMeses = false; if (propostaPlano) fecharPlano();
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  teste('ver nos meses: a planta que já está no canteiro ("atual") também abre o menuzinho e muda de verdade (teste de uso 21/12)', () => {
    abrir(); opcoesPlano.verMeses = true; renderModalPlano();
    const td = document.querySelector('#modalPlano tr.atual td[data-como-cal]');
    if (!td) { opcoesPlano.verMeses = false; fecharPlano(); return 'nenhuma planta atual com escolha'; }
    const [zid, ent] = td.dataset.comoCal.split('|'), entrada = decodeURIComponent(ent), z = zonaPorId(Number(zid));
    td.click();
    const menu = document.querySelector('.menu-como');
    const r = { menu: !!menu };
    menu?.querySelector('.op-comprada:not([disabled])')?.click();
    r.mudou = !!z.compra?.[entrada] && z.comeco?.[entrada] === 'muda';
    r.fechou = !document.querySelector('.menu-como');
    r.janela = !document.getElementById('modalPlano').classList.contains('oculto');
    opcoesPlano.verMeses = false; fecharPlano();
    return Object.values(r).every(Boolean) || JSON.stringify(r);
  });

  teste('nada novo em nenhum canteiro: uma mensagem só, com o que fazer (sem repetir "Sem novidade") (teste de uso 16/12)', () => {
    abrir();
    let achou = false;
    for (const g of GRUPOS_SUGESTAO.map(x => x.id)) {
      opcoesPlano.grupos = new Set([g]);
      for (let m = 1; m <= 12 && !achou; m++) { opcoesPlano.mesesSel = new Set([m]); regerarPlano(); renderModalPlano(); achou = !!document.querySelector('#modalPlano .aviso-vazio'); }
      if (achou) break;
    }
    const msgs = document.querySelectorAll('#modalPlano .aviso-vazio').length;
    const repetidas = document.querySelectorAll('#modalPlano .sem-novidade, #modalPlano .aviso-meses, #modalPlano .bloco-plano').length;
    const texto = document.querySelector('#modalPlano .aviso-vazio')?.textContent || '';
    opcoesPlano.grupos = new Set(GRUPOS_SUGESTAO.map(x => x.id)); fecharPlano();
    if (!achou) return true;   // nenhum mês vazio nesta horta: nada a conferir
    return (msgs === 1 && repetidas === 0 && /Tente/.test(texto)) || JSON.stringify({ msgs, repetidas, texto });
  });

  teste('📅 ver nos meses: as tabelas de 12 meses (canteiros e estufa) com ×, quantidade e mês', () => {
    abrir({ pessoas: 4, objetivo: 'espaco' });
    clicar('[data-plano="meses"]');
    const dentro = (el, th) => { const b = el.getBoundingClientRect(), t = th.getBoundingClientRect(); return b.width > 0 && b.left >= t.left - 1 && b.right <= t.right + 1; };
    const ths = [...document.querySelectorAll('#modalPlano .bloco-plano:not(.bloco-estufa) tr.nova th')];   // a Estufa só mostra os meses
    const ruins = ths.filter(th => !['.tirar-pl', 'input.qtd-plano', '.quando'].every(s => dentro(th.querySelector(s), th)));
    const estufa = !!document.querySelector('#modalPlano .bloco-estufa'), semLista = !document.querySelector('#modalPlano .linha-sug');
    clicar('[data-plano="meses"]');
    const voltou = !!document.querySelector('#modalPlano .linha-sug') && !document.querySelector('#modalPlano table.gantt');
    return (ths.length > 0 && !ruins.length && estufa && semLista && voltou) || JSON.stringify({ ruins: ruins.length, n: ths.length, estufa, semLista, voltou });
  });

  teste('a sugestão fica guardada: fechar e abrir de novo mostra a mesma (só "Outra sugestão" muda)', () => {
    abrir(); const a = foto(); fecharPlano();
    abrirSugestaoPlano('horta'); document.querySelector('[data-ano-todo]').click();
    const b = foto();
    clicar('[data-plano="outra"]'); const c = foto(); fecharPlano();
    abrirSugestaoPlano('horta'); document.querySelector('[data-ano-todo]').click();
    const d = foto(); fecharPlano();
    return (a === b && c !== a && c === d && Number.isFinite(estado.sugestao?.semente)) || JSON.stringify({ igualAoAbrir: a === b, outra: c !== a, guardouOutra: c === d });
  });

  teste('"Outra sugestão" num canteiro só, mês só: cada clique traz uma combinação nova (não fica indo e voltando entre duas) (teste de uso 21/12)', () => {
    estado = migrar(criarExemploHorta()); invalidarSol(); estado.semPlano = []; delete estado.sugestao;
    document.querySelectorAll('.modal').forEach(m => m.classList.add('oculto'));
    const combo = () => propostaPlano.zonas.flatMap(r => r.novas.map(x => x.p.id)).sort().join(',');
    // um canteiro com mais de uma opção (o 1º clique já muda)
    let vistas = null;
    for (const q of estado.zonas.filter(q => TIPOS_PLANO.includes(q.tipo))) {
      delete estado.sugestao; zonaAtiva = q.id; abrirSugestaoPlano('zona'); opcoesPlano.verMeses = false;
      const v = [combo()];
      if (v[0]) { clicar('[data-plano="outra"]'); v.push(combo()); }
      if (v[0] && v[1] !== v[0]) { clicar('[data-plano="outra"]'); v.push(combo()); vistas = v; }
      fecharPlano();
      if (vistas) break;
    }
    if (!vistas) return true;   // nenhum canteiro com mais de uma opção neste mês: nada a conferir
    return vistas[2] !== vistas[0] || JSON.stringify(vistas);   // o 2º clique não volta para a primeira
  });

  teste('"Outra sugestão" sem outra combinação possível: avisa na janela (em vez de repetir em outra ordem)', () => {
    abrir();
    const orig = gerarPlano;
    const s0 = propostaPlano.semente;
    gerarPlano = (zs, ini) => { propostaPlano.semente = s0; estado.sugestao.evitar = []; return orig(zs, ini); };   // nem a sorte nem evitar mudam nada: uma combinação só
    try {
      const a = foto(); clicar('[data-plano="outra"]');
      const msg = document.querySelector('#modalPlano .aviso-plano')?.textContent || '';
      return (foto() === a && /Única combinação/.test(msg)) || msg;
    } finally { gerarPlano = orig; fecharPlano(); }
  });

  teste('↻ troca só aquela planta (as outras ficam como estão), e a troca fica guardada; "Outra sugestão" esquece as trocas', () => {
    abrir();
    const b = document.querySelector('#modalPlano [data-trocar-planta]'), k = b.dataset.trocarPlanta;
    const [zid, id, m] = k.split('|'); const z = Number(zid);
    const linhas = () => propostaPlano.zonas.flatMap(r => r.novas.map(x => `${r.zona.id}|${x.id}|${x.inicio}x${x.qtd}`));
    const antes = linhas().filter(l => !l.startsWith(k + 'x'));
    b.click();
    const depois1 = linhas();
    const resto = antes.every(l => depois1.includes(l)) && depois1.length <= antes.length + 1;   // as outras não mudam e entra só uma (testes de uso 16 e 17/12)
    const naZona = propostaPlano.zonas.find(r => r.zona.id === z);
    const sumiu = !naZona.novas.some(x => x.id === id && x.inicio === Number(m));
    const guardou = estado.sugestao.pulados.includes(k);
    const depois = foto(); fecharPlano();
    abrirSugestaoPlano('horta'); document.querySelector('[data-ano-todo]').click();
    const igual = foto() === depois;
    clicar('[data-plano="outra"]');
    const esqueceu = !estado.sugestao.pulados.length;
    fecharPlano();
    return (sumiu && guardou && igual && esqueceu && resto) || JSON.stringify({ sumiu, guardou, igual, esqueceu, resto, mudou: antes.filter(l => !depois1.includes(l)) });
  });

  teste('↻ numa planta grande (um mês só): entra uma no lugar, nenhuma outra entra nem sai (teste de uso 17/12)', () => {
    estado = migrar(criarExemploHorta()); invalidarSol(); estado.perfil = { pessoas: 2, objetivo: 'fresco' }; estado.semPlano = [];
    document.querySelectorAll('.modal').forEach(m => m.classList.add('oculto'));
    abrirSugestaoPlano('horta'); opcoesPlano.verMeses = false; renderModalPlano();   // o ↻ fica na lista
    const linhas = () => propostaPlano.zonas.flatMap(r => r.novas.map(x => `${r.zona.id}|${x.id}|${x.inicio}`)).sort();
    const x = propostaPlano.zonas.flatMap(r => r.novas).sort((a, b) => b.area - a.area)[0];
    const k = chavePulo(x.zonaOrig, x.id, x.inicio), antes = linhas().filter(l => l !== k);
    clicar(`#modalPlano [data-trocar-planta="${k}"]`);
    const depois = linhas(), novas = depois.filter(l => !antes.includes(l));
    // e um segundo ↻ (em outra) não deixa a primeira troca acrescentar mais
    const y = propostaPlano.zonas.flatMap(r => r.novas).find(q => chavePulo(q.zonaOrig, q.id, q.inicio) !== novas[0]);
    const k2 = chavePulo(y.zonaOrig, y.id, y.inicio), antes2 = linhas().filter(l => l !== k2);
    clicar(`#modalPlano [data-trocar-planta="${k2}"]`);
    const depois2 = linhas();
    fecharPlano();
    const ok = antes.every(l => depois.includes(l)) && novas.length <= 1 && !depois.includes(k)
      && antes2.every(l => depois2.includes(l)) && depois2.length <= antes2.length + 1;
    return ok || JSON.stringify({ k, novas, n: [antes.length, depois.length, antes2.length, depois2.length] });
  });

  teste('"Outra sugestão" evita as plantas da anterior (variedades contam como uma); o que já está no canteiro aparece sob o mês, antes das sugestões, sem botões', () => {
    abrir(); clicar('[data-ano-todo]');   // um mês só
    const bases = () => new Set(propostaPlano.zonas.flatMap(r => r.novas.map(x => baseDe(x.p))));
    const a = bases(); clicar('[data-plano="outra"]'); const b = bases();
    const repetidas = [...b].filter(x => a.has(x)).length;
    const r = propostaPlano.zonas.find(q => q.atuais.length && q.novas.length);
    const bloco = r && [...document.querySelectorAll('#modalPlano .bloco-plano')].find(el => el.querySelector('.bloco-topo')?.textContent.includes(r.zona.nome));
    const ja = bloco ? bloco.querySelectorAll('.linha-sug.ja-tem').length : -1;
    const semBotao = bloco && !bloco.querySelector('.ja-tem button, .ja-tem input');
    // sob o título do mês, antes das sugestões daquele mês
    const sobMes = el => { for (let p = el.previousElementSibling; p; p = p.previousElementSibling) { if (p.matches('.mes-sug')) return true; if (p.matches('.linha-sug:not(.ja-tem)')) return false; } return false; };
    const noTopo = bloco && [...bloco.querySelectorAll('.ja-tem')].every(sobMes);
    fecharPlano();
    return (repetidas < a.size && (!r || (ja === r.atuais.length && semBotao && noTopo))) || JSON.stringify({ a: [...a], b: [...b], ja, semBotao, noTopo });
  });

  teste('abrir de novo volta aos meses (o padrão); desfazer não traz a sugestão de antes', () => {
    abrir(); fecharPlano();   // abrir() deixa na lista
    abrirSugestaoPlano('horta');
    const lista = !!document.querySelector('#modalPlano .blocos-plano.em-meses');
    registrar(); estado.semPlano = ['alface'];   // uma mudança qualquer, que dá para desfazer
    clicar('[data-plano="outra"]'); const nova = estado.sugestao.semente;
    desfazer();
    const manteve = estado.sugestao?.semente === nova && propostaPlano.semente === nova;
    estado.semPlano = []; fecharPlano();
    return (lista && manteve) || JSON.stringify({ lista, manteve });
  });

  teste('sem mês escolhido, não diz "Sem novidade" dos canteiros', () => {
    abrir(); clicar('[data-ano-todo]');   // volta a só o mês atual
    clicar(`[data-mes-plano="${propostaPlano.inicio}"]`);   // e tira ele: nenhum mês
    const ok = !opcoesPlano.mesesSel.size && !document.querySelector('#modalPlano .sem-novidade') && !!document.querySelector('#modalPlano .vazio');
    fecharPlano();
    return ok || 'mostrou sem novidade';
  });

  teste('as opções ficam sempre à mostra: modo, pessoas, tipos e caixinhas visíveis ao abrir (teste de uso 16/12)', () => {
    abrir();
    const visivel = s => { const el = document.querySelector('#modalPlano ' + s); return !!el && el.getBoundingClientRect().height > 0; };
    const ok = ['[data-por-plano="colher"]', '[data-plano-pessoas]', '[data-tipo-plano="flores"]', '[data-op="manter"]', '[data-op="repetir"]'].every(visivel)
      && !document.querySelector('#modalPlano details');
    fecharPlano();
    return ok || 'alguma opção escondida';
  });

  teste('aplicar o ano todo não passa do espaço de nenhum canteiro (o ano se repete: o de out ainda ocupa jan)', () => {
    for (const vazio of [true, false]) {
      abrir();
      if (vazio) { for (const z of zonasPlantaveis()) { z.plantas = []; z.qtd = {}; z.plantio = {}; z.comeco = {}; } invalidarSol(); regerarPlano(); }
      aplicarPlano(); invalidarSol();
      const an = analiseHorta();
      const ruins = zonasPlantaveis().filter(z => an.porZona[z.id]?.mesesExcesso?.length).map(z => z.nome + ': ' + an.porZona[z.id].mesesExcesso.join(','));
      if (ruins.length) return (vazio ? 'horta vazia — ' : 'horta de exemplo — ') + ruins.join(' · ');
    }
    return true;
  });

  teste('fechar e abrir de novo não leva o estado da janela anterior', () => {
    abrir();
    mudar('[data-qtd-plano="0:0"]', 7);
    fecharPlano(); abrirSugestaoPlano('horta');
    return (propostaPlano.zonas.every(r => r.aplicar) && Object.keys(propostaPlano.editadas).length === 0) || 'sobrou estado';
  });

  teste('gerador: plantio no fim do plano não "dá a volta" para o começo', () => {
    abrir();
    const p = planta('abobora'), inicio = propostaPlano.inicio, ultimo = ((inicio + 10) % 12) + 1;
    const janela = [...naJanela({ p, inicio: ultimo, ativos: mesesAtivos(p, ultimo) })];
    // e nenhum canteiro passa de 100% de ocupação em mês nenhum
    const cont = contarCelulas(), lado = estado.tamanhoCelulaCm / 100;
    const cheio = propostaPlano.zonas.some(r => {
      const area = (cont[r.zona.id] || 0) * lado * lado;
      return area && MESES.some((_, i) => [...r.atuais, ...r.novas].reduce((s, x) => s + (naJanela(x).has(i + 1) ? x.area || 0 : 0), 0) > area * 1.001);
    });
    return (igual(janela, [ultimo]) === true && !cheio) || `janela ${janela}, passou de 100%: ${cheio}`;
  });

  teste('"Pode repetir…" aparece sempre; com quantidades para a casa, um canteiro que ficaria vazio recebe planta que já está em outro', () => {
    abrir({ pessoas: 2, objetivo: 'fresco' });
    const naCasa = document.querySelector('[data-op="repetir"]');
    abrir({ pessoas: 2, objetivo: 'espaco' });
    const semLimite = document.querySelector('[data-op="repetir"]');
    // um canteiro só, para colher logo: o que serve já está nos outros canteiros (rabanete, rúcula…)
    const conta = repetir => {
      abrir({ pessoas: 5, objetivo: 'conservar' }); fecharPlano(); mesSol = 11;   // plano a partir de dezembro: colher em janeiro
      zonaAtiva = zonasPlantaveis().find(z => z.nome === 'Canteiro 2').id;
      abrirSugestaoPlano('canteiro');
      Object.assign(opcoesPlano, { lista: false, manter: false, repetir, por: 'colher' });
      opcoesPlano.mesesSel = new Set([mesMais(propostaPlano.inicio, 1)]); regerarPlano();
      const n = propostaPlano.zonas[0].novas.length; fecharPlano(); zonaAtiva = null; return n;
    };
    const com = conta(true), sem = conta(false);
    opcoesPlano.repetir = true; mesSol = new Date().getMonth();
    return (!!naCasa?.checked && !!semLimite?.checked && com > sem) || JSON.stringify({ casa: !!naCasa, semLimite: !!semLimite, com, sem });
  });

  teste('Ctrl+Z com a janela do plano aberta não mexe na horta', () => {
    abrir();
    let desfez = false; const original = window.desfazer; window.desfazer = () => { desfez = true; };
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    window.desfazer = original;
    return !desfez || 'desfez com a janela aberta';
  });

  teste('migrar arruma semPlano inválido', () => igual(migrar({ ...criarExemploHorta(), semPlano: 'aveia' }).semPlano, []));

  // ---------------------------------------------------------------- Colher em [mês]
  teste('✨ "Colher em": o mês de agora fica desligado e entra o mesmo mês do ano que vem; Ano todo marca esses 12', () => {
    abrir(); opcoesPlano.lista = false;
    clicar('[data-por-plano="colher"]');
    const inicio = propostaPlano.inicio;
    const agora = document.querySelector(`[data-mes-plano="${inicio}"]`), proximo = document.querySelector('[data-mes-plano="13"]');
    const fichas = !!agora?.disabled && !!proximo && proximo.textContent === MESES_CURTOS[inicio - 1];
    clicar('[data-ano-todo]');
    const ano = opcoesPlano.mesesSel.size === 12 && !opcoesPlano.mesesSel.has(inicio) && opcoesPlano.mesesSel.has(13);
    clicar('[data-ano-todo]');
    // só o mesmo mês do ano que vem: tudo o que entra dá colheita nele
    opcoesPlano.mesesSel = new Set([13]); regerarPlano();
    const novas = propostaPlano.zonas.flatMap(r => r.novas);
    const certas = novas.length > 0 && novas.every(x => statusNoMes(x.p, x.inicio, inicio) === 'colher' && x.inicio === mesDePlantarParaColher(x.p, inicio, inicio));
    const texto = new RegExp(`para colher em ${MESES[inicio - 1].toLowerCase()} de \\d{4}`, 'i').test(document.querySelector('#modalPlanoCaixa').textContent);
    clicar('[data-por-plano="plantar"]'); fecharPlano();
    return (fichas && ano && certas && texto) || JSON.stringify({ fichas, ano, certas, texto, n: novas.length });
  });
  teste('Colher em X → plantar em Y: o último mês da época que dá colheita em X, a partir de agora (pura)', () => {
    const p = { col: [60, 90], sem: [9, 10, 11, 12, 1], tr: [], forma: 'direto', perene: false };   // colhe 2–3 meses depois
    return igual([
      mesDePlantarParaColher(p, 3, 12),   // dez → mar: plantar em jan (colhe mar–abr)
      mesDePlantarParaColher(p, 2, 12),   // fev: plantar em dez
      mesDePlantarParaColher(p, 1, 12),   // jan: não dá tempo
      mesDePlantarParaColher(p, 12, 12),  // o próprio mês = o do ano que vem: plantar em out
      mesDePlantarParaColher(p, 7, 12),   // jul: precisaria plantar em abr/mai, fora de época
      mesDePlantarParaColher(p, 12, 9),   // a partir de set, para dez: out (colhe dez–jan)
    ], [1, 12, null, 10, null, 10]);
  });
  teste('✨ Sugerir plano "Colher em": todos os plantios novos dão colheita num mês escolhido', () => {
    abrir();
    opcoesPlano.lista = false;
    clicar('[data-por-plano="colher"]');
    const alvo = [...opcoesPlano.mesesSel][0], inicio = propostaPlano.inicio;
    const novas = propostaPlano.zonas.flatMap(r => r.novas);
    const certas = novas.length > 0 && novas.every(x => statusNoMes(x.p, x.inicio, alvo) === 'colher' && x.inicio === mesDePlantarParaColher(x.p, alvo, inicio));
    const texto = /para colher em/i.test(document.querySelector('#modalPlanoCaixa').textContent);
    clicar('[data-por-plano="plantar"]');
    const voltou = opcoesPlano.por === 'plantar' && [...opcoesPlano.mesesSel].join() === String(inicio);
    fecharPlano();
    return (certas && texto && voltou) || JSON.stringify({ certas, texto, voltou, alvo, n: novas.length });
  });

  teste('nenhum erro no console durante os testes', () => !erros.length || erros.join(' | '));

  fecharPlano();
  const falhas = resultados.filter(r => !r.ok);
  window.resultadoTestes = { total: resultados.length, falhas: falhas.length, resultados };
  console.log(`Testes do plano: ${resultados.length - falhas.length}/${resultados.length} ok`);
  for (const r of resultados) console.log(`${r.ok ? '✔' : '✘'} ${r.nome}${r.detalhe ? ' — ' + r.detalhe : ''}`);
})();
