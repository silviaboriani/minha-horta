# Minha Horta — regras de trabalho

App de planejamento de horta (Piraquara-PR), em português, HTML/CSS/JS puro, sem etapa de build.
Publicado no GitHub Pages; a cada publicação, aumentar `VERSAO` em `sw.js`.

## Ordem de trabalho

- O plano fica em `A-FAZER.md`, **por seções**. Trabalhar **uma seção de cada vez**, na ordem, e só passar para a próxima com a atual fechada.
- **Primeiro o computador**; iPad, tablet Android e celular são a seção 8.
- Problemas ou ideias de outra seção não são feitos na hora: anotar na seção certa (ou na "Caixa de entrada") e seguir.
- Em cada seção: olhar (teste de quem nunca viu + revisão) → lista curta para a usuária aprovar → plano curto de como deve funcionar, aprovado → construir → ela experimenta → fechar e publicar.

## Como construir

- **KISS e DRY:** preferir a menor solução completa, reutilizando o que já existe quando fizer sentido.
- **Complexidade só quando necessária** para o objetivo atual. Não criar infraestrutura para hipóteses futuras.
- **Simples não é incompleto:** não entregar pela metade, e não julgar exagero pela quantidade de arquivos ou linhas.
- **Separar lógica de tela (espírito de MVVM, SOLID e código limpo), sem reescrever o app:**
  - a regra de negócio fica em funções puras que recebem dados e devolvem dados (ex.: `gerarPlano`, `quantidadeAlvo`);
  - o desenho da tela (`render…`) só lê o resultado;
  - os eventos só chamam funções de ação (`registrar()` → muda `estado` → `mudou()`);
  - aplicar ao mexer em cada parte, não como reescrita geral.
- **Android (quando chegar a hora):** usar Material Design como base visual.

## Antes de encerrar

1. **Revisar todas as alterações** (diff completo).
2. **Revisão cega em mudanças relevantes:** um subagente independente que recebe só a história do usuário e o diff, sem o contexto da conversa. Conferir cada achado contra o código e os requisitos antes de corrigir.
3. **Testes:**
   - unitários para a lógica;
   - integrados para os fluxos: `testes/*.test.js`, rodados numa aba separada do navegador
     (instruções no topo de cada arquivo; resultado em `window.resultadoTestes`).
     Rodar todos antes de publicar e acrescentar testes para cada funcionalidade nova;
   - manual no navegador (aba separada, sem salvar, sem mexer nos dados da usuária);
   - no emulador quando houver versão Android/iPad nativa.
4. **Terminar a resposta com um resumo curto e autossuficiente:** o que foi feito, resultado, validações e pendências.

## Cuidados que já valem

- `node --check` em todo JS alterado.
- Usar `perguntar()`/`avisar()`, nunca `confirm()`/`prompt()`.
- **Letras:** só os tamanhos `--t-*` de `css/estilo.css` (texto 12 · subtítulo 14 · título 16 · nome da horta 18). **Nada abaixo de 12** — nem `<small>`, `font-size` em px pequeno ou `em`/`smaller`. O teste "nenhum texto abaixo de 12" (`testes/painel.test.js`) confere as telas e janelas; acrescentar a ele cada tela ou janela nova.
- **Padrão visual — uma peça para cada coisa, igual em todas as telas** (antes de criar um estilo novo, procurar a peça pronta em `css/estilo.css` e reusar; não estilizar por tela):
  - **Título de grupo de lista** (ex.: "Canteiros" nas Áreas e nas Tarefas, "Boas para esta época", "Semear agora", meses): letra de subtítulo
    (Palatino itálico negrito 14) **e** a faixa clara (`var(--papel)`). Pôr a classe nos dois grupos do CSS: "subtítulo" e "faixa dos subtítulos de lista".
  - **Linha de lista**: uma linha por item (emoji + nome + botões). Detalhe só se for indispensável; o resto vai na dica (`title`).
  - **Nome com variedade**: nome principal em cima, variedade embaixo com ✎ (`partesDoNome` + `htmlVariedade`); sem variedade, só o ✎.
  - **Lista por mês**: um título por mês, na ordem a partir de agora; mês sem nada no meio diz em uma linha que não há nada.
  - **Etiquetas** (pílulas): um estilo só, a cor diz o que é.
  - O teste "padrão visual" (`testes/painel.test.js`) confere os títulos de grupo; acrescentar a ele cada lista nova.
- Perguntar antes de cada push/publicação.
- Testes nunca alteram o `localStorage` real: usar `window.salvar = () => {}` e `estado = migrar(criarExemploHorta())`.
- **Horta compartilhada:** ao mexer em `js/nuvem.js` ou em `firestore.rules`, conferir se as regras ainda aceitam o que o app grava
  (campos, `versao` + 1, lista `emails`), rodar `testes/nuvem.test.js` e, se as regras mudaram, publicá-las de novo
  no console do Firebase (projeto `minha-horta-89936` → Firestore → Regras). Os dois lados mudam juntos.
