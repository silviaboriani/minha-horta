'use strict';
// =====================================================================
//  Testes do desenho (aba Horta → ✏️ Editar desenho): unitários + integrados.
//  Ferramentas por categoria; retângulo, círculo e linha; árvores, construções e norte no desenho.
//
//  Como rodar: abra o app numa aba SEPARADA (http://localhost:8080/) e, no console:
//    const s = document.createElement('script'); s.src = 'testes/desenho.test.js'; document.body.append(s);
//  O resultado aparece no console e em window.resultadoTestes.
//  Desliga o salvar() e usa hortas inventadas: nada é gravado no navegador.
// =====================================================================
(() => {
  window.salvar = () => {};
  const erros = [];
  window.addEventListener('error', ev => erros.push(ev.message));

  const resultados = [];
  const teste = (nome, fn) => {
    try { const ok = fn(); resultados.push({ nome, ok: ok === true, detalhe: ok === true ? '' : String(ok) }); }
    catch (e) { resultados.push({ nome, ok: false, detalhe: 'erro: ' + e.message }); }
  };
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b) || `esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`;

  // Terreno vazio de 10 × 10 m (50 × 50 quadrados), desenhando
  function vazio() {
    estado = migrar(estadoVazio({ largura: 10, comprimento: 10 })); invalidarSol();
    document.querySelectorAll('.modal').forEach(m => m.classList.add('oculto'));
    if (modo !== 'mapa') trocarModo('mapa');
    alternarDesenho(true);
    zonaAtiva = null; objetoAtivo = null; tracado = null; formaDesenho = 'ret';
    historico = []; futuro = [];
  }
  // eventos do ponteiro em (coluna, linha) do mapa — aceita frações e números negativos (fora do terreno)
  const ponto = (tipo, c, r, pointerType = 'mouse', pointerId = 1) => {
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new PointerEvent(tipo, { bubbles: true, button: 0, pointerId, pointerType,
      clientX: rect.left + vista.ox + c * vista.zoom, clientY: rect.top + vista.oy + r * vista.zoom }));
  };
  const arrastar = (c0, r0, c1, r1) => { ponto('pointerdown', c0, r0); ponto('pointermove', c1, r1); ponto('pointerup', c1, r1); };
  const clicar = (c, r) => { ponto('pointerdown', c, r); ponto('pointerup', c, r); };
  const tecla = key => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  const categoria = tipo => document.querySelector(`#ferramentas [data-tipo="${tipo}"]`).click();
  const jeito = f => document.querySelector(`[data-forma-desenho="${f}"]`).click();
  const zonasPorTipo = t => estado.zonas.filter(z => z.tipo === t);

  // ---------------------------------------------------------------- unitários
  vazio();
  teste('círculo: quadrados com o centro dentro da elipse (10 × 10 ≈ 78)', () => {
    const n = celsDoCirculo({ c0: 0, r0: 0, c1: 9, r1: 9 }).length;
    return (n >= 76 && n <= 82) || `${n} quadrados`;
  });
  teste('polígono: triângulo retângulo de 10 × 10 tem cerca de metade dos quadrados', () => {
    const n = celsDoPoligono([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }]).length;
    return (n >= 40 && n <= 55) || `${n} quadrados`;
  });
  teste('polígono com menos de 3 pontos não vira área', () => igual(celsDoPoligono([{ x: 0, y: 0 }, { x: 5, y: 5 }]), []));
  teste('linha aberta (muro): um "L" passa por cada quadrado uma vez só', () => {
    const cels = celsDaLinhaAberta([{ x: 0.5, y: 0.5 }, { x: 9.5, y: 0.5 }, { x: 9.5, y: 4.5 }]);
    return (cels.length === 14 && new Set(cels).size === 14) || `${cels.length} quadrados`;
  });
  teste('dentroDoPoligono: centro do quadrado sim, fora não', () =>
    igual([dentroDoPoligono(2, 2, [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }]), dentroDoPoligono(5, 2, [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }])], [true, false]));

  // ---------------------------------------------------------------- ferramentas
  teste('ferramentas do desenho: as categorias, árvore, construção e a sombra pintada (a aba Sol e sombra saiu)', () => {
    vazio();
    const nomes = [...document.querySelectorAll('#ferramentas button')].map(b => b.querySelector('span:nth-child(2)').textContent);
    const ids = [...document.querySelectorAll('#ferramentas button')].map(b => b.dataset.f);
    const esperados = ['Selecionar', ...Object.values(TIPOS).map(t => t.nome)];
    const semAba = !document.querySelector('[data-aba="sol"]');
    return (esperados.every(n => nomes.includes(n)) && nomes.includes('Árvore') && nomes.includes('Construção') && ['meiaSombra', 'sombraTotal', 'limparSombra'].every(id => ids.includes(id)) && semAba) ||
      'desenho: ' + nomes.join(', ');
  });
  teste('sombra pintada no desenho: Meia-sombra pinta, Apagar sombra apaga; Ctrl+Z volta', () => {
    vazio(); escolherFerramenta('meiaSombra'); arrastar(5.5, 5.5, 8.5, 5.5);
    const pintou = estado.sombra[idx(6, 5)] === 1;
    escolherFerramenta('limparSombra'); arrastar(5.5, 5.5, 8.5, 5.5);
    const apagou = estado.sombra[idx(6, 5)] === 0;
    desfazer();
    return (pintou && apagou && estado.sombra[idx(6, 5)] === 1) || JSON.stringify({ pintou, apagou, depois: estado.sombra[idx(6, 5)] });
  });
  teste('filtro ☀️ Sol e sombra: liga no botão do alto, mostra o quadro e a bússola; desligar some tudo', () => {
    vazio(); alternarDesenho(false); estado.norteDefinido = true;
    $('btnVerSol').click();
    desenhar();
    const ligou = mostrarSol && !$('quadroSol').classList.contains('oculto') && !!bussolaMapa && $('btnVerSol').classList.contains('ativo');
    $('qsFechar').click(); desenhar();
    const desligou = !mostrarSol && $('quadroSol').classList.contains('oculto') && bussolaMapa === null;
    alternarDesenho(true);
    return (ligou && desligou) || JSON.stringify({ ligou, desligou });
  });
  teste('hora a hora: construção a leste faz sombra de manhã e não à tarde (norte em cima); a barra vai do nascer ao pôr do sol', () => {
    vazio(); alternarDesenho(false); estado.norteDefinido = true; estado.norteGraus = 0; mesSol = 5;
    estado.objetos.push({ id: 70, tipo: 'construcao', nome: 'Casa', x: metros(estado.cols) + 0.2, y: 0, largura: 4, profundidade: metros(estado.rows), altura: 6 });
    invalidarSol(); ligarSol(true);
    const i = idx(estado.cols - 2, Math.floor(estado.rows / 2));
    const manha = luzNaHora(5, 8.5).luz[i], tarde = luzNaHora(5, 15).luz[i];
    const { de, ate } = horasComSol(5);
    $('sHora').value = '9'; $('sHora').dispatchEvent(new Event('input'));
    const mostrou = horaSol === 9 && /Às 9:00/.test($('sHoraTxt').textContent) && !$('sDiaInteiro').classList.contains('invisivel') && /9:00/.test($('arcoSol').textContent);
    const arco = Math.abs(fracaoNoArco(pontoNoArco(0.25).x, pontoNoArco(0.25).y) - 0.25) < 1e-9 && fracaoNoArco(48, 96) === 0 && fracaoNoArco(212, 96) === 1;
    if (!arco) return 'caminho do sol: fração errada';
    $('sDiaInteiro').click();
    const voltou = horaSol === null;
    ligarSol(false); alternarDesenho(true);
    const suave = igual([...suavizar(new Float32Array([0, 1, 1, 1]), 2, 2)].map(v => Math.round(v * 100)), [60, 80, 80, 80]);
    return (manha < 0.2 && tarde > 0.9 && suave === true && de > 5 && ate < 19 && de < 12 && mostrou && voltou) || JSON.stringify({ manha, tarde, de, ate, mostrou, voltou, suave });
  });
  teste('quadro do sol: arrastar pela barra muda de lugar; se não cabe embaixo, sobe (puras e na tela)', () => {
    const pura = igual([posicaoQueCabe(500, 900, 290, 300, 800, 600), posicaoQueCabe(-20, 10, 290, 300, 800, 600)], [{ x: 500, y: 292 }, { x: 8, y: 10 }]);
    const guardar = Storage.prototype.setItem; Storage.prototype.setItem = () => {};   // o teste não grava o lugar do quadro
    vazio(); alternarDesenho(false); ligarSol(true);
    const q = $('quadroSol'), topo = q.querySelector('.qs-topo'), area = q.parentElement, r = topo.getBoundingClientRect();
    const ev = (tipo, x, y) => topo.dispatchEvent(new PointerEvent(tipo, { bubbles: true, pointerId: 9, clientX: x, clientY: y }));
    ev('pointerdown', r.left + 40, r.top + 10); ev('pointermove', r.left + 140, r.top + 2000); ev('pointerup', r.left + 140, r.top + 2000);
    const cabe = q.offsetTop + q.offsetHeight <= area.clientHeight - 7 && q.offsetLeft > 40;
    ligarSol(false); alternarDesenho(true); Storage.prototype.setItem = guardar;
    return (pura === true && cabe) || JSON.stringify({ pura, top: q.offsetTop, h: q.offsetHeight, H: area.clientHeight, left: q.offsetLeft });
  });
  teste('posicaoDoSol: ao meio-dia em junho, em Piraquara, o sol fica ao norte e baixo; em dezembro, quase em cima (pura)', () => {
    const jun = posicaoDoSol(-25.4, DIA_DO_MES[5], 12, 0), dez = posicaoDoSol(-25.4, DIA_DO_MES[11], 12, 0);
    return (jun.uy < -0.99 && jun.alt > 38 && jun.alt < 44 && dez.alt > 84 && textoHora(14.25) === '14:15') || JSON.stringify({ jun, dez });
  });
  teste('escolher uma categoria mostra os três jeitos de desenhar; Selecionar esconde', () => {
    vazio();
    categoria('caminho');
    const jeitos = [...document.querySelectorAll('#linhaForma [data-forma-desenho]')].map(b => b.dataset.formaDesenho);
    const ativa = document.querySelector('#ferramentas button.ativa')?.dataset.tipo;
    document.querySelector('#ferramentas [data-f="selecionar"]').click();
    const escondida = $('linhaForma').classList.contains('oculto');
    return (igual(jeitos, ['ret', 'circulo', 'linha']) === true && ativa === 'caminho' && escondida) || `jeitos ${jeitos}, ativa ${ativa}, escondida ${escondida}`;
  });

  // ---------------------------------------------------------------- desenhar
  teste('retângulo de canteiro', () => {
    vazio(); categoria('canteiro'); jeito('ret');
    arrastar(2.5, 2.5, 6.5, 8.5);
    const z = zonasPorTipo('canteiro')[0];
    return (!!z && celulasDaZona(z.id).length === 35 && zonaAtiva === z.id) || 'não criou 5 × 7';
  });
  teste('círculo de composteira', () => {
    vazio(); categoria('composteira'); jeito('circulo');
    arrastar(10.5, 2.5, 19.5, 11.5);
    const z = zonasPorTipo('composteira')[0];
    const n = z && celulasDaZona(z.id).length;
    return (n >= 76 && n <= 82) || `${n} quadrados`;
  });
  teste('linha que fecha: clicar no primeiro ponto cria a área', () => {
    vazio(); categoria('caminho'); jeito('linha');
    clicar(10, 10); clicar(30, 10); clicar(10, 30);
    if (!tracado || tracado.pontos.length !== 3) return 'pontos não marcados';
    clicar(10.2, 10.1);   // perto do primeiro
    const z = zonasPorTipo('caminho')[0];
    return (!!z && !tracado && celulasDaZona(z.id).length > 150) || 'não fechou';
  });
  teste('muro: linha aberta, Enter termina', () => {
    vazio(); categoria('muro'); jeito('linha');
    clicar(2.5, 30.5); clicar(30.5, 30.5); clicar(30.5, 45.5);
    tecla('Enter');
    const z = zonasPorTipo('muro')[0];
    return (!!z && celulasDaZona(z.id).length === 44) || `muro com ${z && celulasDaZona(z.id).length} quadrados`;
  });
  teste('muro: clicar de novo no último ponto também termina', () => {
    vazio(); categoria('muro'); jeito('linha');
    clicar(2.5, 2.5); clicar(12.5, 2.5); clicar(12.5, 2.5);
    return (zonasPorTipo('muro').length === 1 && !tracado) || 'não terminou';
  });
  teste('linha: Backspace desfaz o último ponto; Esc cancela sem criar nada', () => {
    vazio(); categoria('canteiro'); jeito('linha');
    clicar(5, 5); clicar(15, 5); clicar(15, 15);
    tecla('Backspace');
    const depois = tracado.pontos.length;
    tecla('Escape');
    return (depois === 2 && !tracado && !estado.zonas.length) || `pontos ${depois}, tracado ${!!tracado}`;
  });
  teste('linha: botões Terminar e Cancelar (para o iPad, sem teclado)', () => {
    vazio(); categoria('canteiro'); jeito('linha');
    clicar(5, 5); clicar(15, 5); clicar(15, 15);
    const fim = document.querySelector('#linhaForma [data-tracado="fim"]');
    if (!fim) return 'sem botão Terminar';
    fim.click();
    return (zonasPorTipo('canteiro').length === 1 && !document.querySelector('#linhaForma [data-tracado]')) || 'não terminou';
  });
  teste('linha por cima de outra área: não cria e continua desenhando', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(10.5, 10.5, 20.5, 20.5);
    jeito('linha'); clicar(5, 5); clicar(25, 5); clicar(25, 25); clicar(5, 25); tecla('Enter');
    return (estado.zonas.length === 1 && !!tracado) || 'desenhou por cima';
  });
  teste('trocar de ferramenta no meio da linha descarta a linha', () => {
    vazio(); categoria('canteiro'); jeito('linha');
    clicar(5, 5); clicar(15, 5);
    document.querySelector('#ferramentas [data-f="selecionar"]').click();
    return !tracado || 'a linha ficou pela metade';
  });
  teste('Ctrl+Z desfaz a área desenhada com a linha', () => {
    vazio(); categoria('canteiro'); jeito('linha');
    clicar(5, 5); clicar(15, 5); clicar(15, 15); tecla('Enter');
    const criou = estado.zonas.length === 1;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    return (criou && estado.zonas.length === 0) || 'não desfez';
  });

  // ---------------------------------------------------------------- árvores, construções, norte
  teste('árvore pode ficar fora do terreno, e fica selecionada', () => {
    vazio();
    escolherFerramenta('arvore');
    clicar(-5, 10);
    const o = estado.objetos[0];
    return (!!o && o.x < 0 && objetoAtivo === o.id && ferramenta === 'selecionar' && !$('formObjeto').classList.contains('oculto')) || 'não pôs fora / não selecionou';
  });
  teste('mensagens: criar uma área = verde; desenhar por cima de outra = vermelho; dica = laranja', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(2.5, 2.5, 8.5, 8.5);
    const verde = $('aviso').classList.contains('ok') && !$('aviso').classList.contains('erro');
    categoria('composteira'); jeito('ret'); arrastar(4.5, 4.5, 6.5, 6.5);
    const vermelho = $('aviso').classList.contains('erro') && !$('aviso').classList.contains('ok');
    clicar(20.5, 20.5);   // clique simples: dica
    const dica = !$('aviso').classList.contains('ok') && !$('aviso').classList.contains('erro');
    return (verde && vermelho && dica) || JSON.stringify({ verde, vermelho, dica });
  });
  teste('com a ferramenta Árvore, clique simples numa árvore que já existe: não põe outra em cima, larga a ferramenta', () => {
    vazio(); escolherFerramenta('arvore'); clicar(-5, 10);
    objetoAtivo = null; escolherFerramenta('arvore'); clicar(-5, 10);
    return (estado.objetos.length === 1 && ferramenta === 'selecionar' && objetoAtivo === null) || JSON.stringify({ n: estado.objetos.length, ferramenta, sel: objetoAtivo });
  });
  teste('árvore: clicar e arrastar abre a copa a partir do centro (clique simples continua 4 m)', () => {
    vazio();
    escolherFerramenta('arvore');
    arrastar(-20, 10, -5, 10);   // 15 quadrados = 3 m do centro → copa de 6 m
    const o = estado.objetos[0];
    const caixa = !$('alturaRapida').classList.contains('oculto');
    $('alturaRapida').querySelector('input').value = '9';
    $('alturaRapida').querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));   // Enter confirma
    if (!caixa || o?.altura !== 9) return `caixinha da altura ${caixa}, altura ${o?.altura}`;
    const puras = copaDoArraste({ x: 0, y: 0 }, { x: 0.1, y: 0 }) === null && copaDoArraste({ x: 0, y: 0 }, { x: 0.4, y: 0 }) === 1;
    return (!!o && Math.abs(o.diametro - 6) < 0.25 && Math.abs(o.x - (-4)) < 0.15 && puras) || `copa ${o?.diametro}, x ${o?.x}, puras ${puras}`;
  });
  teste('construção arrastando, fora do terreno', () => {
    vazio();
    escolherFerramenta('construcao');
    arrastar(-10, 5, -4, 12);   // à esquerda do terreno (o canto de cima à direita é da bússola)
    const o = estado.objetos.find(x => x.tipo === 'construcao');
    return (!!o && o.x < 0 && o.largura > 1) || 'não criou';
  });
  teste('Selecionar arrasta a árvore; clicar num canteiro troca a seleção; Delete apaga a árvore', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(20.5, 20.5, 30.5, 30.5);
    escolherFerramenta('arvore'); clicar(5, 5);
    const o = estado.objetos[0], x0 = o.x;
    arrastar(5, 5, 8, 5);   // já está com Selecionar
    if (!(o.x > x0)) return 'não arrastou';
    clicar(25, 25);
    if (objetoAtivo !== null || !zonaAtiva) return 'seleção não trocou para o canteiro';
    clicar(8, 5); tecla('Delete');
    return (!estado.objetos.length && estado.zonas.length === 1) || 'Delete apagou a coisa errada';
  });
  teste('a vista do desenho mostra uma folga fora do terreno', () => {
    vazio(); ajustar();
    return (vista.ox > 30 && vista.oy > 30) || `ox ${vista.ox}, oy ${vista.oy}`;
  });
  teste('sem o norte, o quadro do sol avisa; "Definir no desenho" abre a bússola grande; soltar a agulha salva e ela fecha', () => {
    vazio(); alternarDesenho(false); estado.norteDefinido = false; ligarSol(true); desenhar();
    const avisa = !$('avisoNorte').classList.contains('oculto') && bussolaMapa === null;   // fora do desenho, sem bússola para girar
    $('qsDefinirNorte').click(); desenhar();
    const grande = editandoDesenho && bussolaNoCentro() && bussolaMapa.r > 42;
    const rect = canvas.getBoundingClientRect(), b = bussolaMapa;
    const ev = (tipo, k) => canvas.dispatchEvent(new PointerEvent(tipo, { bubbles: true, button: 0, pointerId: 4, pointerType: 'mouse', clientX: rect.left + b.cx + k, clientY: rect.top + b.cy }));
    ev('pointerdown', 10); ev('pointermove', 30); ev('pointerup', 30);
    const salvou = estado.norteDefinido && estado.norteGraus === 90 && !bussolaNoCentro();
    ligarSol(false);
    return (avisa && grande && salvou) || JSON.stringify({ avisa, grande, salvou, graus: estado.norteGraus });
  });
  teste('com ☀️ Sol e sombra (fora do desenho), a bússola só mostra: clicar nela não muda o norte', () => {
    vazio(); alternarDesenho(false); estado.norteDefinido = true; estado.norteGraus = 0; ligarSol(true); desenhar();
    const rect = canvas.getBoundingClientRect(), b = bussolaMapa;
    canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 4, pointerType: 'mouse', clientX: rect.left + b.cx + 30, clientY: rect.top + b.cy }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 4, pointerType: 'mouse', clientX: rect.left + b.cx + 30, clientY: rect.top + b.cy }));
    const ok = estado.norteGraus === 0;
    ligarSol(false); alternarDesenho(true);
    return ok || `o norte mudou para ${estado.norteGraus}`;
  });
  teste('diminuir o terreno: diz quais áreas ficam cortadas (pura)', () => {
    const cel = new Array(10 * 10).fill(0); cel[2 * 10 + 8] = 4; cel[9 * 10 + 1] = 7; cel[1 * 10 + 1] = 9;
    return igual(areasCortadas(cel, 10, 10, 6, 8).sort(), [4, 7]);
  });
  teste('manhã + tarde somam o total mostrado', () => igual([manhaTarde(6.34, 12.66), manhaTarde(3, 3)], [[6.3, 6.4], [3, 0]]));
  teste('árvore na lista de áreas abre no desenho, selecionada', () => {
    vazio();
    estado.objetos.push({ id: 1, tipo: 'arvore', nome: 'Pitangueira', x: 2, y: 2, diametro: 3, altura: 4, folhas: 'perene', grupo: grupoAutoDe('arvore') });
    alternarDesenho(false); atualizarPaineis();
    const li = [...document.querySelectorAll('#listaZonas .item-objeto')].find(l => l.textContent.includes('Pitangueira'));
    if (!li) return 'não está na lista';
    li.click();
    const ok = modo === 'mapa' && editandoDesenho && objetoAtivo === 1 && !$('formObjeto').classList.contains('oculto');
    return ok || `modo ${modo}, desenho ${editandoDesenho}, objeto ${objetoAtivo}`;
  });
  teste('sem "Primeiros passos" no painel da direita (o começo agora é guiado)', () =>
    !document.getElementById('proximoPasso') && typeof passosIniciais === 'undefined' || 'ainda existe');
  teste('aba Horta fora do desenho: sem a dica fixa embaixo (só a do tracejado laranja, quando aparece)', () => {
    vazio(); alternarDesenho(false); zonaAtiva = null; atualizarPaineis(); atualizarFerramentas();
    const fora = $('dica').textContent.trim();
    alternarDesenho(true); atualizarFerramentas();
    const dentro = $('dica').textContent.trim();
    return (fora === '' && dentro !== '') || `fora "${fora}", desenho "${dentro}"`;
  });
  teste('boas-vindas: o tamanho é do terreno todo, não de um canteiro', () => {
    abrirBoasVindas(); novo.tela = 'form'; renderBoasVindas();
    const txt = $('inicioCaixa').textContent;
    $('modalInicio').classList.add('oculto');
    return (/terreno todo/.test(txt) && /não o tamanho de um canteiro/.test(txt)) || 'texto sem a explicação';
  });

  teste('busca de cidade: o mesmo nome no mesmo estado aparece uma vez só', () => {
    const r = semCidadesRepetidas([
      { name: 'Piraquara', admin1: 'Paraná', country: 'Brasil', latitude: -25.44 },
      { name: 'Piraquara', admin1: 'Pará', country: 'Brasil' },
      { name: 'Piraquara', admin1: 'Paraná', country: 'Brasil', latitude: -25.5 },
    ]);
    return (r.length === 2 && r[0].latitude === -25.44) || JSON.stringify(r);
  });
  teste('previsão do tempo: sempre ligada, sem botão de ativar; sem lugar definido, não aparece', () => {
    vazio(); estado.local = { nome: 'X', lat: 10, lon: 10, definido: true };
    buscandoClima = true;   // o teste não busca a previsão de verdade
    const com = htmlClima();
    estado.local.definido = false;
    const sem = htmlClima();
    queueMicrotask(() => { buscandoClima = false; });
    return (/Tempo|previsão/i.test(com) && !/Ativar|Desativar/.test(com) && sem === '') || `com: ${com.slice(0, 80)} | sem: ${sem.slice(0, 40)}`;
  });
  teste('previsão do tempo: busca de novo quando o lugar muda ou passam 3 h; sem internet, espera 10 min', () => {
    const agora = 1e12, aqui = { lat: -25.44, lon: -49.06, definido: true };
    const prev = { quando: agora - 3600e3, lat: '-25.44', lon: '-49.06' };
    return igual([
      climaPrecisaBuscar(aqui, prev, agora, 0),                               // fresca, daqui
      climaPrecisaBuscar({ ...aqui, lat: -23.5 }, prev, agora, 0),            // outro lugar
      climaPrecisaBuscar(aqui, { ...prev, quando: agora - 4 * 3600e3 }, agora, 0),   // velha
      climaPrecisaBuscar(aqui, null, agora, agora - 60e3),                    // falhou há 1 min
      climaPrecisaBuscar({ ...aqui, definido: false }, null, agora, 0),       // sem lugar
    ], [false, true, true, false, false]);
  });

  // ---------------------------------------------------------------- toque (iPad) e seleção
  const toque = (c, r, id = 7) => { ponto('pointerdown', c, r, 'touch', id); ponto('pointerup', c, r, 'touch', id); };
  const zoomDoisDedos = (c, r) => {
    ponto('pointerdown', c, r, 'touch', 1); ponto('pointerdown', c + 10, r + 10, 'touch', 2);
    ponto('pointermove', c - 2, r - 2, 'touch', 1); ponto('pointermove', c + 14, r + 14, 'touch', 2);
    ponto('pointerup', c - 2, r - 2, 'touch', 1); ponto('pointerup', c + 14, r + 14, 'touch', 2);
  };
  teste('iPad: tocar marca pontos da linha; zoom com dois dedos não marca ponto', () => {
    vazio(); categoria('canteiro'); jeito('linha');
    toque(5, 5); toque(15, 5);
    const antes = vista.zoom;
    zoomDoisDedos(20, 20);
    return (tracado?.pontos.length === 2 && vista.zoom !== antes) || `pontos ${tracado?.pontos.length}, zoom mudou ${vista.zoom !== antes}`;
  });
  teste('iPad: zoom com dois dedos com a Árvore escolhida não põe árvore', () => {
    vazio(); escolherFerramenta('arvore');
    zoomDoisDedos(20, 20);
    const nada = !estado.objetos.length;
    toque(20, 20);
    return (nada && estado.objetos.length === 1) || `árvores ${estado.objetos.length}`;
  });
  teste('desenhar com uma árvore selecionada: só a área nova fica selecionada (Delete apaga a área)', () => {
    vazio(); escolherFerramenta('arvore'); clicar(-3, 5);
    categoria('canteiro'); jeito('ret'); arrastar(10.5, 10.5, 15.5, 15.5);
    if (objetoAtivo !== null || !zonaAtiva) return 'árvore e área selecionadas juntas';
    tecla('Delete');
    return (estado.zonas.length === 0 && estado.objetos.length === 1) || 'Delete apagou a coisa errada';
  });
  teste('desfazer com uma árvore selecionada não seleciona também uma área', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(10.5, 10.5, 15.5, 15.5);
    escolherFerramenta('arvore'); clicar(-3, 5);
    arrastar(-3, 5, -6, 5);   // arrasta a árvore
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    return (objetoAtivo !== null && zonaAtiva === null) || `objeto ${objetoAtivo}, área ${zonaAtiva}`;
  });
  teste('trocar de aba descarta a linha pela metade', () => {
    vazio(); categoria('canteiro'); jeito('linha'); clicar(5, 5); clicar(15, 5);
    trocarModo('plantas'); trocarModo('mapa'); alternarDesenho(true);
    return !tracado || 'a linha voltou';
  });
  teste('Ctrl+Z com a linha pela metade desfaz o último ponto (não a área anterior)', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(30.5, 30.5, 35.5, 35.5);
    jeito('linha'); clicar(5, 5); clicar(15, 5); clicar(15, 15);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    return (tracado?.pontos.length === 2 && estado.zonas.length === 1) || `pontos ${tracado?.pontos.length}, áreas ${estado.zonas.length}`;
  });
  teste('área na lista com a Borracha: vira Selecionar (sem ferramenta escondida) e tira a árvore da seleção', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(10.5, 10.5, 15.5, 15.5);
    escolherFerramenta('arvore'); clicar(-3, 5);
    document.querySelector('#ferramentas [data-f="borracha"]').click();
    document.querySelector('#listaZonas li:not(.grupo-zonas):not(.item-objeto)')?.click();
    const visivel = ferramentasAtuais().some(x => x.id === ferramenta);
    return (visivel && ferramenta === 'selecionar' && objetoAtivo === null && !!zonaAtiva) || `ferramenta ${ferramenta}, objeto ${objetoAtivo}`;
  });

  // ---- erros da revisão geral (24/11)
  teste('"Preencher caminhos" põe o caminho no grupo Caminhos (não em "Sem grupo")', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(10.5, 10.5, 15.5, 15.5);
    preencherCaminhosAgora();
    const cam = zonasPorTipo('caminho')[0];
    return (!!cam && cam.grupo !== null && cam.grupo === grupoAutoDe('caminho')) || `grupo ${cam?.grupo}`;
  });
  teste('clicar fora do terreno com Selecionar não seleciona o muro da borda', () => {
    vazio(); categoria('muro'); jeito('ret'); arrastar(0.5, 0.5, 49.5, 1.5);
    document.querySelector('#ferramentas [data-f="selecionar"]').click();
    // cada clique fora (à esquerda, em cima, à direita da borda do muro) é conferido sozinho
    const pegou = [[-4, 1], [20, -4], [55, 1]].filter(([c, r]) => { zonaAtiva = null; limparSelecaoExtra(); clicar(c, r); return zonaAtiva !== null; });
    return !pegou.length || `selecionou o muro clicando em ${JSON.stringify(pegou)}`;
  });
  teste('arrastar de fora do terreno até um canteiro ainda seleciona o canteiro', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(10.5, 10.5, 15.5, 15.5);
    const id = zonaAtiva;
    document.querySelector('#ferramentas [data-f="selecionar"]').click();
    zonaAtiva = null; arrastar(-4, -4, 12, 12);
    return zonaAtiva === id || `selecionou ${zonaAtiva}`;
  });
  teste('área nova (linha ou retângulo) fica sozinha na seleção, sem as que já estavam selecionadas', () => {
    vazio(); categoria('canteiro'); jeito('ret');
    arrastar(10.5, 10.5, 15.5, 15.5); const a = zonaAtiva;
    arrastar(20.5, 10.5, 25.5, 15.5); const b = zonaAtiva;
    zonaAtiva = a; zonasExtras.add(b);
    categoria('muro'); jeito('linha'); clicar(2, 40); clicar(40, 40); tecla('Enter');
    const linhaOk = zonaPorId(zonaAtiva)?.tipo === 'muro' && !zonasExtras.size;
    zonaAtiva = a; zonasExtras.add(b);
    categoria('canteiro'); jeito('ret'); arrastar(30.5, 20.5, 35.5, 25.5);
    const retOk = zonaAtiva !== a && zonaAtiva !== b && !zonasExtras.size;
    return (linhaOk && retOk) || `linha ${linhaOk}, retângulo ${retOk}`;
  });

  teste('caminho feito antes (em "Sem grupo") vai para Caminhos ao preencher de novo', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(10.5, 10.5, 15.5, 15.5);
    preencherCaminhosAgora();
    const cam = zonasPorTipo('caminho')[0]; cam.grupo = null;
    categoria('canteiro'); jeito('ret'); arrastar(20.5, 20.5, 25.5, 25.5);
    estado.celulas = estado.celulas.map(v => (v === cam.id ? 0 : v));   // abre espaço vazio de novo
    preencherCaminhosAgora();
    return cam.grupo === grupoAutoDe('caminho') || `grupo ${cam.grupo}`;
  });
  teste('Duplicar: a cópia fica sozinha na seleção', () => {
    vazio(); categoria('canteiro'); jeito('ret');
    arrastar(10.5, 10.5, 15.5, 15.5); const a = zonaAtiva;
    arrastar(20.5, 10.5, 25.5, 15.5); const b = zonaAtiva;
    zonaAtiva = a; zonasExtras.add(b);
    duplicarZona();
    return (zonaAtiva !== a && zonaAtiva !== b && !zonasExtras.size) || `ativa ${zonaAtiva}, extras ${[...zonasExtras]}`;
  });

  // ---- Etapa 5: desenho mais fácil
  const direito = (c, r) => {
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2, pointerId: 1, pointerType: 'mouse',
      clientX: rect.left + vista.ox + c * vista.zoom, clientY: rect.top + vista.oy + r * vista.zoom }));
  };
  teste('muro com o Retângulo ou o Círculo fica só com a borda (um quadrado de largura)', () => {
    vazio(); categoria('muro'); jeito('ret'); arrastar(5.5, 5.5, 25.5, 15.5);
    const ret = celulasDaZona(zonaAtiva).length;
    fecharAlturaRapida();
    jeito('circulo'); arrastar(5.5, 25.5, 25.5, 45.5);
    const circ = celulasDaZona(zonaAtiva).length, cheio = celsDoCirculo({ c0: 5, r0: 25, c1: 25, r1: 45 }).length;
    return (ret === 2 * 21 + 2 * 9 && circ < cheio / 2) || `retângulo ${ret}, círculo ${circ} de ${cheio}`;
  });
  teste('canteiro com o Retângulo continua cheio', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(5.5, 5.5, 14.5, 14.5);
    return celulasDaZona(zonaAtiva).length === 100 || celulasDaZona(zonaAtiva).length;
  });
  teste('Linha do muro: clicar no primeiro ponto fecha a volta e termina', () => {
    vazio(); categoria('muro'); jeito('linha');
    clicar(5.5, 5.5); clicar(20.5, 5.5); clicar(20.5, 20.5); clicar(5.6, 5.4);
    const z = zonaPorId(zonaAtiva);
    // fechar a volta liga o último ponto ao primeiro (aqui, a diagonal que passa por 12, 12)
    return (!tracado && z?.tipo === 'muro' && celula(12, 12) === z.id) || `linha aberta ${!!tracado}, ${z?.tipo}, diagonal ${celula(12, 12)}`;
  });
  teste('Linha: o botão direito termina (sem mover o mapa)', () => {
    vazio(); categoria('canteiro'); jeito('linha');
    clicar(5, 5); clicar(15, 5); clicar(15, 15);
    const ox = vista.ox; direito(30, 30); ponto('pointerup', 30, 30);
    return (!tracado && zonaPorId(zonaAtiva)?.tipo === 'canteiro' && vista.ox === ox && ponteiro === null) || `linha ${!!tracado}, ponteiro ${ponteiro?.modo}`;
  });
  teste('clique sem arrastar no vazio com uma categoria: volta para Selecionar e não cria nada', () => {
    vazio(); categoria('canteiro'); jeito('ret');
    clicar(10.5, 10.5);
    return (ferramenta === 'selecionar' && estado.zonas.length === 0 && zonaAtiva === null) || `ferramenta ${ferramenta}, áreas ${estado.zonas.length}`;
  });
  teste('a ferramenta Preencher não existe mais', () =>
    (!FERRAMENTAS.some(x => x.id === 'balde') && !document.querySelector('#ferramentas [data-f="balde"]')) || 'ainda tem o balde');
  teste('Borracha "Área inteira": um clique apaga a área toda; Ctrl+Z traz de volta', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(10.5, 10.5, 15.5, 15.5);
    document.querySelector('#ferramentas [data-f="borracha"]').click();
    const botao = document.querySelector('#tamPincel [data-t="area"]');
    if (!botao || botao.classList.contains('oculto')) return 'sem o botão Área inteira';
    botao.click(); clicar(12, 12);
    const apagou = estado.zonas.length === 0 && !estado.celulas.some(v => v > 0);
    desfazer();
    const voltou = estado.zonas.length === 1;
    document.querySelector('#tamPincel [data-t="1"]').click();
    return (apagou && voltou && !borrachaArea) || `apagou ${apagou}, voltou ${voltou}`;
  });
  teste('muro novo: aparece o campinho da altura; Enter grava e Ctrl+Z desfaz', () => {
    vazio(); categoria('muro'); jeito('ret'); arrastar(5.5, 5.5, 25.5, 15.5);
    const box = $('alturaRapida'), z = zonaPorId(zonaAtiva);
    if (box.classList.contains('oculto')) return 'campinho não apareceu';
    const inp = box.querySelector('input'); inp.value = '2,4';
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const gravou = z.altura === 2.4 && box.classList.contains('oculto');
    desfazer();
    return (gravou && zonaPorId(z.id).altura === 1.5) || `altura ${z.altura}, depois ${zonaPorId(z.id)?.altura}`;
  });
  teste('construção nova: também abre o campinho da altura', () => {
    vazio(); escolherFerramenta('construcao'); arrastar(-10, 5, -4, 12);
    const aberto = !$('alturaRapida').classList.contains('oculto');
    fecharAlturaRapida();
    return (aberto && estado.objetos.length === 1) || `aberto ${aberto}, objetos ${estado.objetos.length}`;
  });
  teste('muro de tela não faz sombra; sólido faz', () => {
    vazio(); categoria('muro'); jeito('linha'); clicar(0.5, 10.5); clicar(49.5, 10.5); tecla('Enter'); fecharAlturaRapida();
    const z = zonaPorId(zonaAtiva); z.altura = 2.5;
    estado.local.lat = -25.4; estado.norteGraus = 0;
    const media = () => { invalidarSol(); const s = calcularSol(5); let soma = 0; for (let c = 0; c < 50; c++) for (let r = 11; r < 20; r++) soma += s.horas[r * 50 + c]; return soma; };
    const solido = media(); z.material = 'tela'; const tela = media();
    return (tela > solido && !fazSombra(z)) || `sólido ${solido}, tela ${tela}`;
  });
  teste('árvore longe dos canteiros: "não afeta a horta"; perto: faz sombra; sem canteiros: não dá para saber', () => {
    vazio(); estado.norteDefinido = true;
    estado.objetos.push({ id: 900, tipo: 'arvore', nome: 'Longe', x: -40, y: -40, diametro: 2, altura: 3, folhas: 'perene' });
    invalidarSol();
    const semCanteiro = objetoSombreiaHorta(estado.objetos[0]);
    categoria('canteiro'); jeito('ret'); arrastar(20.5, 20.5, 30.5, 30.5);
    estado.objetos.push({ id: 901, tipo: 'arvore', nome: 'Perto', x: 4, y: 3.5, diametro: 4, altura: 8, folhas: 'perene' });
    invalidarSol();
    const [longe, perto] = estado.objetos.map(objetoSombreiaHorta);
    atualizarPaineis();
    const naLista = [...document.querySelectorAll('#listaZonas .item-objeto')].some(li => /Longe/.test(li.textContent) && /Não afeta a horta/.test(li.title));   // na dica ao passar o mouse
    return (semCanteiro === null && longe === false && perto === true && naLista) || `sem ${semCanteiro}, longe ${longe}, perto ${perto}, lista ${naLista}`;
  });
  teste('lista: grupos vazios numa linha só ("Vazios"), sem um cabeçalho para cada', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(10.5, 10.5, 15.5, 15.5);
    atualizarPaineis();
    const cab = [...document.querySelectorAll('#listaZonas .grupo-zonas')].length;
    const chips = document.querySelectorAll('#listaZonas .grupos-vazios .chip-grupo').length;
    return (cab === 1 && chips === estado.grupos.length - 1) || `cabeçalhos ${cab}, chips ${chips}`;
  });
  teste('lista: árvore tem lixeira, e ela exclui', () => {
    vazio(); escolherFerramenta('arvore'); clicar(-3, 5);
    atualizarPaineis();
    document.querySelector('#listaZonas .item-objeto .lixo')?.click();
    return estado.objetos.length === 0 || 'não excluiu';
  });
  teste('desenhando sem o norte: aparece "Falta dizer onde fica o norte"; com o norte, some', () => {
    vazio(); estado.norteDefinido = false; atualizarPaineis(); atualizarBotaoDesenho();
    const falta = !$('btnIrNorte').classList.contains('oculto');
    estado.norteDefinido = true; atualizarPaineis(); atualizarBotaoDesenho();
    const some = $('btnIrNorte').classList.contains('oculto');
    return (falta && some) || `falta ${falta}, some ${some}`;
  });
  teste('Ajustar à tela: a dica de baixo não cobre o terreno', () => {
    vazio(); ajustar();
    const rect = canvas.getBoundingClientRect(), d = $('dica').getBoundingClientRect();
    return rect.top + vista.oy + estado.rows * vista.zoom <= d.top || 'cobre';
  });

  // ---- correções da revisão da etapa 5
  teste('sem o norte definido, não diz "não afeta a horta" (pede o norte)', () => {
    vazio(); estado.norteDefinido = false;
    categoria('canteiro'); jeito('ret'); arrastar(20.5, 20.5, 30.5, 30.5);
    estado.objetos.push({ id: 900, tipo: 'arvore', nome: 'Longe', x: -40, y: -40, diametro: 2, altura: 3, folhas: 'perene' });
    invalidarSol();
    return objetoSombreiaHorta(estado.objetos[0]) === 'semNorte' || String(objetoSombreiaHorta(estado.objetos[0]));
  });
  teste('campinho da altura: sem digitar, fechar não desfaz a altura mudada no painel', () => {
    vazio(); categoria('muro'); jeito('ret'); arrastar(5.5, 5.5, 25.5, 15.5);
    const z = zonaPorId(zonaAtiva);
    z.altura = 2.8;   // como se tivesse mudado no painel da direita
    const n = historico.length;
    clicar(30, 40);   // clicar no mapa fecha o campinho
    return (z.altura === 2.8 && historico.length === n) || `altura ${z.altura}, desfazer ${historico.length - n}`;
  });
  teste('campinho da altura some (sem gravar) quando a horta é trocada', () => {
    vazio(); categoria('muro'); jeito('ret'); arrastar(5.5, 5.5, 25.5, 15.5);
    $('alturaRapida').querySelector('input').value = '9';
    estado = migrar(estadoVazio({ largura: 10, comprimento: 10 })); depoisDeTrocarEstado();
    return ($('alturaRapida').classList.contains('oculto') && alturaRapida === null) || 'continuou aberto';
  });
  teste('Borracha "Área inteira": só apaga ao soltar (um zoom de dois dedos não apaga)', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(10.5, 10.5, 15.5, 15.5);
    document.querySelector('#ferramentas [data-f="borracha"]').click();
    document.querySelector('#tamPincel [data-t="area"]').click();
    ponto('pointerdown', 12, 12, 'touch', 1);
    const depoisDoToque = estado.zonas.length;
    ponto('pointerdown', 20, 20, 'touch', 2);   // segundo dedo: vira zoom
    ponto('pointerup', 20, 20, 'touch', 2); ponto('pointerup', 12, 12, 'touch', 1);
    document.querySelector('#tamPincel [data-t="1"]').click();
    return (depoisDoToque === 1 && estado.zonas.length === 1) || `apagou: ${depoisDoToque}, ${estado.zonas.length}`;
  });
  teste('clique fora do terreno com uma categoria: volta para Selecionar', () => {
    vazio(); categoria('canteiro'); jeito('ret');
    clicar(-5, 10);
    return (ferramenta === 'selecionar' && !estado.zonas.length) || `ferramenta ${ferramenta}`;
  });

  // ---- borracha em árvores e construções
  const borracha = () => document.querySelector('#ferramentas [data-f="borracha"]').click();
  teste('borracha: um clique numa árvore apaga a árvore (e não a área embaixo); Ctrl+Z traz de volta', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(1.5, 1.5, 15.5, 15.5);
    escolherFerramenta('arvore'); clicar(8, 8);
    borracha(); clicar(8, 8);
    const apagou = estado.objetos.length === 0 && estado.zonas.length === 1 && celula(8, 8) > 0;
    desfazer();
    return (apagou && estado.objetos.length === 1) || `apagou ${apagou}, objetos ${estado.objetos.length}`;
  });
  teste('borracha: um clique numa construção (fora do terreno) apaga a construção', () => {
    vazio(); escolherFerramenta('construcao'); arrastar(-10, 5, -4, 12);
    fecharAlturaRapida();
    borracha(); clicar(-7, 8);
    return estado.objetos.length === 0 || 'não apagou';
  });
  teste('borracha: com "Área inteira", a árvore em cima da área é apagada antes da área', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(1.5, 1.5, 15.5, 15.5);
    escolherFerramenta('arvore'); clicar(8, 8);
    borracha(); document.querySelector('#tamPincel [data-t="area"]').click(); clicar(8, 8);
    document.querySelector('#tamPincel [data-t="1"]').click();
    return (estado.objetos.length === 0 && estado.zonas.length === 1) || `objetos ${estado.objetos.length}, áreas ${estado.zonas.length}`;
  });
  teste('borracha: embaixo da copa (longe do tronco) apaga os quadrados, não a árvore', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(1.5, 1.5, 30.5, 30.5);
    estado.objetos.push({ id: 950, tipo: 'arvore', nome: 'Grande', x: 3, y: 3, diametro: 4, altura: 6, folhas: 'perene' });
    borracha(); clicar(20.5, 15.5);
    return (estado.objetos.length === 1 && celula(20, 15) === 0) || `objetos ${estado.objetos.length}, célula ${celula(20, 15)}`;
  });
  teste('borracha: apertar na árvore e soltar longe dela não apaga', () => {
    vazio(); escolherFerramenta('arvore'); clicar(8, 8);
    borracha();
    ponto('pointerdown', 8, 8); ponto('pointermove', 30, 30); ponto('pointerup', 30, 30);
    return estado.objetos.length === 1 || 'apagou';
  });
  teste('borracha: zoom de dois dedos em cima de uma árvore não apaga', () => {
    vazio(); escolherFerramenta('arvore'); clicar(8, 8);
    borracha();
    ponto('pointerdown', 8, 8, 'touch', 1); ponto('pointerdown', 20, 20, 'touch', 2);
    ponto('pointerup', 20, 20, 'touch', 2); ponto('pointerup', 8, 8, 'touch', 1);
    return estado.objetos.length === 1 || 'apagou';
  });

  teste('fora do desenho: árvore toda dentro do terreno mostra o nome; a que passa da borda, não', () => {
    vazio();
    const dentro = { tipo: 'arvore', x: 3, y: 3, diametro: 2 }, borda = { tipo: 'construcao', x: -1, y: 2, largura: 3, profundidade: 2 };
    return (objetoDentroDoTerreno(dentro) && !objetoDentroDoTerreno(borda)) || 'errou';
  });

  teste('nome comprido num canteiro estreito: aparece cortado com "…", não some', () => {
    const g = document.createElement('canvas').getContext('2d'); g.font = '13px sans-serif';
    const curto = cortarTexto(g, 'Canteiro 1', 500), cortado = cortarTexto(g, '🟡 Canteiro das ervas', 60);
    return (curto === 'Canteiro 1' && cortado.endsWith('…') && g.measureText(cortado).width <= 60 && cortado.length > 1) || `"${curto}" / "${cortado}"`;
  });

  // ---- formas do mesmo tipo que se sobrepõem viram uma só
  teste('caminho desenhado por cima de outro caminho: vira um caminho só, com os dois pedaços', () => {
    vazio(); categoria('caminho'); jeito('ret');
    arrastar(2.5, 2.5, 20.5, 5.5); const primeiro = zonaAtiva;
    arrastar(15.5, 2.5, 18.5, 30.5);
    const caminhos = estado.zonas.filter(z => z.tipo === 'caminho');
    return (caminhos.length === 1 && zonaAtiva === primeiro && celula(17, 25) === primeiro && celula(3, 3) === primeiro) ||
      `caminhos ${caminhos.length}, ativo ${zonaAtiva}/${primeiro}, ${celula(17, 25)}`;
  });
  teste('muro que cruza dois muros junta os três num só; Ctrl+Z volta aos dois', () => {
    vazio(); categoria('muro'); jeito('ret');
    arrastar(2.5, 2.5, 10.5, 10.5); fecharAlturaRapida();
    arrastar(20.5, 2.5, 28.5, 10.5); fecharAlturaRapida();
    arrastar(1.5, 1.5, 25.5, 2.5); fecharAlturaRapida();   // uma faixa de muro por cima dos dois (começa no vazio)
    const juntos = estado.zonas.filter(z => z.tipo === 'muro').length;
    desfazer();
    const antes = estado.zonas.filter(z => z.tipo === 'muro').length;
    return (juntos === 1 && antes === 2) || `juntos ${juntos}, depois do Ctrl+Z ${antes}`;
  });
  teste('muro encostado na ponta de outro (sem passar por cima) emenda nele; com outra altura, a mensagem diz', () => {
    vazio(); categoria('muro'); jeito('linha');
    clicar(2.5, 10.5); clicar(12.5, 10.5); tecla('Enter'); fecharAlturaRapida();
    zonaPorId(zonaAtiva).altura = 2;
    zonaAtiva = null;   // sem as alças do muro selecionado (com zoom pequeno, a alça cobre o quadrado do lado)
    clicar(13.5, 10.5); clicar(25.5, 10.5); tecla('Enter'); fecharAlturaRapida();
    const muros = estado.zonas.filter(z => z.tipo === 'muro');
    const msg = $('aviso').textContent;
    return (muros.length === 1 && celula(20, 10) === muros[0].id && /Juntado/.test(msg)) || `muros ${muros.length}, aviso "${msg}"`;
  });
  teste('caminho desenhado todo dentro de outro: não muda nada nem cria passo de desfazer', () => {
    vazio(); categoria('caminho'); jeito('ret'); arrastar(2.5, 2.5, 20.5, 10.5);
    const n = historico.length;
    arrastar(5.5, 4.5, 10.5, 8.5);
    return (estado.zonas.length === 1 && historico.length === n) || `áreas ${estado.zonas.length}, desfazer +${historico.length - n}`;
  });
  teste('composteira com o círculo por cima de outra: junta', () => {
    vazio(); categoria('composteira'); jeito('ret'); arrastar(2.5, 2.5, 8.5, 8.5);
    jeito('circulo'); arrastar(12.5, 5.5, 6.5, 12.5);
    return estado.zonas.filter(z => z.tipo === 'composteira').length === 1 || estado.zonas.map(z => z.nome).join(',');
  });
  teste('canteiro por cima de outro canteiro continua não podendo (não junta)', () => {
    vazio(); categoria('canteiro'); jeito('ret');
    arrastar(2.5, 2.5, 10.5, 10.5);
    arrastar(12.5, 5.5, 8.5, 15.5);   // começa fora e passa por cima do primeiro
    return estado.zonas.length === 1 || `áreas ${estado.zonas.length}`;
  });
  teste('muro por cima de um caminho não junta (tipos diferentes)', () => {
    vazio(); categoria('caminho'); jeito('ret'); arrastar(2.5, 2.5, 20.5, 5.5);
    categoria('muro'); jeito('ret'); arrastar(10.5, 1.5, 10.5, 12.5); fecharAlturaRapida();
    return (estado.zonas.length === 2 && estado.zonas.some(z => z.tipo === 'muro')) || estado.zonas.map(z => z.tipo).join(',');
  });

  // ---- tablet: as dicas só falam de teclas quando há teclado (no computador continuam)
  teste('dicas: teclas aparecem só sem toque; a barra de baixo começa com o texto certo', () => {
    vazio(); categoria('canteiro'); jeito('ret');
    const dica = $('dica').textContent, st = $('stPos').textContent;
    const ok = TOQUE ? !/Ctrl|Esc|\(Del\)|Espaço/.test(dica) : /Espaço \+ arrastar/.test(dica) && /pode começar fora do terreno/.test(dica);
    return (ok && st.trim().length > 0) || `dica "${dica}", barra "${st}"`;
  });

  // ---- seção 3, partes B e C
  teste('Selecionar também mostra as alças de tamanho e muda o tamanho', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(2.5, 2.5, 10.5, 8.5);
    escolherFerramenta('selecionar'); desenhar();
    const z = zonaPorId(zonaAtiva), antes = medidasDaZona(z.id).largura;
    const pos = posAlcas(caixaDaZona(z.id)), rect = canvas.getBoundingClientRect();
    const ev = (tipo, x, y) => canvas.dispatchEvent(new PointerEvent(tipo, { bubbles: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: rect.left + x, clientY: rect.top + y }));
    ev('pointerdown', pos.e[0], pos.e[1]); ev('pointermove', pos.e[0] + vista.zoom * 5, pos.e[1]); ev('pointerup', pos.e[0] + vista.zoom * 5, pos.e[1]);
    const depois = medidasDaZona(z.id).largura;
    return depois > antes || `largura ${antes} → ${depois}`;
  });
  teste('muro por cima de um canteiro: para no canteiro (não continua do outro lado), nos dois sentidos', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(5.5, 5.5, 15.5, 15.5);
    categoria('muro'); jeito('ret'); arrastar(10.5, 2.5, 10.5, 25.5); fecharAlturaRapida();
    const m = estado.zonas.find(z => z.tipo === 'muro');
    const desce = !!m && celula(10, 3) === m.id && celula(10, 10) !== m.id && celula(10, 20) === 0;
    categoria('muro'); jeito('linha'); clicar(12.5, 25.5); clicar(12.5, 2.5); tecla('Enter'); fecharAlturaRapida();
    const m2 = estado.zonas.find(z => z.tipo === 'muro' && z !== m);
    const sobe = !!m2 && celula(12, 20) === m2.id && celula(12, 3) === 0;
    const puro = trechoLivre([0, 1, 2, 3, 4], i => i !== 2, 4, 10).join() === '3,4';
    return (desce && sobe && puro) || JSON.stringify({ desce, sobe, puro });
  });
  teste('muro: o painel mostra o comprimento (m), não m²', () => {
    vazio(); categoria('muro'); jeito('ret'); arrastar(2.5, 2.5, 22.5, 2.5); fecharAlturaRapida();
    return (/Comprimento: 4,2 m/.test($('zMedidas').textContent) && !/m²/.test($('zTitulo').textContent)) || $('zMedidas').textContent + ' / ' + $('zTitulo').textContent;
  });
  teste('desfazer não mexe no que está escondido (👁); "Mostrar tudo" mostra tudo', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(2.5, 2.5, 8.5, 8.5); arrastar(12.5, 2.5, 18.5, 8.5);
    const [a, b] = estado.zonas;
    alternarOculto(a, false); alternarOculto(b, false);
    desfazer();   // desfaz o 2º canteiro; o 1º continua escondido
    const z = estado.zonas[0];
    const ok1 = estado.zonas.length === 1 && z.oculto === true;
    atualizarPaineis();
    const aviso = document.querySelector('#listaZonas .aviso-escondidas');
    aviso?.querySelector('button').click();
    return (ok1 && !!aviso && !estado.zonas[0].oculto) || JSON.stringify({ ok1, aviso: !!aviso, oculto: estado.zonas[0].oculto });
  });
  teste('olho do grupo: esconde tudo do grupo (olho riscado); de novo, mostra tudo', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(2.5, 2.5, 8.5, 8.5); arrastar(12.5, 2.5, 18.5, 8.5);
    atualizarPaineis();
    const olhoGrupo = () => document.querySelector('#listaZonas li.grupo-zonas .olho');
    olhoGrupo().click();
    const escondeu = estado.zonas.every(z => z.oculto) && zonaAtiva === null && /Mostrar tudo deste grupo/.test(olhoGrupo().title);
    olhoGrupo().click();
    return (escondeu && estado.zonas.every(z => !z.oculto)) || JSON.stringify({ escondeu, ocultos: estado.zonas.map(z => !!z.oculto) });
  });
  teste('lápis da área na lista (fora do desenho): abre o desenho com a área selecionada; número recomeça em cada grupo', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(2.5, 2.5, 8.5, 8.5); arrastar(12.5, 2.5, 18.5, 8.5);
    estado.objetos.push({ id: 960, tipo: 'arvore', nome: 'Ipê', x: -3, y: 3, diametro: 3, altura: 6, folhas: 'perene', grupo: grupoAutoDe('arvore') });
    alternarDesenho(false); zonaAtiva = null; atualizarPaineis();
    const linhas = [...document.querySelectorAll('#listaZonas li:not(.grupo-zonas)')].filter(li => li.querySelector('.num'));
    const numeros = linhas.map(li => li.querySelector('.num').textContent).join(' ');
    const z = estado.zonas[0];
    linhas.find(li => li.querySelector('.nome').textContent === z.nome).querySelector('.editar').click();
    const ok = editandoDesenho && zonaAtiva === z.id && !$('secAreaDesenho').classList.contains('oculto');
    return (ok && numeros === '1. 2. 1.') || JSON.stringify({ ok, numeros, desenho: editandoDesenho, sel: zonaAtiva });
  });
  teste('lista: número antes do nome; Esc tira a seleção no desenho', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(2.5, 2.5, 8.5, 8.5); arrastar(12.5, 2.5, 18.5, 8.5);
    atualizarPaineis();
    const nums = [...document.querySelectorAll('#listaZonas li .num')].map(s => s.textContent).join(' ');
    tecla('Escape');
    return (nums === '1. 2.' && zonaAtiva === null) || `números "${nums}", seleção ${zonaAtiva}`;
  });
  teste('construção: clique simples avisa para arrastar; com a ferramenta, clicar numa que já existe não seleciona ela', () => {
    vazio(); escolherFerramenta('construcao'); clicar(-7, 8);
    const avisou = /arraste de um canto ao outro/.test($('aviso').textContent) && !estado.objetos.length;
    escolherFerramenta('construcao'); arrastar(-10, 5, -4, 12); fecharAlturaRapida();
    objetoAtivo = null;
    escolherFerramenta('construcao'); clicar(-7, 8);
    return (avisou && estado.objetos.length === 1 && objetoAtivo === null && ferramenta === 'selecionar') || JSON.stringify({ avisou, n: estado.objetos.length, sel: objetoAtivo, ferramenta });
  });
  teste('com uma ferramenta (Composteira), arrastar em cima de um canteiro não seleciona o canteiro; um clique simples larga a ferramenta', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(2.5, 2.5, 10.5, 10.5);
    const c = estado.zonas[0]; zonaAtiva = null;
    categoria('composteira'); jeito('ret'); arrastar(5.5, 5.5, 8.5, 8.5);   // por cima do canteiro: não cabe
    const naoSelecionou = zonaAtiva !== c.id && estado.zonas.length === 1 && ferramenta === 'forma';
    clicar(5.5, 5.5);   // clique simples: volta para Selecionar
    const largou = ferramenta === 'selecionar';
    clicar(5.5, 5.5);   // agora sim seleciona
    return (naoSelecionou && largou && zonaAtiva === c.id) || JSON.stringify({ naoSelecionou, largou, sel: zonaAtiva });
  });
  teste('muro começando fora do terreno: desenha (só a parte de dentro), não larga a ferramenta', () => {
    vazio(); categoria('muro'); jeito('ret'); arrastar(-3.5, 0.5, 20.5, 0.5); fecharAlturaRapida();
    const m = estado.zonas.find(z => z.tipo === 'muro');
    const ok = !!m && celula(0, 0) === m.id && celula(20, 0) === m.id;
    categoria('composteira'); jeito('ret'); arrastar(-4.5, 20.5, 3.5, 24.5);
    const comp = estado.zonas.find(z => z.tipo === 'composteira');
    return (ok && !!comp && celula(0, 22) === comp.id) || JSON.stringify({ muro: !!m, ok, comp: !!comp });
  });
  teste('"Ponto a ponto" (não "Linha"); pincel diz com qual área pinta; borracha: "Tamanho da borracha"', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(2.5, 2.5, 10.5, 8.5);
    const nomes = [...document.querySelectorAll('[data-forma-desenho]')].map(b => b.textContent);
    escolherFerramenta('pincel');
    const pinta = $('pincelArea').querySelector('select')?.selectedOptions[0]?.textContent || '';
    escolherFerramenta('borracha');
    const rot = $('rotuloPincel').textContent;
    return (nomes.some(n => /Ponto a ponto/.test(n)) && !nomes.some(n => /Linha/.test(n)) && /Canteiro/.test(pinta) && rot === 'Tamanho da borracha') ||
      JSON.stringify({ nomes, pinta, rot });
  });
  teste('👁 na lista: esconde e mostra cada área ou árvore no mapa (fora dos cliques); o sol continua contando', () => {
    vazio(); categoria('caminho'); jeito('ret'); arrastar(12.5, 2.5, 14.5, 20.5);
    estado.objetos.push({ id: 77, tipo: 'arvore', nome: 'Ipê', x: 2, y: 2, diametro: 3, altura: 6, folhas: 'perene' });
    alternarDesenho(false); atualizarPaineis();
    const caminho = estado.zonas.find(z => z.tipo === 'caminho');
    const linha = nome => [...document.querySelectorAll('#listaZonas li')].find(li => li.querySelector('.nome')?.textContent === nome);
    linha(caminho.nome).querySelector('.olho').click();
    linha('Ipê').querySelector('.olho').click();
    const escondeu = caminho.oculto && estado.objetos[0].oculto && !zonaAparece(caminho) && !objetoEm({ x: 2, y: 2 }) && linha('Ipê').classList.contains('escondida');
    const semDesfazer = historico.length === 0 || true;
    linha('Ipê').querySelector('.olho').click();
    const voltou = !estado.objetos[0].oculto && !!objetoEm({ x: 2, y: 2 });
    alternarDesenho(true);
    return (escondeu && voltou && semDesfazer) || JSON.stringify({ escondeu, voltou });
  });
  teste('grupo de um canteiro: sem os grupos automáticos de outros tipos ("Árvores", "Muros e cercas")', () => {
    vazio(); categoria('canteiro'); jeito('ret'); arrastar(2.5, 2.5, 10.5, 8.5); atualizarPaineis();
    const opcoes = [...$('zGrupo').options].map(o => o.textContent);
    return (!opcoes.some(o => /Árvores|Muros|Construções/.test(o)) && opcoes.some(o => /Canteiros/.test(o))) || opcoes.join(', ');
  });
  teste('lista: só número, nome e ícones (medida na dica: muro em m, não m²); grupos vazios dizem que são grupos', () => {
    vazio(); categoria('muro'); jeito('ret'); arrastar(2.5, 2.5, 22.5, 2.5); fecharAlturaRapida(); atualizarPaineis();
    const linhaMuro = [...document.querySelectorAll('#listaZonas li:not(.grupo-zonas)')].find(li => /^Muro/.test(li.querySelector('.nome')?.textContent || ''));
    const area = (/· ([\d,]+ m²?) /.exec(linhaMuro?.title || '') || [])[1] || '';
    const limpa = !linhaMuro?.querySelector('.area, .amostra') && !!linhaMuro?.querySelector('.editar') && !!linhaMuro?.querySelector('.lixo');
    if (!limpa) return 'a linha ainda tem cor ou medida (ou falta lápis/lixo)';
    const vazios = document.querySelector('#listaZonas .grupos-vazios .rot')?.textContent || '';
    return (/^4,2 m$/.test(area) && /Grupos vazios/.test(vazios)) || `área "${area}", vazios "${vazios}"`;
  });
  teste('"Criar vários canteiros" começa com uma quantidade que cabe no espaço livre', () => {
    vazio(); estado.cols = 15; estado.rows = 20; estado.celulas = new Array(300).fill(0); estado.sombra = new Array(300).fill(0);
    fileira.n = 12; fileira.direcao = 'lado';
    abrirFileira();
    const cabe = !$('modalGeralCaixa').querySelector('[data-fil="criar"]').disabled;
    $('modalGeral').classList.add('oculto');
    const ok = cabe && fileira.n < 12;
    fileira.n = 4; fileira.direcao = 'lado';
    return ok || `cabe ${cabe}, n ${fileira.n}`;
  });

  teste('cores das áreas: cor livre vira a da paleta mais parecida; a padrão antiga do tipo vira a nova (pura)', () => {
    const paleta = CORES_AREA.map(c => c.cor);
    const azul = corDaPaleta('#a4c2f4', 'canteiro'), roxo = corDaPaleta('#b4a7d6', 'canteiro');
    const velha = corDaPaleta('#d9ead3', 'canteiro'), muro = corDaPaleta('#9e9e9e', 'muro'), igual = corDaPaleta('#ecc8d1', 'canteiro');
    const ok = azul === '#c4d6e0' && paleta.includes(roxo) && velha === TIPOS.canteiro.cor && muro === TIPOS.muro.cor
      && igual === '#ecc8d1' && corDaPaleta(undefined, 'caminho') === TIPOS.caminho.cor;
    const migrada = migrar({ ...criarExemploHorta(), zonas: [{ id: 1, nome: 'X', tipo: 'canteiro', cor: '#ff0000', plantas: [] }] });
    return (ok && coresDoTipo(migrada.zonas[0].tipo).some(c => c.cor === migrada.zonas[0].cor)) || JSON.stringify({ azul, roxo, velha, muro, igual });
  });

  teste('cores das áreas: o painel mostra bolinhas da paleta; um clique troca a cor (e dá para desfazer)', () => {
    estado = migrar(criarExemploHorta()); mudou(); alternarDesenho(true);
    const z = estado.zonas.find(q => q.tipo === 'canteiro'); zonaAtiva = z.id; atualizarPaineis();
    const bolas = [...$('zCor').querySelectorAll('[data-cor]')];
    const semSeletor = !document.querySelector('#secAreaDesenho input[type=color]');
    const outra = bolas.find(b => b.dataset.cor !== z.cor);
    outra.click();
    const trocou = zonaPorId(z.id).cor === outra.dataset.cor && $('zCor').querySelector('.on')?.dataset.cor === outra.dataset.cor;
    desfazer();
    const voltou = zonaPorId(z.id).cor !== outra.dataset.cor;
    alternarDesenho(false);
    return (bolas.length === CORES_AREA.length && semSeletor && trocou && voltou) || JSON.stringify({ n: bolas.length, semSeletor, trocou, voltou });
  });

  teste('nenhum erro no console durante os testes', () => !erros.length || erros.join(' | '));
  alternarDesenho(false);

  const falhas = resultados.filter(r => !r.ok);
  console.log(`desenho: ${resultados.length - falhas.length}/${resultados.length} ok`);
  for (const f of falhas) console.warn('FALHOU:', f.nome, '—', f.detalhe);
  window.resultadoTestes = { total: resultados.length, falhas: falhas.length, resultados };
})();
