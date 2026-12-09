// Tarjeta de un servidor: encabezado, notas y lista de APIs.
import { cap, esc, hora, plural } from '../comun/formato.js';
import { agruparApis, apisConFalla, contarApis } from './dominio.js';
import { filaApiHtml } from './vista-api.js';

// Primera regla que aplica gana. Se extiende sumando reglas.
const REGLAS_ESTADO = [
  {
    aplica: (s) => s.mantencion,
    texto: (s) => `🔧 Hasta ${hora(s.mantencion.hasta)}`,
  },
  {
    aplica: (s, n) => !s.apis.length || n.caidas === n.visibles,
    texto: () => 'Caído',
  },
  {
    aplica: (s, n) => n.caidas,
    texto: (s, n) => plural(n.caidas, 'caída', 'caídas'),
  },
  {
    aplica: (s, n) => n.avisos,
    texto: (s, n) => `${n.avisos} con aviso`,
  },
  { aplica: () => true, texto: () => 'Todo OK' },
];

function estadoTxt(srv, cuenta) {
  return REGLAS_ESTADO.find((r) => r.aplica(srv, cuenta))
    .texto(srv, cuenta);
}

// Al pasar el mouse por una tarjeta contraída: qué falla y por qué.
function tooltipServidor(srv) {
  const fallas = apisConFalla(srv);
  if (!fallas.length) return 'Clic para ver sus APIs';
  const linea = (a) => {
    const donde = a.servicio ? ` /${a.servicio}` : ` :${a.puerto}`;
    return `• ${a.nombre}${donde}: ${a.error.titulo}`;
  };
  return `${fallas.map(linea).join('\n')}\n\nClic para ver el detalle`;
}

function faltanteHtml(f) {
  const donde = f.puerto ? `:${f.puerto}` : `/${esc(f.servicio)}`;
  return `<b>${esc(f.nombre)}</b> ${donde} (${f.cuantos}/${f.de})`;
}

function notaDerivaHtml(srv) {
  const faltantes = srv.deriva?.faltantes || [];
  if (!faltantes.length) return '';
  const cuales = faltantes.length === 1
    ? 'esta API, que tienen'
    : 'estas APIs, que tienen';
  return `<li class="nota-deriva">⚠ No se vigilan ${cuales} los demás`
    + ` servidores: ${faltantes.map(faltanteHtml).join(', ')}.`
    + ' Puedes sumarlas en la pestaña'
    + ' <a href="/servidores">Servidores</a>.</li>';
}

function notaMantencionHtml(srv) {
  const m = srv.mantencion;
  if (!m) return '';
  const motivo = m.motivo ? ` · ${esc(m.motivo)}` : '';
  return '<li class="nota-mantencion">🔧 En mantención desde'
    + ` ${hora(m.desde)} hasta ${hora(m.hasta)}${motivo}.`
    + ' Sus fallas no generan incidentes ni cuentan para la'
    + ' disponibilidad.</li>';
}

function seccionHtml(titulo, apis) {
  if (!apis.length) return '';
  return `<li class="seccion">${titulo}</li>`
    + apis.map(filaApiHtml).join('');
}

const SIN_PUERTOS = '<li class="vacio">Sin puertos accesibles. Usa'
  + ' "Re-detectar" en la pestaña Servidores o revisa el firewall.</li>';

function filasHtml(srv, apis) {
  if (!srv.apis.length) return SIN_PUERTOS;
  const g = agruparApis(apis);
  const puertoGw = g.gateway[0]?.puerto;
  return notaMantencionHtml(srv)
    + g.directas.map(filaApiHtml).join('')
    + seccionHtml('MongoDB', g.mongo)
    + seccionHtml(`Vía gateway :${puertoGw}`, g.gateway)
    + notaDerivaHtml(srv);
}

function sslHtml(srv) {
  const nivel = srv.ssl?.nivel;
  if (!nivel || nivel === 'ok') return '';
  const dias = srv.ssl.dias;
  const txt = dias < 0 ? 'SSL vencido' : `SSL ${dias} d`;
  return ` <span class="ssl ${nivel}" title="Certificado SSL">🔒 ${txt}</span>`;
}

function encabezadoHtml(srv) {
  const n = contarApis(srv);
  const demo = srv.demo ? '<span class="etiqueta-demo">DEMO</span>' : '';
  return `<div class="srv-head" title="${esc(tooltipServidor(srv))}">
    <span class="punto"></span>
    <h2><span class="nombre-srv">${esc(cap(srv.nombre))}</span>${demo}</h2>
    <span class="host">${esc(srv.host)}${sslHtml(srv)}</span>
    <span class="cuenta">${n.ok}/${n.visibles} OK</span>
    <span class="estado-txt">${estadoTxt(srv, n)}</span>
  </div>`;
}

export function tarjetaServidorHtml(srv, apis, abierto) {
  const clase = `srv ${srv.nivel} ${abierto ? 'abierto' : 'cerrado'}`;
  return `<section class="${clase}" data-srv="${esc(srv.nombre)}">
    ${encabezadoHtml(srv)}
    <ul class="lista">${filasHtml(srv, apis)}</ul>
  </section>`;
}
