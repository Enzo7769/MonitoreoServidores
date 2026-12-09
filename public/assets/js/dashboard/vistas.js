// Partes de texto y tablas del dashboard (HTML a partir de datos).
import { Config } from '../comun/config.js';
import { encabezados } from '../comun/dom.js';
import {
  cap,
  duracion,
  esc,
  fechaHora,
  fmtMs,
  fmtPct,
  hora,
  relojMmSs,
} from '../comun/formato.js';

const PERIODOS = Object.freeze({
  24: 'últimas 24 horas',
  168: 'últimos 7 días',
  720: 'últimos 30 días',
});

export const nombrePeriodo = (horas) => PERIODOS[horas];

const estado = (bien, txt) =>
  `<span class="estado ${bien ? 'bien' : 'mal'}">${txt}</span>`;

function kpi(etiqueta, valor, nota) {
  return `<div class="tarjeta kpi"><div class="etiqueta">${etiqueta}</div>`
    + `<div class="valor">${valor}</div><div class="nota">${nota}</div>`
    + '</div>';
}

function disponibilidadTxt(k) {
  if (k.disponibilidad == null) return '—';
  return fmtPct(k.disponibilidad).replace(' %', '<small>%</small>');
}

function respuestaTxt(k) {
  if (k.msPromedio == null) return '—';
  const locale = Config.obtener().locale;
  return `${k.msPromedio.toLocaleString(locale)}<small>ms</small>`;
}

export function kpisHtml(d, horas) {
  const k = d.kpis;
  const a = d.ahora;
  const periodo = nombrePeriodo(horas);
  return kpi('Disponibilidad', disponibilidadTxt(k), periodo)
    + kpi(
      'APIs caídas ahora',
      a.caidas,
      a.caidas
        ? estado(false, 'Crítico')
        : `${estado(true, 'Todo arriba')} de ${a.apis}`,
    )
    + kpi(
      'Servidores con problemas',
      `${a.conProblemas}<small>/ ${a.servidores}</small>`,
      a.conProblemas ? estado(false, 'Revisar') : estado(true, 'Todos OK'),
    )
    + kpi('Tiempo de respuesta', respuestaTxt(k), `promedio, ${periodo}`)
    + kpi('Incidentes', k.incidentes, `caídas detectadas, ${periodo}`);
}

// Títulos de las tarjetas: por servidor o, filtrado, por API.
export function titulos(d) {
  const srv = cap(d.servidor);
  const porApi = !!d.servidor;
  const tramo = d.bucketMs >= 86400e3 ? '1 día' : `${d.bucketMs / 3600e3} h`;
  return {
    tFallas: porApi ? `Fallas por API en ${srv}` : 'Fallas por servidor',
    sFallas: porApi
      ? '% de revisiones con falla'
      : '% de revisiones con falla · clic en un servidor para filtrar',
    tLatencia: porApi
      ? `Tiempo de respuesta por API en ${srv}`
      : 'Tiempo de respuesta por servidor',
    tCalor: porApi
      ? `Mapa de fallas por API en ${srv}`
      : 'Mapa de fallas por servidor',
    sCalor: `Cada celda = ${tramo}`
      + ' · el color indica qué parte de las revisiones falló',
  };
}

const tabla = (cab, filas) =>
  `<table>${encabezados(cab)}<tbody>${filas.join('')}</tbody></table>`;
const nada = (txt) => `<p class="nada">${txt}</p>`;
const num = (v) => `<td class="num">${v}</td>`;

export function topApisHtml(top) {
  if (!top.length) return nada('Ninguna API falló en el periodo. 🎉');
  const filas = top.map((t) => `<tr><td>${esc(cap(t.servidor))}</td>`
    + `<td>${esc(t.api)}</td>${num(t.fallas)}${num(t.avisos)}`
    + `${num(fmtPct(t.disponibilidad, 1))}${num(fmtMs(t.msPromedio))}</tr>`);
  return tabla([
    ['Servidor'], ['API'], ['Fallas', 'num'], ['Avisos', 'num'],
    ['Disponib.', 'num'], ['Resp.', 'num'],
  ], filas);
}

function filaIncidente(i) {
  const varias = i.apis?.length > 1
    ? ` <span style="color:var(--muted)">(${i.apis.length} APIs)</span>`
    : '';
  const dur = `${i.activo ? '≥ ' : ''}${duracion(i.duracionMs)}`;
  return `<tr><td>${fechaHora(i.inicio)}</td>`
    + `<td>${esc(cap(i.servidor))}</td><td>${esc(i.api)}${varias}</td>`
    + `<td>${esc(i.tipo || '—')}</td>${num(dur)}`
    + `<td>${estado(!i.activo, i.activo ? 'Activo' : 'Resuelto')}</td></tr>`;
}

export function incidentesHtml(incidentes) {
  if (!incidentes.length) return nada('Sin incidentes en el periodo. 🎉');
  return tabla([
    ['Inicio'], ['Servidor'], ['API'], ['Tipo de error'],
    ['Duración', 'num'], ['Estado'],
  ], incidentes.map(filaIncidente));
}

export function avisoDatosHtml(d) {
  if (d.ciclos >= 4) return '';
  const cada = Math.round(d.intervaloSegundos / 60);
  const revisiones = d.ciclos === 1 ? 'revisión' : 'revisiones';
  const desde = d.primerDato ? `, desde el ${fechaHora(d.primerDato)}` : '';
  return '<div class="aviso-datos">Juntando datos: el dashboard se llena'
    + ` con cada revisión (cada ${cada} min). Lleva ${d.ciclos}`
    + ` ${revisiones} guardadas${desde}.</div>`;
}

export function actualizadoTxt(d) {
  const faltan = ((d.proximaRevision || 0) - Date.now()) / 1000;
  const proxima = d.proximaRevision
    ? ` · próxima revisión en ${relojMmSs(faltan)}`
    : '';
  const mongo = d.mongo === false ? ' · ⚠ sin conexión a MongoDB' : '';
  return `Datos al ${hora(Date.now())}${proxima}${mongo}`;
}

export function opcionesServidorHtml(servidores, elegido) {
  return '<option value="">Todos los servidores</option>'
    + servidores.map((s) => {
      const sel = s === elegido ? 'selected' : '';
      return `<option value="${esc(s)}" ${sel}>${esc(cap(s))}</option>`;
    }).join('');
}

export function chipFiltroHtml(servidor) {
  if (!servidor) return '';
  return `<span class="chip-filtro">Servidor: ${esc(cap(servidor))}`
    + ' <button title="Quitar filtro" id="quitar">×</button></span>';
}
