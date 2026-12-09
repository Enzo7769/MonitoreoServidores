// Tablas del resumen: incidentes, servidores, diferencias y APIs.
import { encabezados } from '../comun/dom.js';
import { cap, duracion, esc, fmtMs, hace } from '../comun/formato.js';
import {
  apisConProblema,
  compararServidores,
  estadoGeneral,
} from './clasificacion.js';
import { msPromedio, textoSsl } from './vistas-info.js';

const ALCANCE = Object.freeze({
  servidor: 'Servidor completo',
  mongo: 'MongoDB',
  gateway: 'Gateway',
  api: 'API',
  ssl: 'Certificado SSL',
  pantalla: 'Pantalla',
  red: 'Pantallas de una red',
});
const DE_PANTALLAS = new Set(['pantalla', 'red']);

const envolver = (tabla) =>
  `<div class="tabla-scroll" style="margin:0">${tabla}</div>`;
const vacio = (txt) => `<div class="sin-problemas">✓ ${txt}</div>`;
const host = (txt) => `<span class="host">${txt}</span>`;
const enlaceServidor = (nombre, href) =>
  `<a class="enlace" href="${href}"><b>${esc(cap(nombre))}</b></a>`;
const enlaceEnVivo = (nombre) =>
  `/?abrir=${encodeURIComponent(nombre)}`;

// ---- Incidentes activos (agrupados por causa raíz) -----------------

function apisDelIncidente(i) {
  if (i.apis.length <= 1) return '';
  const que = DE_PANTALLAS.has(i.alcance) ? 'pantallas' : 'APIs';
  const lista = esc(i.apis.slice(0, 6).join(', '));
  const mas = i.apis.length > 6 ? '…' : '';
  return host(`${i.apis.length} ${que}:${lista}${mas}`);
}

function filaIncidente(i) {
  const href = DE_PANTALLAS.has(i.alcance)
    ? '/pantallas'
    : enlaceEnVivo(i.servidor);
  const sug = i.sugerencia
    ? `<span class="sug">→ ${esc(i.sugerencia)}</span>`
    : '';
  return `<tr class="${i.nivel}">
    <td class="izq">${enlaceServidor(i.servidor, href)}`
    + `${host(ALCANCE[i.alcance] || '')}</td>
    <td class="izq"><span class="badge ${i.nivel}">${esc(i.titulo)}</span>`
    + `${host(esc(i.tipo))}${apisDelIncidente(i)}</td>
    <td class="izq diag">${esc(i.causa)}${sug}</td>
    <td>${hace(i.inicio)}${host(duracion(Date.now() - i.inicio))}</td>
  </tr>`;
}

export function incidentesHtml(incidentes = []) {
  if (!incidentes.length) return vacio('Sin incidentes activos');
  const cab = encabezados([
    ['Servidor', 'izq'],
    ['Incidente', 'izq'],
    ['Causa y qué revisar', 'izq'],
    ['Desde'],
  ]);
  const filas = incidentes.map(filaIncidente).join('');
  return envolver(
    `<table class="problemas">${cab}<tbody>${filas}</tbody></table>`,
  );
}

// ---- Resumen por servidor ------------------------------------------

const numero = (v) =>
  (v === 0 ? '<span class="cero">0</span>' : `<span>${v}</span>`);

function filaServidor(sv) {
  const demo = sv.demo ? ' <span class="etiqueta-demo">DEMO</span>' : '';
  return `<tr class="${sv.nivel === 'ok' ? '' : sv.nivel}">
    <td class="izq">${esc(cap(sv.nombre))}${demo}${host(esc(sv.host))}</td>
    <td>${sv.total}</td><td>${sv.ok}</td>
    <td>${numero(sv.avisos)}</td><td>${numero(sv.caidas)}</td>
    <td>${fmtMs(sv.msPromedio)}</td>
    <td>${textoSsl(sv.ssl)}</td>
    <td><span class="badge ${sv.nivel}">${sv.texto}</span></td>
  </tr>`;
}

function pieServidores(t) {
  const ok = t.apisTotal - t.apisCaidas - t.apisLentas;
  const general = estadoGeneral(t).nivel;
  return `<tfoot><tr><td class="izq">Total</td>
    <td>${t.apisTotal}</td><td>${ok}</td>
    <td>${t.apisLentas}</td><td>${t.apisCaidas}</td>
    <td>${fmtMs(msPromedio(t.servidores))}</td><td></td>
    <td><span class="badge ${general}">`
    + `${t.operativos}/${t.total} operativos</span></td>
  </tr></tfoot>`;
}

export function servidoresHtml(t) {
  const cab = encabezados([
    ['Servidor', 'izq'], ['APIs'], ['OK'], ['Avisos'], ['Caídas'],
    ['Resp. promedio'], ['SSL'], ['Estado'],
  ]);
  const filas = [...t.todos].sort(compararServidores)
    .map(filaServidor).join('');
  return `${cab}<tbody>${filas}</tbody>${pieServidores(t)}`;
}

// ---- Diferencias entre servidores ----------------------------------

function faltante(f) {
  const donde = f.puerto ? `:${f.puerto}` : `/${esc(f.servicio)}`;
  return `<b>${esc(f.nombre)}</b> ${donde}`
    + ` <span class="cero">(${f.cuantos} de ${f.de} servidores)</span>`;
}

function filaDeriva(sv) {
  const faltantes = sv.deriva.faltantes.map(faltante).join('<br>');
  return '<tr class="aviso"><td class="izq">'
    + `${esc(cap(sv.nombre))}${host(esc(sv.host))}</td>`
    + `<td class="izq">${faltantes}</td></tr>`;
}

export function conDeriva(todos) {
  return todos.filter((sv) => sv.deriva?.faltantes?.length);
}

export function derivaHtml(servidores) {
  if (!servidores.length) return '';
  const cab = encabezados([
    ['Servidor', 'izq'],
    ['No se vigila (la tienen los demás)', 'izq'],
  ]);
  const filas = servidores.map(filaDeriva).join('');
  return envolver(`<table>${cab}<tbody>${filas}</tbody></table>`);
}

// ---- APIs con problemas ahora --------------------------------------

function diagnostico(a) {
  if (!a.error) return esc(a.detalle);
  return `${esc(a.error.causa)}`
    + `<span class="sug">→ ${esc(a.error.sugerencia)}</span>`
    + `<code>${esc(a.error.tecnico)}</code>`;
}

function filaProblema(a) {
  const donde = a.servicio ? `/${esc(a.servicio)}` : `:${a.puerto}`;
  const titulo = esc(a.error?.titulo || a.detalle);
  return `<tr class="${a.nivel}">
    <td class="izq">${enlaceServidor(a.servidor, enlaceEnVivo(a.servidor))}`
    + `${host(`${esc(a.nombre)} ${donde}`)}</td>
    <td class="izq"><span class="badge ${a.nivel}">${titulo}</span></td>
    <td class="izq diag">${diagnostico(a)}</td>
    <td>${a.desde ? hace(a.desde) : '—'}</td>
  </tr>`;
}

export function problemasHtml(servidores) {
  const problemas = apisConProblema(servidores);
  if (!problemas.length) {
    return vacio('Todas las APIs responden correctamente');
  }
  const cab = encabezados([
    ['Servidor / API', 'izq'],
    ['Tipo de error', 'izq'],
    ['Por qué pasa y qué revisar', 'izq'],
    ['Desde'],
  ]);
  const filas = problemas.map(filaProblema).join('');
  return envolver(
    `<table class="problemas">${cab}<tbody>${filas}</tbody></table>`,
  );
}
