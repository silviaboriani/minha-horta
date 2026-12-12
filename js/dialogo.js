'use strict';

// =====================================================================
//  Minha Horta — Caixas de diálogo do próprio app
//  (substituem confirm()/prompt(), que alguns navegadores bloqueiam)
//
//  const ok   = await perguntar({ titulo, texto, ok: 'Apagar', perigo: true });
//  const nome = await perguntar({ titulo, texto, campo: { valor: '', placeholder: '…' } });
//  → true/false, ou o texto digitado (null se cancelar)
//  Com campo.opcoes = [{ valor, texto }], embaixo do campo aparecem as opções que combinam
//  com o que foi digitado (no texto ou em o.tambem, ex.: outros nomes); clicar numa (ou Enter, na primeira) devolve o valor dela.
//  Com o.grupo, a lista ganha um título a cada grupo novo (na ordem em que as opções vêm).
// =====================================================================

let respostaDialogo = null;

function perguntar({ titulo, texto = '', ok = 'OK', cancelar = 'Cancelar', perigo = false, campo = null }) {
  const box = $('dialogoCaixa');
  box.innerHTML = `
    <h3>${escapar(titulo)}</h3>
    ${texto ? `<p>${texto}</p>` : ''}
    ${campo ? `<input class="dialogo-campo" value="${escapar(campo.valor || '')}" placeholder="${escapar(campo.placeholder || '')}">` : ''}
    ${campo?.opcoes ? '<ul class="dialogo-opcoes"></ul>' : ''}
    <div class="dialogo-botoes">
      <button data-resp="nao">${escapar(cancelar)}</button>
      <button data-resp="sim" class="${perigo ? 'perigo-cheio' : 'principal'}">${escapar(ok)}</button>
    </div>`;
  $('modalDialogo').classList.remove('oculto');
  const entrada = box.querySelector('.dialogo-campo');
  setTimeout(() => (entrada ? (entrada.focus(), entrada.select()) : box.querySelector('[data-resp="sim"]').focus()), 30);
  return new Promise(resolve => {
    respostaDialogo = { resolve, campo: !!campo, opcoes: campo?.opcoes?.map(o => ({ ...o, busca: normalizar(`${o.texto} ${o.tambem || ''}`) })) || null };
    mostrarOpcoes();
  });
}

// As opções que combinam com o texto do campo (cada palavra digitada aparece no nome)
function opcoesDoCampo(opcoes, texto) {
  const palavras = normalizar(texto).split(' ').filter(Boolean);
  return opcoes.filter(o => palavras.every(p => o.busca.includes(p)));
}
function mostrarOpcoes() {
  const lista = $('dialogoCaixa').querySelector('.dialogo-opcoes');
  if (!lista || !respostaDialogo?.opcoes) return;
  const achadas = opcoesDoCampo(respostaDialogo.opcoes, $('dialogoCaixa').querySelector('.dialogo-campo').value);
  lista.innerHTML = achadas.length ? achadas.map((o, i) => (o.grupo && o.grupo !== achadas[i - 1]?.grupo ? `<li class="grupo">${escapar(o.grupo)}</li>` : '')
    + `<li><button data-opcao="${escapar(o.valor)}">${escapar(o.texto)}</button></li>`).join('')
    : '<li class="nota">Nada parecido no Catálogo.</li>';
}

function fecharDialogo(sim, escolhida = null) {
  if (!respostaDialogo) return;
  const { resolve, campo } = respostaDialogo;
  respostaDialogo = null;
  const valor = escolhida ?? (campo ? $('dialogoCaixa').querySelector('.dialogo-campo').value : null);
  $('modalDialogo').classList.add('oculto');
  resolve(campo ? (sim ? valor : null) : sim);
}

function montarDialogo() {
  const m = $('modalDialogo');
  m.addEventListener('input', ev => { if (ev.target.matches('.dialogo-campo')) mostrarOpcoes(); });
  m.addEventListener('click', ev => {
    if (ev.target === m) { fecharDialogo(false); return; }
    const o = ev.target.closest('[data-opcao]');
    if (o) { fecharDialogo(true, o.dataset.opcao); return; }
    const r = ev.target.closest('[data-resp]')?.dataset.resp;
    if (r) fecharDialogo(r === 'sim');
  });
  m.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && ev.target.matches('button:not([data-resp])')) return;   // ex.: "Baixar uma cópia antes"
    if (ev.key === 'Enter') {
      ev.preventDefault();
      const primeira = ev.target.matches('.dialogo-campo') && $('dialogoCaixa').querySelector('[data-opcao]');
      fecharDialogo(true, primeira ? primeira.dataset.opcao : null);
    }
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); fecharDialogo(false); }
  });
}
