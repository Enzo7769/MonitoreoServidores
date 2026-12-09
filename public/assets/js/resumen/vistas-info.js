// Paneles "Información del monitoreo" y "Tiempos y disponibilidad".
import {
  cap,
  cuentaRegresiva,
  esc,
  fechaDia,
  fechaHora,
  fmtMs,
  fmtPct,
  hace,
  promedio,
} from '../comun/formato.js';
import { apisMedidas, sslMasProximo } from './clasificacion.js';
import { ICONO } from './iconos.js';

function lista(filas) {
  return filas
    .map(([icono, clave, valor]) =>
      `<li>${icono}<b>${clave}</b><span>${valor}</span></li>`)
    .join('');
}

export function textoSsl(c) {
  if (!c || c.dias == null) return '<span class="cero">—</span>';
  if (c.dias < 0) return '<span class="badge error">Vencido</span>';
  const n = c.invalidos?.length;
  const extra = n ? ` · ${n} inválido${n === 1 ? '' : 's'}` : '';
  const titulo = `Vence el ${fechaDia(c.venceEl)} · ${esc(c.emisor || '')}`;
  return `<span class="badge ${c.nivel}" title="${titulo}">`
    + `${c.dias} días${extra}</span>`;
}

function ultimaRevision(estado) {
  const t = estado.actualizado;
  return t ? `${fechaHora(t)} (${hace(t)})` : '—';
}

function proximaRevision(estado) {
  if (!estado.proximaRevision) return '—';
  const reloj = cuentaRegresiva(estado.proximaRevision);
  return `en <span id="cuenta">${reloj}</span>`;
}

function seguimientoTxt(estado) {
  const seg = estado.seguimiento;
  if (seg?.activo) {
    return '<b class="activo">activo</b> · se revisan cada'
      + ` ${Math.round(seg.cadaSegundos)} s`;
  }
  const cada = Math.round(seg?.cadaSegundos || 60);
  return `en espera (se activa con una caída, cada ${cada} s)`;
}

export function infoMonitoreoHtml(estado, t) {
  const minutos = Math.round(estado.intervaloSegundos / 60);
  return lista([
    [ICONO.servidor, 'Servidores monitoreados:', t.total],
    [ICONO.api, 'APIs monitoreadas:', t.apisTotal],
    [ICONO.reloj, 'Frecuencia:', `cada ${minutos} minutos`],
    [ICONO.reloj, 'Última revisión:', ultimaRevision(estado)],
    [ICONO.reloj, 'Próxima revisión:', proximaRevision(estado)],
    [ICONO.reloj, 'Seguimiento de caídas:', seguimientoTxt(estado)],
    [
      ICONO.base,
      'Historial:',
      estado.mongo ? 'MongoDB conectado' : '⚠ sin conexión a MongoDB',
    ],
  ]);
}

function lentaTxt(lenta) {
  if (!lenta) return '—';
  return `${fmtMs(lenta.ms)} · ${esc(cap(lenta.servidor))}`
    + ` / ${esc(lenta.nombre)}`;
}

function sslTxt(srv) {
  if (!srv) return 'revisando…';
  return `${textoSsl(srv.ssl)} ${esc(cap(srv.nombre))}`;
}

export function msPromedio(servidores) {
  return promedio(apisMedidas(servidores).map((a) => a.ms));
}

export function infoTiemposHtml(t, analitica) {
  const medidas = apisMedidas(t.servidores);
  const lenta = medidas.sort((x, y) => y.ms - x.ms)[0];
  const k = analitica?.kpis;
  const prom = fmtMs(msPromedio(t.servidores));
  return lista([
    [ICONO.reloj, 'Tiempo de respuesta promedio:', prom],
    [ICONO.reloj, 'Respuesta más lenta:', lentaTxt(lenta)],
    [
      ICONO.candado,
      'Certificado SSL más próximo a vencer:',
      sslTxt(sslMasProximo(t.todos)),
    ],
    [
      ICONO.grafico,
      'Disponibilidad últimas 24 h:',
      k ? fmtPct(k.disponibilidad) : '—',
    ],
    [ICONO.grafico, 'Incidentes últimas 24 h:', k ? k.incidentes : '—'],
    [
      ICONO.grafico,
      'Revisiones guardadas (24 h):',
      analitica ? analitica.ciclos : '—',
    ],
  ]);
}
