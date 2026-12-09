// Contenido del diálogo de detalle de una pantalla. Cada sección
// es una función; para sumar una se agrega a SECCIONES.
import { encabezados } from '../comun/dom.js';
import { esc } from '../comun/formato.js';
import { fecha, hace, ms } from './formato-pantallas.js';

const TIPO_EVENTO = Object.freeze({
  nueva: '🆕',
  carga: '🔄',
  'socket-ok': '🟢',
  'socket-caido': '🔴',
  'llamada-falla': '⛔',
  'audio-falla': '🔇',
  error: '⚠️',
  cierre: '⏹',
});

const chico = (txt, clase = '') =>
  `<span class="chico ${clase}">${txt}</span>`;
const celdaChica = (txt) =>
  `<td class="chico" style="display:table-cell">${txt}</td>`;
const vacio = (txt) => `<p class="vacio">${txt}</p>`;
const tabla = (cab, filas) => `<table>${encabezados(cab)}`
  + `<tbody>${filas.join('')}</tbody></table>`;
const estado = (ok, txt) =>
  `<span class="estado ${ok ? 'ok' : 'error'}">${txt}</span>`;

function conteo(fallos, ok, verbo, fuerte) {
  const estilo = fuerte ? 'color:var(--error);font-weight:700'
    : 'color:var(--error)';
  const malos = fallos
    ? `<span style="${estilo}">${fallos} ${verbo}</span> / `
    : '';
  return `<td class="num">${malos}${ok} ok</td>`;
}

const ultimoFallo = (x) => (x.ultimoFallo
  ? `${esc(x.error)}${chico(hace(x.ultimoFallo))}`
  : '—');

// ---- Secciones -----------------------------------------------------

function identificacion(ids) {
  const txt = Object.entries(ids)
    .map(([k, v]) => `${esc(k)}: <b>${esc(v)}</b>`)
    .join(' · ');
  return txt || '—';
}

function datosHtml(p) {
  const carga = p.carga
    ? `${ms(p.carga.totalMs)} total · servidor ${ms(p.carga.ttfbMs)}`
      + ` · DOM ${ms(p.carga.domMs)}`
    : '—';
  const abierta = p.abiertaDesde
    ? `${hace(p.abiertaDesde)} · ${p.cargas} cargas registradas`
    : '—';
  return `<h4>Datos</h4>
    <dl class="datos">
      <dt>Tipo</dt><dd>${esc(p.nombreTipo)}</dd>
      <dt>Identificación</dt><dd>${identificacion(p.ids)}</dd>
      <dt>Página</dt><dd class="mono">${esc(p.pagina)}</dd>
      <dt>IP pública</dt><dd class="mono">${esc(p.ip)}</dd>
      <dt>Navegador</dt><dd class="chico" style="display:inline">`
    + `${esc(p.ua)}</dd>
      <dt>Visto por primera vez</dt><dd>${fecha(p.primeraVez)}</dd>
      <dt>Último reporte</dt>`
    + `<dd>${fecha(p.ultimoLatido)} (${hace(p.ultimoLatido)})</dd>
      <dt>Página abierta</dt><dd>${abierta}</dd>
      <dt>Última carga</dt><dd>${carga}</dd>
      <dt>Id del equipo</dt><dd class="mono">${esc(p.id)}</dd>
    </dl>`;
}

function ticketsHtml(p) {
  const t = p.tickets;
  if (!t) return '';
  const ultimo = t.ultimo ? `${fecha(t.ultimo)} (${hace(t.ultimo)})` : '—';
  return `<h4>Tickets</h4><dl class="datos">
      <dt>Impresos hoy</dt><dd><b>${t.hoy}</b></dd>
      <dt>Último impreso</dt><dd>${ultimo}</dd>
      <dt>Impresiones fallidas</dt><dd>${t.fallidas15} en 15 min`
    + ` · ${t.fallidas60} en la última hora</dd>
    </dl><p class="chico">Se cuentan desde el log de la aplicación;`
    + ' el contenido de los tickets no se lee ni se envía.</p>';
}

function componentesHtml(p) {
  if (!p.componentes.length) return '';
  const filas = p.componentes.map((c) => {
    const txt = `${c.ok ? 'Responde' : 'No responde'} ${hace(c.desde)}`;
    return `<tr><td>${esc(c.nombre)}</td><td>${estado(c.ok, txt)}</td>`
      + `${celdaChica(esc(c.error) || '—')}</tr>`;
  });
  return '<h4>Componentes del equipo</h4>'
    + tabla([['Componente'], ['Estado'], ['Detalle']], filas);
}

function socketsHtml(p) {
  const titulo = '<h4>WebSockets</h4>';
  if (!p.sockets.length) {
    return titulo + vacio('Esta página no abrió WebSockets'
      + ' (o rum.js cargó después de crearlos).');
  }
  const filas = p.sockets.map((s) => {
    const txt = `${s.ok ? 'Conectado' : 'Desconectado'} ${hace(s.desde)}`;
    return `<tr><td>${esc(s.nombre)}${chico(esc(s.url), 'mono')}</td>`
      + `<td>${estado(s.ok, txt)}</td><td class="num">${s.caidas}</td>`
      + `${celdaChica(esc(s.error) || '—')}</tr>`;
  });
  return titulo + tabla(
    [['Destino'], ['Estado'], ['Caídas', 'num'], ['Último error']],
    filas,
  );
}

function audioHtml(p) {
  const titulo = '<h4>Audio</h4>';
  if (!p.audio.length) {
    return titulo
      + vacio('Todavía no ha sonado nada desde que se abrió la página.');
  }
  const filas = p.audio.map((a) => {
    const voz = a.voz ? chico(esc(a.voz)) : '';
    const src = a.src ? chico(esc(a.src), 'mono') : '';
    return `<tr><td><b>${esc(a.nombreTipo)}</b>${voz}${src}</td>`
      + conteo(a.fallos, a.ok, 'fallaron', true)
      + conteo(a.fallos60, a.ok60, 'fallaron', false)
      + `<td>${a.ultimoOk ? hace(a.ultimoOk) : '—'}</td>`
      + `<td>${ultimoFallo(a)}</td></tr>`;
  });
  return titulo + tabla([
    ['Tipo'], ['15 min', 'num'], ['Última hora', 'num'],
    ['Último que sonó'], ['Último fallo'],
  ], filas);
}

const esSabina = (v) => /sabina/i.test(v);

function vocesHtml(p) {
  const titulo = '<h4>Voces instaladas en el equipo</h4>';
  if (!p.voces.length) return titulo + vacio('El navegador no informó voces.');
  const items = p.voces.map((v) => {
    const estilo = esSabina(v)
      ? ' style="color:var(--ok);font-weight:700"'
      : '';
    return `<li${estilo}>${esc(v)}</li>`;
  }).join('');
  const sinSabina = p.voces.some(esSabina)
    ? ''
    : '<p class="chico" style="color:var(--aviso)">No tiene la voz'
      + ' Microsoft Sabina (Español México).</p>';
  return titulo + '<ul class="chico"'
    + ' style="display:block;margin:0;padding-left:18px">'
    + `${items}</ul>${sinSabina}`;
}

function llamadasHtml(p) {
  const titulo = '<h4>Llamadas a APIs</h4>';
  if (!p.llamadas.length) {
    return titulo + vacio('Sin llamadas registradas en la última hora.');
  }
  const filas = p.llamadas.map((l) =>
    `<tr><td><b>${esc(l.metodo)}</b> ${esc(l.nombre)}`
    + ` <span class="mono">${esc(l.ruta)}</span>`
    + `${chico(esc(l.url), 'mono')}</td>`
    + conteo(l.fallos5, l.ok5, 'fallan', true)
    + conteo(l.fallos60, l.ok60, 'fallan', false)
    + `<td>${ultimoFallo(l)}</td></tr>`);
  return titulo + tabla([
    ['Endpoint'], ['5 min', 'num'], ['Última hora', 'num'],
    ['Último error'],
  ], filas);
}

function errorJs(e) {
  const nivel = e.nivel
    ? `<span class="estado ${e.nivel === 'error' ? 'error' : 'aviso'}">`
      + `${e.nivel === 'error' ? 'ERROR' : 'WARNING'}</span> `
    : '';
  const origen = `${esc(e.src)}${e.linea ? `:${e.linea}` : ''}`;
  return `<tr><td>${nivel}<span class="mono">${esc(e.msg)}</span>`
    + `${chico(origen)}</td><td class="num">${e.n}</td>`
    + `<td>${hace(e.ultima)}</td></tr>`;
}

function erroresHtml(p) {
  const titulo = '<h4>Errores de JavaScript</h4>';
  if (!p.errores.length) return titulo + vacio('Sin errores. 🎉');
  return titulo + tabla(
    [['Error'], ['Veces', 'num'], ['Último']],
    p.errores.map(errorJs),
  );
}

function eventosHtml(p) {
  const titulo = '<h4>Últimos eventos</h4>';
  if (!p.eventos.length) return titulo + vacio('—');
  const filas = p.eventos.map((e) =>
    `<tr><td style="white-space:nowrap">${fecha(e.t)}</td>`
    + `<td>${TIPO_EVENTO[e.tipo] || '•'} ${esc(e.detalle)}</td></tr>`);
  return `${titulo}<table><tbody>${filas.join('')}</tbody></table>`;
}

const SECCIONES = [
  datosHtml, ticketsHtml, componentesHtml, socketsHtml, audioHtml,
  vocesHtml, llamadasHtml, erroresHtml, eventosHtml,
];

export function detalleHtml(p) {
  return SECCIONES.map((seccion) => seccion(p)).join('');
}

export function subtituloHtml(p) {
  return `<span class="estado ${p.nivel}">${esc(p.detalle)}</span>`;
}
