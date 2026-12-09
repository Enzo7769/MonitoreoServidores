// Indicadores, incidentes, tabla y guía de instalación.
import { cap, esc, plural } from '../comun/formato.js';
import { celdaAudio, celdaLlamadas, celdaSockets } from './celdas.js';
import { agruparPorServidor, estaActiva } from './datos.js';
import { hace, horaMinuto, ms, numero } from './formato-pantallas.js';

const chico = (txt) => `<span class="chico">${txt}</span>`;
const enLinea = (txt) =>
  `<span class="chico" style="display:inline">${txt}</span>`;
const rojo = (txt) =>
  `<span style="color:var(--error);font-weight:700">${txt}</span>`;

// ---- Indicadores ---------------------------------------------------

function kpi(etiqueta, valor, nota, tono) {
  return `<div class="kpi"><div class="etiqueta">${etiqueta}</div>`
    + `<div class="valor" style="color:${tono || 'inherit'}">${valor}</div>`
    + `<div class="nota">${nota}</div></div>`;
}

export function kpisHtml(pantallas) {
  const activas = pantallas.filter(estaActiva);
  const n = (nivel) => pantallas.filter((p) => p.nivel === nivel).length;
  const sinWs = activas.filter((p) => p.sockets.some((s) => !s.ok)).length;
  const errores = pantallas.reduce((s, p) => s + p.errores60, 0);
  return kpi(
    'Pantallas activas',
    activas.length,
    `${pantallas.length} registradas en total`,
  )
    + kpi(
      'Con problemas',
      n('error'),
      n('error') ? 'sin reportes, sin WebSocket o sin APIs' : 'ninguna',
      n('error') ? 'var(--error)' : '',
    )
    + kpi(
      'Con avisos',
      n('aviso'),
      'reconectando, APIs con fallas o errores JS',
      n('aviso') ? 'var(--aviso)' : '',
    )
    + kpi(
      'WebSocket desconectado',
      sinWs,
      'pantallas con al menos uno caído',
      sinWs ? 'var(--error)' : '',
    )
    + kpi(
      'Errores de JavaScript',
      numero(errores),
      'última hora, todas las pantallas',
      errores ? 'var(--aviso)' : '',
    );
}

// ---- Incidentes ----------------------------------------------------

function incidenteHtml(i) {
  const contexto = `· ${esc(i.tipo)} · ${esc(cap(i.servidor))}`
    + ` · desde ${horaMinuto(i.inicio)}`;
  const sugerencia = i.sugerencia ? chico(`👉 ${esc(i.sugerencia)}`) : '';
  const lista = esc(i.apis.slice(0, 8).join(', '));
  const mas = i.apis.length > 8 ? '…' : '';
  const varias = i.apis.length > 1
    ? chico(`${i.apis.length} pantallas: ${lista}${mas}`)
    : '';
  return `<div class="incidente ${i.nivel}">
    <b>${esc(i.titulo)} ${enLinea(contexto)}</b>
    ${chico(esc(i.causa))}${sugerencia}${varias}
  </div>`;
}

export const incidentesHtml = (incs) => incs.map(incidenteHtml).join('');

// ---- Tabla ---------------------------------------------------------

function ticketsTxt(t) {
  if (!t) return '';
  const ultimo = t.ultimo ? ` · último ${hace(t.ultimo)}` : '';
  const fallidas = t.fallidas15 ? ` · ${rojo(`${t.fallidas15} fallidas`)}` : '';
  return chico(`🎫 ${plural(t.hoy, 'ticket', 'tickets')} hoy`
    + `${ultimo}${fallidas}`);
}

function idsTxt(ids) {
  return Object.entries(ids)
    .map(([k, v]) => `${esc(k)} ${esc(v)}`)
    .join(' · ');
}

function celdaPantalla(p) {
  const demo = p.demo ? ` ${enLinea('(demo)')}` : '';
  const ids = Object.keys(p.ids).length ? ` · ${idsTxt(p.ids)}` : '';
  return `<span class="nombre">${esc(p.nombre)}</span>${demo}`
    + chico(`${esc(p.nombreTipo)}${ids}`) + ticketsTxt(p.tickets);
}

const alto = (activo, txt) =>
  `<span class="${activo ? 'alto' : ''}">${txt}</span>`;

function filaPantalla(p) {
  const porServidor = p.porServidor
    ? chico('la caída es del servidor, no de la pantalla')
    : '';
  const memoria = p.memoriaMB != null
    ? alto(p.memoriaMB > 350, `${p.memoriaMB} MB`)
    : '—';
  const bloqueo = p.bloqueoMaxMs != null
    ? alto(p.bloqueoMaxMs > 2000, ms(p.bloqueoMaxMs))
    : '—';
  const errores = p.errores60
    ? `<span class="alto">${p.errores60}</span>`
    : '0';
  const equipo = p.ids.ipEquipo ? chico(`equipo ${esc(p.ids.ipEquipo)}`) : '';
  return `<tr data-id="${esc(p.id)}" style="cursor:pointer">
    <td>${celdaPantalla(p)}</td>
    <td><span class="estado ${p.nivel}">${esc(p.detalle)}</span>`
    + `${porServidor}</td>
    <td>${celdaSockets(p)}</td>
    <td>${celdaAudio(p)}</td>
    <td>${celdaLlamadas(p)}</td>
    <td>${hace(p.ultimoLatido)}${chico(`abierta ${hace(p.abiertaDesde)}`)}</td>
    <td class="num">${ms(p.carga?.totalMs)}</td>
    <td class="num">${errores}</td>
    <td class="num">${memoria}</td>
    <td class="num">${bloqueo}</td>
    <td class="mono">${esc(p.ip)}${equipo}</td>
  </tr>`;
}

function filaGrupo(srv, ps) {
  const malas = ps.filter((p) => p.nivel === 'error').length;
  const problemas = malas
    ? ` · <span style="color:var(--error)">${malas} con problemas</span>`
    : '';
  return `<tr class="grupo"><td colspan="11">${esc(cap(srv))}`
    + `<span class="cuenta">${ps.length} pantallas${problemas}</span>`
    + '</td></tr>';
}

export const filaVacia = (txt) =>
  `<tr><td colspan="11" class="vacio">${txt}</td></tr>`;

export function tablaHtml(lista, hayPantallas) {
  const html = agruparPorServidor(lista)
    .map(([srv, ps]) => filaGrupo(srv, ps) + ps.map(filaPantalla).join(''))
    .join('');
  if (html) return html;
  return filaVacia(hayPantallas
    ? 'Nada que mostrar con estos filtros.'
    : 'Todavía ninguna pantalla reporta. Agrega la línea de abajo en'
      + ' un front y ábrelo.');
}

// ---- Instalación ---------------------------------------------------

function urlBase(datos) {
  if (datos.urlPublica) return datos.urlPublica;
  if (!datos.puertoPublico) return location.origin;
  return `${location.protocol}//${location.hostname}:${datos.puertoPublico}`;
}

export function snippetTxt(datos) {
  const token = datos.conToken ? ' data-token="…"' : '';
  return `<script src="${urlBase(datos)}/rum.js" data-tipo="visor"`
    + ` data-claves="idVisor,idSector,ipEquipo"${token} defer></`
    + 'script>';
}

export function avisosInstalacion(datos) {
  const avisos = [];
  if (!datos.puertoPublico && !datos.urlPublica) {
    avisos.push('No hay un puerto público configurado'
      + ' (<code>rum.puerto</code>): las pantallas tendrían que llegar al'
      + ' puerto del panel, que no debería quedar abierto a internet.');
  }
  if (location.protocol === 'http:') {
    avisos.push('El monitor está en HTTP. Si el front se abre por'
      + ' <code>https://</code>, el navegador bloquea el reporte: activa'
      + ' <code>ssl</code> en servidores.json.');
  }
  return avisos;
}

