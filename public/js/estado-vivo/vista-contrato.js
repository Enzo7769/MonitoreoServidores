// Datos que la API reporta con el contrato de health
// (dts-health/1): versión, commit, Mongo, uptime y memoria.
import { duracionCorta, esc, hace } from '../comun/formato.js';

function commitHtml(c) {
  const rama = c.rama ? ` · rama ${esc(c.rama)}` : '';
  const sufijo = c.rama ? ` (${esc(c.rama)})` : '';
  const corto = esc(c.commit.slice(0, 7));
  return `<span title="Commit desplegado${rama}">${corto}${sufijo}</span>`;
}

function mongoHtml(m) {
  const txt = m.estado === 'ok' ? `${m.ms} ms` : esc(m.detalle);
  return `<span class="dep ${m.estado}">Mongo ${txt}</span>`;
}

function reiniciosHtml(a) {
  const veces = a.reinicios === 1 ? '1 vez' : `${a.reinicios} veces`;
  const ultima = hace(Date.parse(a.ultimoReinicio));
  return `<span class="reinicio">↻ Se reinició ${veces}`
    + ` (última: ${ultima})</span>`;
}

function catalogoHtml(a) {
  return '<span class="catalogo">el catálogo lo tenía como '
    + `${esc(a.nombreCatalogo)}</span>`;
}

// Cada regla devuelve su HTML o un valor falso si no aplica.
// Para mostrar un dato nuevo basta con sumar una regla.
const PARTES = [
  (c) => c.version && `v${esc(c.version)}`,
  (c) => c.commit && commitHtml(c),
  (c) => c.dependencias?.mongo && mongoHtml(c.dependencias.mongo),
  (c) => c.uptimeSegundos != null
    && `arriba hace ${duracionCorta(c.uptimeSegundos)}`,
  (c) => c.memoriaMB?.rss && `${c.memoriaMB.rss} MB`,
];

const AVISOS = [
  (a) => a.reinicios && reiniciosHtml(a),
  (a) => a.nombreCatalogo && a.nombreCatalogo !== a.nombre
    && catalogoHtml(a),
];

const aplicar = (reglas, x) => reglas.map((r) => r(x)).filter(Boolean);

export function contratoHtml(api) {
  const partes = aplicar(PARTES, api.contrato).join(' · ');
  const avisos = aplicar(AVISOS, api).join(' · ');
  const extra = avisos ? `<br>${avisos}` : '';
  return '<span class="contrato" title="Contrato de health dts-health/1">'
    + `${partes}${extra}</span>`;
}
