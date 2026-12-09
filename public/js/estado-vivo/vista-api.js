// Fila de una API dentro de la tarjeta de su servidor.
import { Config } from '../comun/config.js';
import { esc, hace } from '../comun/formato.js';
import { esProblema } from './dominio.js';
import { contratoHtml } from './vista-contrato.js';
import { diagnosticoHtml } from './vista-diagnostico.js';

function historialHtml(historial) {
  const vacios = Config.obtener().largoHistorial - historial.length;
  const relleno = '<i></i>'.repeat(Math.max(0, vacios));
  return relleno + historial.map((n) => `<i class="${n}"></i>`).join('');
}

function tooltip(api) {
  const ruta = api.ruta && `GET ${api.ruta} → ${api.codigo}`;
  return [ruta, api.cuerpo].filter(Boolean).join('\n');
}

function ubicacion(api) {
  return api.tipo === 'gateway' ? `/${esc(api.servicio)}` : `:${api.puerto}`;
}

function detalleTxt(api) {
  const desde = esProblema(api) && api.desde ? ` · ${hace(api.desde)}` : '';
  return esc(api.detalle) + desde;
}

function momentaneaHtml(api) {
  return '<span class="momentanea">↻ Falló un momento '
    + `(${esc(api.fallaMomentanea)}) y se recuperó al reintentar</span>`;
}

// Bloques opcionales bajo la fila. Para agregar uno nuevo se suma
// a la lista, sin tocar filaApiHtml (abierto/cerrado).
const EXTRAS = [
  { aplica: (a) => a.fallaMomentanea, html: momentaneaHtml },
  { aplica: (a) => a.contrato, html: contratoHtml },
  { aplica: (a) => a.error && a.nivel !== 'ok', html: diagnosticoHtml },
];

function extrasHtml(api) {
  return EXTRAS.filter((e) => e.aplica(api))
    .map((e) => e.html(api))
    .join('');
}

export function filaApiHtml(api) {
  const ms = api.ms != null ? `${api.ms} ms` : '';
  return `<li class="api ${api.nivel}" title="${esc(tooltip(api))}">
    <span class="punto"></span>
    <span class="nombre">${esc(api.nombre)}
      <span class="puerto">${ubicacion(api)}</span></span>
    <span class="ms">${ms}</span>
    <span class="detalle">
      <span class="txt">${detalleTxt(api)}</span>
      <span class="hist">${historialHtml(api.historial)}</span>
    </span>
    ${extrasHtml(api)}
  </li>`;
}
