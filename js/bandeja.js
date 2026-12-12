'use strict';

// =====================================================================
//  Minha Horta — utilidades das mudas (células, datas) e "preparar os canteiros".
//  As bandejas de mudas em si ficam na Estufa (aba Minhas Plantas → Estufa, em minhas.js).
// =====================================================================
const CELULAS_POR_BANDEJA = 128;
const SOBRA_SEMENTES = 1.5;   // semeie ~50% a mais (nem toda semente vinga)

// Meses de frio em que a bandeja precisa de proteção (geada de maio a setembro no Paraná)
const mesesFrioBandeja = () => (estado.local.lat < 0 ? [5, 6, 7, 8, 9] : [11, 12, 1, 2, 3]);

const somarDias = (iso, d) => {
  const x = new Date(iso + 'T12:00:00');
  x.setDate(x.getDate() + d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const diaMes = iso => { const [, m, d] = iso.split('-'); return `${Number(d)}/${MESES_CURTOS[Number(m) - 1].toLowerCase()}`; };

// Quantas plantas a entrada terá (definida, sugerida ou o mínimo)
function pesDaEntrada(an, z, e) {
  const x = an.porZona[z.id]?.plantas.find(q => q.entrada === e.entrada);
  return e.qtd || x?.sugestao || minPes(e.p);
}
const celulasPara = pes => Math.ceil(pes * SOBRA_SEMENTES);
const textoCelulas = n => `≈ ${n} células (${Math.max(1, Math.ceil(n / CELULAS_POR_BANDEJA))} bandeja${n > CELULAS_POR_BANDEJA ? 's' : ''} de ${CELULAS_POR_BANDEJA})`;

// ---------------------------------------------------------------------
//  Preparar os canteiros dos plantios do mês que vem (aba Horta → Tarefas)
// ---------------------------------------------------------------------
function prepararCanteiros(m, an) {
  const canteiros = {};
  for (const z of zonasPlantaveis().sort(ordemNome)) {
    for (const e of an.entradasPorZona[z.id] || []) {
      if (e.p && !e.p.perene && e.inicio === mesMais(m, 1)) (canteiros[z.id] ||= { z, nomes: [] }).nomes.push(escapar(rotuloEntrada(z, e.entrada)));
    }
  }
  const lista = Object.values(canteiros), proxMes = MESES[mesMais(m, 1) - 1].toLowerCase();
  // muitos canteiros: uma linha só (clicar no nome abre o canteiro)
  if (lista.length > 3) return [`<li><span class="e">🪏</span><span><b>Preparar ${lista.length} canteiros</b> para os plantios de ${proxMes}: ${lista.map(({ z }) =>
    `<span class="link-zona" data-zona-sel="${z.id}">${escapar(z.nome)}</span>`).join(', ')}<div class="sub">afofe a terra e misture composto 2–3 semanas antes de plantar</div></span></li>`];
  return lista.map(({ z, nomes }) => `<li data-zona-sel="${z.id}"><span class="e">🪏</span><span><b>Preparar ${escapar(z.nome)}</b><div class="sub">afofe a terra e misture composto 2–3 semanas antes de plantar ${nomes.join(', ')} (${proxMes})</div></span></li>`);
}
