// HTML de la página SLO: ventana del mes, indicadores y tablas.
import { cap, esc, fechaHora, plural } from '../comun/formato.js';
import { burnTexto, dur, pct, pctObjetivo } from './formato-slo.js';

const ESTADO = Object.freeze({
  ok: 'Cumpliendo',
  riesgo: 'En riesgo',
  agotado: 'Incumplido',
});
const ALERTA = Object.freeze({
  agotado: 'Presupuesto agotado',
  critica: 'Consumo muy rápido (1 h)',
  alta: 'Consumo rápido (6 h)',
  lenta: 'No alcanza el mes (3 d)',
});

const chico = (txt) => `<span class="chico">${txt}</span>`;
const color = (activo, variable) =>
  (activo ? `var(${variable})` : 'inherit');

// ---- Ventana del mes -----------------------------------------------

function avisoCobertura(datos, desde) {
  if (datos.coberturaPct >= 95) return '';
  return '<div class="aviso-datos">⚠ El monitor no tiene datos de todo'
    + ` el mes (empezó a guardar el ${desde}). La disponibilidad se`
    + ' calcula solo sobre el tiempo con datos; los días sin datos no'
    + ' cuentan como buenos ni malos.</div>';
}

function cicloExcluido(c) {
  return `${fechaHora(c.t)}: ${c.caidas} de ${c.total} APIs`
    + ` en ${c.servidores} de ${c.deServidores} servidores`;
}

function avisoExcluidos(datos) {
  const ciclos = datos.ciclosExcluidos || [];
  if (!ciclos.length) return '';
  const cuantas = plural(ciclos.length, 'revisión', 'revisiones');
  return `<div class="aviso-datos">ⓘ Se excluyeron ${cuantas} en que`
    + ' fallaron casi todas las APIs de varios servidores a la vez'
    + ` (${ciclos.map(cicloExcluido).join('; ')}).`
    + ' Es casi seguro un corte de red del propio monitor, así que no'
    + ' se descuenta del presupuesto de ninguna API.</div>';
}

export function ventanaHtml(datos) {
  const v = datos.ventana;
  const desde = fechaHora(datos.datosDesde);
  const quedan = v.quedanMs ? ` · quedan ${dur(v.quedanMs)}` : ' · mes cerrado';
  const avance = Math.min(100, v.transcurridoPct);
  return `<div class="fila">
      <span><b>${esc(cap(v.etiqueta))}</b> · transcurrido`
    + ` ${pct(v.transcurridoPct, 0)}${quedan}</span>
      <span>Datos desde ${desde} · cobertura`
    + ` ${pct(datos.coberturaPct, 0)} del mes transcurrido</span>
    </div>
    <div class="progreso"><i style="width:${avance}%"></i></div>
    ${avisoCobertura(datos, desde)}${avisoExcluidos(datos)}`;
}

// ---- Indicadores ---------------------------------------------------

function kpi(etiqueta, valor, nota, tono = '') {
  const estilo = tono ? `color:${tono}` : '';
  return `<div class="kpi"><div class="etiqueta">${etiqueta}</div>`
    + `<div class="valor" style="${estilo}">${valor}</div>`
    + `<div class="nota">${nota}</div></div>`;
}

export function kpisHtml(datos, filtroSrv) {
  const v = datos.ventana;
  const todas = datos.apis
    .filter((f) => !filtroSrv || f.servidor === filtroSrv);
  const n = (e) => todas.filter((f) => f.estado === e).length;
  const observado = todas.reduce((s, f) => s + f.observadoMs, 0);
  const malo = todas.reduce((s, f) => s + f.consumidoMs, 0);
  const objetivo = datos.objetivoPorDefecto;
  const permitido = (1 - objetivo / 100) * (v.hasta - v.desde);
  return kpi(
    'Disponibilidad del mes',
    observado ? pct((1 - malo / observado) * 100, 3) : '—',
    filtroSrv ? cap(filtroSrv) : 'todas las APIs',
  )
    + kpi(
      'Cumpliendo el SLO',
      `${n('ok')}<small> / ${todas.length}</small>`,
      'APIs dentro de su presupuesto',
      n('ok') === todas.length ? 'var(--ok)' : '',
    )
    + kpi(
      'En riesgo',
      n('riesgo'),
      'gastan el presupuesto demasiado rápido',
      n('riesgo') ? 'var(--aviso)' : '',
    )
    + kpi(
      'Incumplidas',
      n('agotado'),
      'presupuesto del mes agotado',
      n('agotado') ? 'var(--error)' : '',
    )
    + kpi(
      'Objetivo por defecto',
      pctObjetivo(objetivo),
      `${dur(permitido)} de caída permitida al mes`,
    );
}

// ---- Tabla por API -------------------------------------------------

function restanteTxt(f) {
  if (f.restanteMs >= 0) {
    return `Quedan <b>${dur(f.restanteMs)}</b> de ${dur(f.permitidoMs)}`;
  }
  return '<b style="color:var(--error)">Se pasó por'
    + ` ${dur(-f.restanteMs)}</b> (permitido ${dur(f.permitidoMs)})`;
}

function colorProyeccion(f) {
  if (f.proyeccionPct > 100) {
    return f.estado === 'ok' ? 'var(--aviso)' : 'var(--error)';
  }
  return f.proyeccionPct > 75 ? 'var(--aviso)' : 'inherit';
}

function proyeccionTxt(f) {
  if (f.proyeccionPct == null) return chico('falta 1 día de datos');
  const antiguas = f.proyeccionPct > 100 && f.estado === 'ok'
    ? chico('fallas antiguas; los últimos 3 días van bien')
    : '';
  return `<span style="color:${colorProyeccion(f)}" title="Si el resto`
    + ' del mes fallara al mismo ritmo promedio que hasta ahora">'
    + `${Math.round(f.proyeccionPct)} % del presupuesto</span>${antiguas}`;
}

function estadoTxt(f) {
  const alerta = f.alerta && f.alerta !== 'agotado'
    ? chico(ALERTA[f.alerta])
    : '';
  return `<span class="estado ${f.estado}">${ESTADO[f.estado]}</span>`
    + alerta;
}

function filaApi(f, indice) {
  const usado = Math.min(100, f.consumidoPct);
  const b = f.burnRate;
  return `<tr class="fila-api" data-i="${indice}">
    <td><span class="api">${esc(f.nombre)}</span>`
    + `${chico(esc(cap(f.servidor)))}</td>
    <td class="num">${pctObjetivo(f.objetivo)}</td>
    <td class="num">${pct(f.disponibilidad, 3)}</td>
    <td class="presupuesto"><div class="pista">`
    + `<span class="usado ${f.estado}" style="width:${usado}%"></span></div>
      <div class="texto">${restanteTxt(f)}`
    + ` · usado ${Math.round(f.consumidoPct)} %</div></td>
    <td class="num">${proyeccionTxt(f)}</td>
    <td class="burn">${burnTexto(b.h1)} · ${burnTexto(b.h6)}`
    + ` · ${burnTexto(b.d3)}</td>
    <td>${estadoTxt(f)}</td>
  </tr>`;
}

export const filaVacia = (txt) =>
  `<tr><td colspan="7" class="vacio">${txt}</td></tr>`;

export function filasApisHtml(datos, apis, soloRiesgo) {
  if (!apis.length) {
    return filaVacia(soloRiesgo
      ? '✓ Ninguna API en riesgo.'
      : 'Sin datos para este mes.');
  }
  return apis.map((f) => filaApi(f, datos.apis.indexOf(f))).join('');
}

// ---- Por servidor --------------------------------------------------

function filaServidor(s) {
  return `<tr><td>${esc(cap(s.servidor))}</td>
    <td class="num">${pct(s.disponibilidad, 3)}</td>
    <td class="num">${s.apis}</td>
    <td class="num" style="color:${color(s.enRiesgo, '--aviso')}">`
    + `${s.enRiesgo}</td>
    <td class="num" style="color:${color(s.agotadas, '--error')}">`
    + `${s.agotadas}</td></tr>`;
}

export function servidoresHtml(servidores, filtroSrv) {
  const disp = (s) => s.disponibilidad ?? 100;
  return servidores
    .filter((s) => !filtroSrv || s.servidor === filtroSrv)
    .sort((a, b) => disp(a) - disp(b))
    .map(filaServidor)
    .join('');
}

export function opcionesServidorHtml(apis, elegido) {
  const nombres = [...new Set(apis.map((f) => f.servidor))].sort();
  return '<option value="">Todos los servidores</option>'
    + nombres.map((s) => {
      const sel = s === elegido ? 'selected' : '';
      return `<option value="${esc(s)}" ${sel}>${esc(cap(s))}</option>`;
    }).join('');
}
