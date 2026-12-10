'use strict';
// =====================================================================
//  Testes do Começo (seção 1): boas-vindas, "+ Nova horta", Minhas hortas,
//  desenho guiado (canteiros → árvores → construções → norte) e o menu ☰. Unitários + integrados.
//
//  Como rodar: abra o app numa aba SEPARADA (http://localhost:8080/) e, no console:
//    const s = document.createElement('script'); s.src = 'testes/inicio.test.js'; document.body.append(s);
//  O resultado aparece no console e em window.resultadoTestes.
//  Nada é gravado no navegador: salvar(), a lista de hortas e o localStorage ficam na memória.
// =====================================================================
(async () => {
  const erros = [];
  window.addEventListener('error', ev => erros.push(ev.message));
  const copia = v => JSON.parse(JSON.stringify(v));
  const espera = ms => new Promise(r => setTimeout(r, ms));

  // ---- nada de verdade: a horta, a lista de hortas, downloads e perguntas ficam na memória
  const setOrig = Storage.prototype.setItem, removeOrig = Storage.prototype.removeItem;
  Storage.prototype.setItem = function () {}; Storage.prototype.removeItem = function () {};
  window.salvar = () => {};
  let lista = [], cheio = false, baixados = [], resposta = true;
  window.lerProjetos = () => copia(lista);
  window.gravarProjetos = l => { if (cheio) return false; lista = copia(l); return true; };
  window.baixar = (blob, nome) => baixados.push(nome);
  const perguntarOrig = perguntar;
  window.perguntar = async ({ campo }) => (campo ? resposta : resposta === true);
  const avisos = []; window.avisar = m => avisos.push(m);
  // como se ninguém tivesse entrado com Google (neste navegador pode haver uma conta de verdade)
  const usuarioOrig = nuvem.usuario, outrasOrig = nuvem.outras;
  nuvem.usuario = null; nuvem.outras = []; renderNuvem();

  const resultados = [];
  const teste = async (nome, fn) => {
    try { const ok = await fn(); resultados.push({ nome, ok: ok === true, detalhe: ok === true ? '' : String(ok) }); }
    catch (e) { resultados.push({ nome, ok: false, detalhe: 'erro: ' + e.message }); }
  };
  const fecharTudo = () => document.querySelectorAll('.modal').forEach(m => m.classList.add('oculto'));
  // uma horta inventada, aberta, com a lista vazia
  function comecar(nome = 'Horta de casa', zonas = true) {
    fecharTudo();
    lista = []; cheio = false; baixados = []; resposta = true; avisos.length = 0;
    const e = migrar(zonas ? criarExemploHorta() : estadoVazio({ largura: 6, comprimento: 5 }));
    e.nome = nome;
    trocarDeProjeto(e);
  }
  const bv = sel => $('inicioCaixa').querySelector(sel);
  const digitar = (campo, v) => { const i = bv(`[data-bv-campo="${campo}"]`); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); };

  // ---------------------------------------------------------------- unitários
  await teste('listaDeHortas: a aberta primeiro, depois as guardadas e as compartilhadas que não estão aqui', () => {
    const atual = { nome: 'A', nuvemId: 'n1', zonas: [] };
    const guardadas = [{ id: 'p1', nome: 'B', estado: { nuvemId: 'n2' } }, { id: 'p2', nome: 'C', estado: {} }];
    const outras = [{ id: 'n1', nome: 'A' }, { id: 'n2', nome: 'B' }, { id: 'n3', nome: 'D', donoEmail: 'x@y' }];
    const r = listaDeHortas(atual, guardadas, outras).map(h => `${h.tipo}:${h.nome}`).join(',');
    return r === 'aberta:A,guardada:B,guardada:C,compartilhada:D' || r;
  });
  await teste('cidadeUF: "Piraquara, Paraná" e "Piraquara, PR" ficam iguais ("Piraquara - PR")', () => {
    const r = [cidadeUF('Piraquara, Paraná'), cidadeUF('Piraquara, PR'), cidadeUF('São José dos Pinhais, Paraná'), cidadeUF('Lisboa, Lisboa'), cidadeUF('Curitiba'), cidadeUF('Embu-Guaçu, São Paulo'), cidadeUF('Piraquara - PR')];
    return r.join('|') === 'Piraquara - PR|Piraquara - PR|São José dos Pinhais - PR|Lisboa - Lisboa|Curitiba|Embu-Guaçu - SP|Piraquara - PR' || r.join('|');
  });
  await teste('nomeDoLugar (BigDataCloud): "Piraquara, PR" no Brasil (o município, não a região metropolitana); fora, o nome da região; sem cidade, vazio', () => {
    const piraquara = { city: 'Região Metropolitana de Curitiba', locality: 'Piraquara', countryCode: 'BR', principalSubdivision: 'Paraná', principalSubdivisionCode: 'BR-PR',
      localityInfo: { administrative: [{ adminLevel: 2, name: 'Brasil' }, { adminLevel: 4, name: 'Paraná' }, { adminLevel: 8, name: 'Piraquara' }] } };
    const r = [nomeDoLugar(piraquara),
      nomeDoLugar({ city: '', locality: 'Lisboa', principalSubdivision: 'Lisboa', principalSubdivisionCode: 'PT-11' }), nomeDoLugar({}), nomeDoLugar(null)];
    return r.join('|') === 'Piraquara, PR|Lisboa, Lisboa||' || r.join('|');
  });
  await teste('lugarDaHorta: cidade - UF, só coordenadas, ou "lugar não definido"', () => {
    const r = [lugarDaHorta({ local: { nome: 'Piraquara, Paraná', lat: -25.4, lon: -49, definido: true } }),
      lugarDaHorta({ local: { nome: '', lat: -25.44, lon: -49.06, definido: true } }), lugarDaHorta({ local: { nome: '', lat: -23.55, lon: -46.63, definido: false } })];
    return r.join('|') === 'Piraquara - PR|-25,44, -49,06|lugar não definido' || r.join('|');
  });
  await teste('localização pelo GPS: o nome da cidade aparece sozinho, também no campo da cidade (busca reversa de mentira)', async () => {
    comecar('Casa');
    const fetchOrig = window.fetch, geoOrig = navigator.geolocation;
    window.fetch = async () => ({ ok: true, json: async () => ({ city: 'Piraquara', principalSubdivisionCode: 'BR-PR' }) });
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: ok => ok({ coords: { latitude: -25.44, longitude: -49.06 } }) } });
    try {
      $('btnNovaHorta').click();
      digitar('nome', 'GPS');
      bv('[data-bv="gps"]').click();
      await espera(30);
      const nome = novo.local?.nome, mostra = /Piraquara - PR/.test($('inicioCaixa').textContent);
      const campo = bv('[data-bv-campo="busca"]').value;
      return (nome === 'Piraquara, PR' && mostra && campo === 'Piraquara - PR') || `nome "${nome}", mostra ${mostra}, campo "${campo}"`;
    } finally {
      window.fetch = fetchOrig;
      Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geoOrig });
      fecharTudo();
    }
  });
  await teste('coordenadas digitadas e "Criar" logo em seguida: espera o nome da cidade chegar', async () => {
    comecar('Casa');
    const fetchOrig = window.fetch;
    window.fetch = async () => { await espera(150); return { ok: true, json: async () => ({ locality: 'Piraquara', principalSubdivisionCode: 'BR-PR' }) }; };
    try {
      $('btnNovaHorta').click();
      digitar('nome', 'Digitada');
      digitar('lat', '-25.44'); digitar('lon', '-49.06');
     
      await criarHortaNova();
      return (estado.nome === 'Digitada' && estado.local.nome === 'Piraquara, PR') || `lugar "${estado.local.nome}"`;
    } finally { window.fetch = fetchOrig; fecharTudo(); }
  });
  await teste('lugar depois das boas-vindas: a caixa "Onde fica a horta?"; Cancelar não muda nada', () => {
    comecar('Casa', false);
    estado.local = { nome: '', lat: -23.55, lon: -46.63, definido: false };
    abrirLugar();
    const aberta = !$('modalInicio').classList.contains('oculto'), semBarra = !$('inicioCaixa').querySelector('.passos-barra');
    const temBusca = !!bv('[data-bv-campo="busca"]'), salvarTravado = bv('[data-bv="salvar-lugar"]').disabled;
    bv('[data-bv="cancelar"]').click();
    const fechou = $('modalInicio').classList.contains('oculto');
    return (aberta && semBarra && temBusca && salvarTravado && fechou && estado.local.definido === false) || JSON.stringify({ aberta, semBarra, temBusca, salvarTravado, fechou });
  });
  await teste('lugar depois das boas-vindas: escolher a cidade e salvar muda o lugar (e dá para desfazer)', async () => {
    comecar('Casa', false);
    estado.local = { nome: '', lat: -23.55, lon: -46.63, definido: false };
    abrirLugar();
    novo.resultados = [{ name: 'Piraquara', admin1: 'Paraná', latitude: -25.442, longitude: -49.063, country: 'Brasil' }]; renderBoasVindas();
    bv('[data-bv="escolher"]').click();
    await salvarLugar();
    const ok = estado.local.definido && estado.local.nome === 'Piraquara, Paraná' && $('modalInicio').classList.contains('oculto');
    desfazer();
    return (ok && estado.local.definido === false) || `lugar ${JSON.stringify(estado.local)}`;
  });
  await teste('Minhas hortas: o lugar da horta aberta é um botão que abre a caixa do lugar', () => {
    comecar('Casa', false);
    atualizarArquivo();
    const b = $('minhasHortas').querySelector('li.atual [data-horta="lugar"]');
    b?.click();
    const abriu = !$('modalInicio').classList.contains('oculto') && !!bv('[data-bv="salvar-lugar"]');
    fecharTudo();
    return (!!b && abriu) || `botão ${!!b}, abriu ${abriu}`;
  });
  await teste('Minhas hortas: nome, cidade - UF e "aberta por último: dd/mm/aa"', () => {
    comecar('Casa');
    const g = migrar(estadoVazio({ nome: 'Praia', local: { nome: 'Piraquara, Paraná', lat: -25.4, lon: -49, definido: true } }));
    lista = [{ id: 'p1', nome: 'Praia', data: '2026-02-12', areas: 0, estado: g }];
    atualizarArquivo();
    const linhas = $('minhasHortas').querySelectorAll('li')[1].querySelector('.nota').innerHTML.split('<br>');
    return linhas.join('|') === 'Piraquara - PR|aberta por último: 12/02/26' || linhas.join('|');
  });

  // ---------------------------------------------------------------- Minhas hortas
  await teste('horta sem canteiros não some ao criar outra (fica em Minhas hortas)', () => {
    comecar('Horta vazia', false);
    $('btnNovaHorta').click();
    digitar('nome', 'Horta da praia');
    bv('[data-bv="criar"]').click();
    return (estado.nome === 'Horta da praia' && lista.length === 1 && lista[0].nome === 'Horta vazia') || `aberta ${estado.nome}, lista ${lista.map(p => p.nome)}`;
  });
  await teste('sem limite de 10: a 12ª horta guardada não apaga a mais antiga', () => {
    comecar('H0');
    for (let i = 1; i <= 12; i++) { guardarProjetoAtual(); estado.nome = 'H' + i; }
    return (lista.length === 12 && lista.at(-1).nome === 'H0') || `${lista.length} guardadas, última ${lista.at(-1)?.nome}`;
  });
  await teste('a horta em branco de antes das boas-vindas não vai para a lista', () => {
    comecar();
    trocarDeProjeto(migrar({ ...estadoVazio(), provisoria: true }));
    const ok = guardarProjetoAtual();
    return (ok && lista.length === 0) || `ok ${ok}, lista ${lista.length}`;
  });
  await teste('sem espaço no navegador: avisa e não troca de horta', () => {
    comecar('Fica');
    lista = [{ id: 'p1', nome: 'Outra', data: hojeISO(), areas: 0, estado: migrar(estadoVazio({ nome: 'Outra' })) }];
    cheio = true;
    abrirProjetoGuardado('p1');
    return (estado.nome === 'Fica' && /espaço/.test(avisos.at(-1) || '')) || `aberta ${estado.nome}, aviso "${avisos.at(-1)}"`;
  });
  await teste('Abrir uma guardada: troca sem perguntar e a aberta vai para a lista', () => {
    comecar('Casa');
    lista = [{ id: 'p1', nome: 'Praia', data: hojeISO(), areas: 0, estado: migrar(estadoVazio({ nome: 'Praia' })) }];
    resposta = false;   // se perguntasse, a resposta seria "não"
    atualizarArquivo();
    $('minhasHortas').querySelector('[data-horta="abrir"][data-id="p1"]').click();
    return (estado.nome === 'Praia' && lista.map(p => p.nome).join() === 'Casa') || `aberta ${estado.nome}, lista ${lista.map(p => p.nome)}`;
  });
  await teste('Minhas hortas mostra a aberta em verde, sem botão Abrir; o alto do menu tem o nome dela', () => {
    comecar('Casa');
    lista = [{ id: 'p1', nome: 'Praia', data: hojeISO(), areas: 0, estado: migrar(estadoVazio({ nome: 'Praia' })) }];
    atualizarArquivo();
    const li = [...$('minhasHortas').querySelectorAll('li')];
    return (li.length === 2 && li[0].classList.contains('atual') && /Casa/.test(li[0].textContent) && !li[0].querySelector('[data-horta="abrir"]') &&
      $('menuNome').textContent === 'Casa') || `${li.map(l => l.textContent.trim().slice(0, 30))} / menu "${$('menuNome').textContent}"`;
  });
  await teste('Renomear: a aberta e uma guardada', async () => {
    comecar('Casa');
    lista = [{ id: 'p1', nome: 'Praia', data: hojeISO(), areas: 0, estado: migrar(estadoVazio({ nome: 'Praia' })) }];
    resposta = 'Quintal'; await renomearHorta('');
    resposta = 'Sítio'; await renomearHorta('p1');
    return (estado.nome === 'Quintal' && lista[0].nome === 'Sítio' && lista[0].estado.nome === 'Sítio') || `${estado.nome} / ${lista[0].nome}`;
  });
  await teste('Apagar uma guardada pergunta antes; "não" não apaga, "sim" apaga', async () => {
    comecar('Casa');
    lista = [{ id: 'p1', nome: 'Praia', data: hojeISO(), areas: 0, estado: migrar(estadoVazio({ nome: 'Praia' })) }];
    resposta = false; await apagarHorta('p1'); const ficou = lista.length;
    resposta = true; await apagarHorta('p1');
    return (ficou === 1 && lista.length === 0 && estado.nome === 'Casa') || `ficou ${ficou}, depois ${lista.length}`;
  });
  await teste('Apagar: o botão "Baixar uma cópia antes" baixa aquela horta', async () => {
    comecar('Casa');
    lista = [{ id: 'p1', nome: 'Praia', data: hojeISO(), areas: 0, estado: migrar(estadoVazio({ nome: 'Praia' })) }];
    document.body.insertAdjacentHTML('beforeend', '<button id="tBaixar" data-baixar-horta="p1"></button>');
    $('tBaixar').click(); $('tBaixar').remove();
    return baixados.join() === 'praia.json' || baixados.join();
  });
  await teste('Apagar a aberta: abre a guardada mais recente', async () => {
    comecar('Casa');
    lista = [{ id: 'p1', nome: 'Praia', data: hojeISO(), areas: 0, estado: migrar(estadoVazio({ nome: 'Praia' })) }];
    await apagarHorta('');
    return (estado.nome === 'Praia' && lista.length === 0) || `aberta ${estado.nome}, lista ${lista.length}`;
  });
  await teste('Apagar a última: volta às boas-vindas, sem Cancelar', async () => {
    comecar('Casa');
    await apagarHorta('');
    const aberto = !$('modalInicio').classList.contains('oculto');
    const ok = aberto && estado.provisoria && !bv('[data-bv="cancelar"]') && !!bv('[data-bv="comecar"]');
    fecharTudo();
    return ok || `modal ${aberto}, provisória ${estado.provisoria}`;
  });
  await teste('Abrir uma cópia: entra como horta a mais (a aberta fica guardada)', () => {
    comecar('Casa');
    abrirCopia(copia(migrar(estadoVazio({ nome: 'Da cópia' }))));
    return (estado.nome === 'Da cópia' && lista.map(p => p.nome).join() === 'Casa') || `aberta ${estado.nome}, lista ${lista.map(p => p.nome)}`;
  });

  // ---------------------------------------------------------------- + Nova horta
  await teste('+ Nova horta: vai direto ao nome, com Cancelar; cancelar volta para a mesma horta', () => {
    comecar('Casa');
    $('btnNovaHorta').click();
    const noNome = !!bv('[data-bv-campo="nome"]'), temCancelar = !!bv('[data-bv="cancelar"]');
    bv('[data-bv="cancelar"]').click();
    const fechou = $('modalInicio').classList.contains('oculto');
    return (noNome && temCancelar && fechou && estado.nome === 'Casa' && lista.length === 0) || JSON.stringify({ noNome, temCancelar, fechou, nome: estado.nome });
  });
  await teste('Esc também cancela a horta nova', () => {
    comecar('Casa');
    $('btnNovaHorta').click();
    bv('[data-bv-campo="nome"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return $('modalInicio').classList.contains('oculto') || 'continuou aberta';
  });
  await teste('o nome começa vazio e "Continuar: desenhar a horta" só libera com um nome', () => {
    comecar('Casa');
    $('btnNovaHorta').click();
    const vazio = bv('[data-bv-campo="nome"]').value === '', travado = bv('[data-bv="criar"]').disabled;
    digitar('nome', 'Horta nova');
    const liberou = !bv('[data-bv="criar"]').disabled;
    fecharTudo();
    return (vazio && travado && liberou) || JSON.stringify({ vazio, travado, liberou });
  });
  await teste('Sua horta: nome, lugar, tamanho e quem come numa tela só; o desenho do terreno acompanha as medidas', () => {
    comecar('Casa');
    $('btnNovaHorta').click();
    const blocos = [...$('inicioCaixa').querySelectorAll('.bv-bloco h3')].map(h => h.textContent).join('|');
    const antes = bv('.bv-terreno .ret').style.width;
    digitar('largura', '20');
    const depois = bv('.bv-terreno .ret').style.width, area = bv('.bv-area').textContent;
    const explicacoes = $('inicioCaixa').querySelectorAll('.objetivo span').length === 4;
    fecharTudo();
    return (blocos === 'Nome|Onde fica|Tamanho do terreno todo|Quem vai comer da horta' && antes !== depois && /200/.test(area) && explicacoes) ||
      JSON.stringify({ blocos, antes, depois, area, explicacoes });
  });
  await teste('Sua horta: escolher o objetivo depois de digitar as pessoas não perde nada', () => {
    comecar('Casa');
    $('btnNovaHorta').click();
    const p = bv('[data-bv-pessoas]'); p.value = '5'; p.dispatchEvent(new Event('input', { bubbles: true }));
    const r = bv('[data-bv-objetivo][value="conservar"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));
    const ok = novo.pessoas === 5 && novo.objetivo === 'conservar' && bv('[data-bv-pessoas]').value === '5';
    fecharTudo();
    return ok || JSON.stringify({ pessoas: novo.pessoas, objetivo: novo.objetivo });
  });
  // eventos do ponteiro no mapa (coluna, linha)
  const ponto = (tipo, c, r) => { const rect = canvas.getBoundingClientRect(); canvas.dispatchEvent(new PointerEvent(tipo, { bubbles: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: rect.left + vista.ox + c * vista.zoom, clientY: rect.top + vista.oy + r * vista.zoom })); };
  const arrastar = (c0, r0, c1, r1) => { ponto('pointerdown', c0, r0); ponto('pointermove', c1, r1); ponto('pointerup', c1, r1); };
  const clicar = (c, r) => { ponto('pointerdown', c, r); ponto('pointerup', c, r); };
  const guia = a => $('guiaDesenho').querySelector(`[data-guia="${a}"]`);
  const visivel = el => !!el && getComputedStyle(el).display !== 'none';
  const ferramentasVisiveis = () => [...document.querySelectorAll('#ferramentas button')].filter(visivel).map(b => b.dataset.tipo || b.dataset.f);
  // clica e arrasta na bússola do canto do mapa, na direção (dx, dy)
  function naBussola(dx, dy) {
    desenhar();
    const rect = canvas.getBoundingClientRect(), b = bussolaMapa;
    const ev = (tipo, k) => canvas.dispatchEvent(new PointerEvent(tipo, { bubbles: true, button: 0, pointerId: 3, pointerType: 'mouse',
      clientX: rect.left + b.cx + dx * k, clientY: rect.top + b.cy + dy * k }));
    ev('pointerdown', 10); ev('pointermove', 30); ev('pointerup', 30);
  }
  function hortaGuiada() {
    comecar('Casa');
    $('btnNovaHorta').click();
    digitar('nome', 'Guiada');
    bv('[data-bv="criar"]').click();
  }

  // ---------------------------------------------------------------- desenho guiado
  const barra = a => $('barraGuia').querySelector(`[data-guia="${a}"]`);
  await teste('horta criada: o guia começa nos muros (só Muro), com a barra em cima do mapa: "Passo 1 de 6" e "Não tenho muro ›"', () => {
    hortaGuiada();
    const corpo = document.body.className, ferr = ferramentasVisiveis().join();
    const txt = $('barraGuia').textContent, aparece = visivel($('barraGuia'));
    const ok = /guia-muros/.test(corpo) && ferr === 'muro' && aparece && /Passo 1 de 6/.test(txt) && /Não tenho muro/.test(txt);
    arrastar(0.5, 0.5, 20.5, 0.5); fecharAlturaRapida();   // um muro: o botão vira "Próximo ›"
    const proximo = !!barra('proximo');
    barra('proximo').click();
    return (ok && proximo && /guia-canteiros/.test(document.body.className)) || JSON.stringify({ corpo, ferr, aparece, txt, proximo });
  });
  await teste('guia: muros (pulado), canteiros: só a ferramenta Canteiro; "Próximo" só depois de um canteiro; composteira com "Não tenho composteira"', () => {
    hortaGuiada();
    barra('pular').click();   // não tenho muro
    const corpo = document.body.className, ferr = ferramentasVisiveis().join(), travado = guia('proximo').disabled && !barra('proximo');
    const jeitos = visivel($('secFerramentas')) && !$('linhaForma').classList.contains('oculto') && !!$('linhaForma').querySelector('[data-forma-desenho="circulo"]');
    const escondidos = !visivel(document.querySelector('.sec-zonas')) && !visivel($('secNorte')) && !$('secTerreno').offsetParent;
    arrastar(3.5, 3.5, 12.5, 8.5);
    const liberou = !guia('proximo').disabled && !!barra('proximo');
    barra('proximo').click();
    const comp = /guia-composteiras/.test(document.body.className) && ferramentasVisiveis().join() === 'composteira' && /Não tenho composteira/.test($('barraGuia').textContent);
    return (/guia-canteiros/.test(corpo) && ferr === 'canteiro' && jeitos && travado && liberou && escondidos && editandoDesenho && comp) ||
      JSON.stringify({ corpo, ferr, jeitos, travado, liberou, escondidos, comp });
  });
  await teste('guia começado antes dos passos novos: continua no mesmo passo (árvores continua árvores)', () => {
    const e = { inicio: { guia: { etapa: 1, pulados: [] } } };
    migrarGuia(e);
    const outro = migrarGuia({ inicio: { guia: { etapa: 1, pulados: [], v: 2 } } });
    return (ETAPAS_GUIA[e.inicio.guia.etapa].id === 'arvores' && e.inicio.guia.v === 2 && outro.inicio.guia.etapa === 1) || JSON.stringify(e.inicio.guia);
  });
  await teste('desenho guiado: árvores (a ferramenta continua depois de pôr uma), construções com "não tenho", norte e "Pronto"', () => {
    hortaGuiada();
    guia('pular').click(); arrastar(3.5, 3.5, 12.5, 8.5); guia('proximo').click(); guia('pular').click();
    const arv = ferramentasVisiveis().join();
    clicar(20.5, 20.5);
    const continua = ferramenta === 'arvore' && estado.objetos.length === 1;
    guia('proximo').click();
    const cons = ferramentasVisiveis().join();
    guia('pular').click();
    desenhar();
    const W = canvas.getBoundingClientRect().width;
    const noNorte = /guia-norte/.test(document.body.className) && !visivel($('secNorte'))   // o norte é na bússola do mapa…
      && bussolaMapa.r > 42 && Math.abs(bussolaMapa.cx - W / 2) < 2;                         // …grande, no centro
    naBussola(1, 0);   // arrasta a agulha para a direita
    desenhar();
    const salvou = avisos.some(m => /Norte salvo: à direita/.test(m)) && bussolaMapa.r <= 42;   // ao soltar: avisa e a bússola volta ao canto
    guia('pronto').click();
    const fim = !estado.inicio.guia && !editandoDesenho && $('guiaDesenho').innerHTML === '';
    return (arv === 'arvore' && continua && cons === 'construcao' && noNorte && salvou && estado.norteGraus === 90 && fim) ||
      JSON.stringify({ arv, continua, cons, noNorte, salvou, graus: estado.norteGraus, fim });
  });
  await teste('desenho guiado: sair do desenho no meio mostra "Continuar desenhando"; hortas antigas não têm guia', () => {
    hortaGuiada();
    alternarDesenho(false); atualizarPaineis();
    const continuar = !!guia('continuar');
    guia('continuar').click();
    const voltou = editandoDesenho && /guia-muros/.test(document.body.className);
    alternarDesenho(false);
    comecar('Antiga');
    const antiga = !estado.inicio?.guia && $('guiaDesenho').innerHTML === '';
    return (continuar && voltou && antiga) || JSON.stringify({ continuar, voltou, antiga });
  });
  await teste('desenho guiado (revisão): não dá para pular adiante pela lista; Ctrl+Z depois de "Pronto" não traz o guia de volta', () => {
    hortaGuiada();
    const adiante = [...$('guiaDesenho').querySelectorAll('[data-guia="ir"]')].slice(1).every(b => b.disabled);
    guia('pular').click(); arrastar(3.5, 3.5, 12.5, 8.5);
    guia('proximo').click(); guia('pular').click(); guia('pular').click(); guia('pular').click(); guia('pronto').click();
    desfazer();
    const voltou = !!estado.inicio?.guia;
    return (adiante && !voltou && estado.zonas.length === 0) || JSON.stringify({ adiante, voltou, zonas: estado.zonas.length });   // o Ctrl+Z desfaz o canteiro, não o guia
  });
  await teste('desenho guiado: clique simples numa árvore que já existe mostra ela (não põe outra); clique num canteiro mostra o canteiro; atalhos só da ferramenta do passo', () => {
    hortaGuiada();
    guia('pular').click(); arrastar(3.5, 3.5, 12.5, 8.5); guia('proximo').click(); guia('pular').click();
    clicar(20.5, 20.5); clicar(20.5, 20.5);
    const o = estado.objetos[0], uma = estado.objetos.length === 1 && objetoAtivo === o.id;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    const continua = ferramenta === 'arvore';
    irParaEtapa(1); clicar(5.5, 5.5);   // passo dos canteiros: clicar no canteiro mostra ele
    const canteiro = zonaAtiva === estado.zonas[0].id && ferramenta === 'forma' && estado.zonas.length === 1;
    return (uma && continua && canteiro) || JSON.stringify({ objetos: estado.objetos.length, ferramenta, canteiro, sel: zonaAtiva });
  });
  await teste('bússola do canto: sem o norte não aparece; com o norte, arrastar para a esquerda = norte à esquerda; com ☀️ Sol e sombra também; Ctrl+Z volta', () => {
    comecar('Casa', false);
    estado.norteDefinido = false; alternarDesenho(true); desenhar();
    if (bussolaMapa) return 'a bússola "?" ainda aparece no canto sem o norte';
    estado.norteDefinido = true; estado.norteGraus = 0;
    naBussola(-1, 0);
    const desenho = estado.norteDefinido && estado.norteGraus === 270;
    alternarDesenho(false); ligarSol(true); ajustar();
    naBussola(0, 1);   // com o filtro ☀️ Sol e sombra, a bússola do mapa também gira
    const sol = estado.norteGraus === 180;
    desfazer();
    const volta = estado.norteGraus === 270;
    ligarSol(false);
    return (desenho && sol && volta) || JSON.stringify({ desenho, sol, volta, graus: estado.norteGraus });
  });
  await teste('bússola do celular: apagar o número não muda o norte', () => {
    comecar('Casa', false);
    estado.norteDefinido = false; ligarSol(true); atualizarPaineis();
    const c = $('sBussolaCel'); c.value = ''; c.dispatchEvent(new Event('change', { bubbles: true }));
    const nada = !estado.norteDefinido;
    c.value = '90'; c.dispatchEvent(new Event('change', { bubbles: true }));
    const ok = nada && estado.norteDefinido && estado.norteGraus === 270 && c.value === '';
    ligarSol(false);
    return ok || JSON.stringify({ nada, norte: estado.norteGraus, campo: c.value });
  });
  await teste('"Pular por agora" do norte (no quadro do norte): fica marcado e o aviso do desenho some', () => {
    comecar('Casa', false);
    estado.local.definido = true; estado.norteDefinido = false; estado.inicio = { passos: true };
    alternarDesenho(true); atualizarPaineis();
    $('btnPularNorte').click();
    const ok = estado.inicio.semNorte && $('btnIrNorte').classList.contains('oculto') && $('btnPularNorte').classList.contains('oculto');
    alternarDesenho(false);
    return ok || `semNorte ${estado.inicio.semNorte}, botão ${!$('btnIrNorte').classList.contains('oculto')}`;
  });
  await teste('menu: sem "Restaurar exemplo", "Começar do zero" e "projeto"; com a explicação de entrar com Google', () => {
    const menu = $('menuLateral').textContent;
    return (!$('btnExemplo') && !$('btnZerar') && !/projeto/i.test(menu) && /não precisa entrar/.test(menu)) || 'texto do menu: ' + menu.slice(0, 200);
  });
  await teste('no computador, as dicas do começo não dizem "toque"', () => {
    if (TOQUE) return true;
    comecar('Casa', false);
    alternarDesenho(true);
    const t = $('notaDesenho').textContent + $('listaZonas')?.textContent;
    alternarDesenho(false);
    return !/\btoque\b/i.test(t) || t;
  });

  // ---------------------------------------------------------------- aparelho novo: "Já uso o app"
  await teste('boas-vindas: "Já uso o app: entrar com Google"; depois de entrar, as compartilhadas aparecem para abrir, com "Trocar de conta"', () => {
    comecar();
    trocarDeProjeto(migrar({ ...estadoVazio(), provisoria: true }));
    abrirBoasVindas();
    const botao = !!bv('[data-bv="entrar"]');
    nuvem.usuario = { email: 'eu@exemplo.com', uid: 'u1' };
    nuvem.outras = [{ id: 'n9', nome: 'Horta da Ana', donoEmail: 'ana@exemplo.com' }];
    atualizarArquivo();   // o que roda quando a lista chega
    const abrir = bv('[data-horta="abrir"][data-tipo="compartilhada"][data-id="n9"]');
    const trocar = bv('[data-bv="entrar"]');
    const ok = botao && !!trocar && /Trocar de conta/.test(trocar.textContent) && !!abrir && /Horta da Ana/.test($('inicioCaixa').textContent);
    nuvem.usuario = null; nuvem.outras = []; fecharTudo();
    return ok || JSON.stringify({ botao, abrir: !!abrir });
  });

  // ---------------------------------------------------------------- achados da revisão
  await teste('horta em branco em que a pessoa já desenhou (ex.: convite que falhou) passa a valer e vai para a lista', () => {
    comecar();
    const e = migrar({ ...estadoVazio({ nome: 'Desenhada' }), provisoria: true });
    e.zonas = [{ id: 1, nome: 'Canteiro 1', tipo: 'canteiro' }];
    trocarDeProjeto(e);
    const branco = emBranco(estado), ok = guardarProjetoAtual();
    $('btnNovaHorta').click();
    const comCancelar = !!bv('[data-bv="cancelar"]');
    fecharTudo();
    return (!branco && ok && lista.map(p => p.nome).join() === 'Desenhada' && comCancelar) || JSON.stringify({ branco, lista: lista.map(p => p.nome), comCancelar });
  });
  await teste('Enter no botão "Baixar uma cópia antes" baixa e não apaga', async () => {
    comecar('Casa');
    lista = [{ id: 'p1', nome: 'Praia', data: hojeISO(), areas: 0, estado: migrar(estadoVazio({ nome: 'Praia' })) }];
    const perguntarFalso = window.perguntar;
    window.perguntar = perguntarOrig;   // a pergunta de verdade (dialogo.js)
    const pronto = apagarHorta('p1');
    await espera(10);
    const b = $('dialogoCaixa').querySelector('[data-baixar-horta]');
    b.focus();
    b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    b.click();   // o Enter num botão vira o clique dele
    const aberta = !$('modalDialogo').classList.contains('oculto');
    fecharDialogo(false); await pronto;
    window.perguntar = perguntarFalso;
    return (aberta && lista.length === 1 && baixados.join() === 'praia.json') || JSON.stringify({ aberta, lista: lista.length, baixados });
  });
  await teste('abrir a cópia de uma horta compartilhada: vira horta só deste computador', () => {
    comecar('Casa');
    const c = copia(migrar(estadoVazio({ nome: 'Compartilhada' }))); c.nuvemId = 'n-teste';
    abrirCopia(c);
    return (estado.nome === 'Compartilhada' && !estado.nuvemId) || `nuvemId ${estado.nuvemId}`;
  });

  // ---------------------------------------------------------------- apagar áreas (seção 3)
  await teste('apagar: área com plantas pergunta; sem plantas apaga direto; Ctrl+Z volta com ela selecionada e diz "Desfeito"', async () => {
    comecar('Casa');
    let perguntou = false; resposta = true;
    const perguntarTeste = window.perguntar;
    window.perguntar = async o => { perguntou = true; return perguntarTeste(o); };
    try {
      const c1 = estado.zonas.find(z => TIPOS_PLANTAVEIS.includes(z.tipo) && (z.plantas || []).length);
      zonaAtiva = c1.id; await deletarZona();
      const comPlantas = perguntou && !zonaPorId(c1.id);
      desfazer();
      const voltou = zonaAtiva === c1.id && /Desfeito/.test(avisos.at(-1) || '');
      perguntou = false;
      const muro = estado.zonas.find(z => !TIPOS_PLANTAVEIS.includes(z.tipo));
      zonaAtiva = muro.id; await deletarZona();
      const semPergunta = !perguntou && !zonaPorId(muro.id) && /apagada/.test(avisos.at(-1) || '');
      return (comPlantas && voltou && semPergunta) || JSON.stringify({ comPlantas, voltou, semPergunta, aviso: avisos.at(-1) });
    } finally { window.perguntar = perguntarTeste; }
  });

  await teste('apagar uma área com plantas e cancelar: nada some e a área do 🗑 fica selecionada em tudo (painel e mapa)', async () => {
    comecar('Casa');
    resposta = false;
    const c1 = estado.zonas.find(z => TIPOS_PLANTAVEIS.includes(z.tipo) && (z.plantas || []).length);
    const n = estado.zonas.length;
    zonaAtiva = c1.id; await deletarZona();
    const ok = estado.zonas.length === n && $('zTitulo').textContent.includes(c1.nome);
    resposta = true;
    return ok || `áreas ${estado.zonas.length}/${n}, painel "${$('zTitulo').textContent}"`;
  });

  await teste('nenhum erro no console durante os testes', () => !erros.length || erros.join(' | '));
  fecharTudo();
  Storage.prototype.setItem = setOrig; Storage.prototype.removeItem = removeOrig;
  window.perguntar = perguntarOrig;
  nuvem.usuario = usuarioOrig; nuvem.outras = outrasOrig;

  const falhas = resultados.filter(r => !r.ok);
  console.log(`inicio: ${resultados.length - falhas.length}/${resultados.length} ok`);
  for (const f of falhas) console.warn('FALHOU:', f.nome, '—', f.detalhe);
  window.resultadoTestes = { total: resultados.length, falhas: falhas.length, resultados };
})();
