'use strict';

// =====================================================================
//  Minha Horta — Caixas de diálogo do próprio app
//  (substituem confirm()/prompt(), que alguns navegadores bloqueiam)
//
//  const ok   = await perguntar({ titulo, texto, ok: 'Apagar', perigo: true });
//  const nome = await perguntar({ titulo, texto, campo: { valor: '', placeholder: '…' } });
//  → true/false, ou o texto digitado (null se cancelar)
// =====================================================================

let respostaDialogo = null;

//  const v    = await perguntar({ titulo, corpo: '<form…>', ler: box => ({ … }) })   → o que ler() devolver (null se cancelar)
function perguntar({ titulo, texto = '', ok = 'OK', cancelar = 'Cancelar', perigo = false, campo = null, corpo = '', ler = null }) {
  const box = $('dialogoCaixa');
  box.innerHTML = `
    <h3>${escapar(titulo)}</h3>
    ${texto ? `<p>${texto}</p>` : ''}
    ${corpo}
    ${campo ? `<input class="dialogo-campo" value="${escapar(campo.valor || '')}" placeholder="${escapar(campo.placeholder || '')}">` : ''}
    <div class="dialogo-botoes">
      <button data-resp="nao">${escapar(cancelar)}</button>
      <button data-resp="sim" class="${perigo ? 'perigo-cheio' : 'principal'}">${escapar(ok)}</button>
    </div>`;
  $('modalDialogo').classList.remove('oculto');
  const entrada = box.querySelector('.dialogo-campo');
  const primeiro = corpo && box.querySelector('input, select');
  setTimeout(() => (entrada ? (entrada.focus(), entrada.select()) : primeiro ? primeiro.focus() : box.querySelector('[data-resp="sim"]').focus()), 30);
  return new Promise(resolve => { respostaDialogo = { resolve, campo: !!campo, ler }; });
}

function fecharDialogo(sim) {
  if (!respostaDialogo) return;
  const { resolve, campo, ler } = respostaDialogo;
  if (ler) { respostaDialogo = null; $('modalDialogo').classList.add('oculto'); resolve(sim ? ler($('dialogoCaixa')) : null); return; }
  respostaDialogo = null;
  const valor = campo ? $('dialogoCaixa').querySelector('.dialogo-campo').value : null;
  $('modalDialogo').classList.add('oculto');
  resolve(campo ? (sim ? valor : null) : sim);
}

function montarDialogo() {
  const m = $('modalDialogo');
  m.addEventListener('click', ev => {
    if (ev.target === m) { fecharDialogo(false); return; }
    const r = ev.target.closest('[data-resp]')?.dataset.resp;
    if (r) fecharDialogo(r === 'sim');
    const s = ev.target.closest('[data-semana-op]');   // quadradinhos de semana dentro de um diálogo
    if (s) { const on = s.classList.contains('on'); s.parentElement.querySelectorAll('[data-semana-op]').forEach(x => x.classList.remove('on')); if (!on) s.classList.add('on'); s.parentElement.querySelectorAll('[data-semana-op]').forEach(x => x.setAttribute('aria-pressed', x.classList.contains('on'))); }
  });
  m.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && ev.target.matches('button:not([data-resp]), input[list]')) return;   // botão próprio; busca com lista (o Enter escolhe da lista)   // ex.: "Baixar uma cópia antes"
    if (ev.key === 'Enter') { ev.preventDefault(); fecharDialogo(true); }
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); fecharDialogo(false); }
  });
}
