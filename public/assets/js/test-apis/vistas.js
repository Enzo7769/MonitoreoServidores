// HTML de "Test de APIs": indicadores, tabla y versiones.
import { cap, duracionCorta, esc } from '../comun/formato.js';
import { esHttpVisible, esWs, tieneContrato } from './dominio.js';

const chico = (txt) => `<span class="chico">${txt}</span>`;
const tono = (activo, variable, txt) =>
  `<span style="color:${activo ? `var(${variable})` : 'inherit'}">`
  + `${txt}</span>`;
const etiqueta = (clase, txt, titulo = '') => {
  const attr = titulo ? ` title="${titulo}"` : '';
  return `<span class="etiqueta-contrato ${clase}"${attr}>${txt}</span>`;
};

// ---- Indicadores ---------------------------------------------------

function kpi(nombre, valor, nota, extra = '') {
  return `<div class="kpi"><div class="etiqueta">${nombre}</div>`
    + `<div class="valor">${valor}</div><div class="nota">${nota}</div>`
    + `${extra}</div>`;
}

export function kpisHtml(n) {
  const barra = `<div class="barra"><i style="width:${n.cobertura}%"></i>`
    + '</div>';
  return kpi('APIs con contrato',
    `${n.conContrato}<small> / ${n.total}</small>`,
    `${n.cobertura} % de cobertura`, barra)
    + kpi('MongoDB responde', n.mongoOk, 'según las propias APIs')
    + kpi('MongoDB con problemas',
      tono(n.mongoMal, '--error', n.mongoMal),
      n.mongoMal ? 'APIs sin base de datos' : 'ninguna')
    + kpi('Reinicios detectados',
      tono(n.reinicios, '--aviso', n.reinicios),
      'desde que arrancó el monitor')
    + kpi('Servicios con versiones distintas',
      tono(n.distintas, '--aviso', n.distintas),
      'mismo servicio, distinto commit');
}

// ---- Celdas --------------------------------------------------------

function celdaContrato(a) {
  if (esWs(a)) {
    return etiqueta('na', 'n/a · Socket.IO',
      'Los WebSockets se validan con una sesión Socket.IO real');
  }
  if (a.nivel === 'pendiente') return etiqueta('na', '—');
  if (tieneContrato(a)) return etiqueta('si', '✓ dts-health/1');
  return etiqueta('no', 'Sin contrato', 'Esta API todavía no responde'
    + ' /api/health/detalle: solo se sabe si está viva');
}

function celdaMongo(a) {
  if (!a.contrato) return chico('—');
  const m = a.contrato.dependencias?.mongo;
  if (!m) return chico('no usa');
  const txt = m.estado === 'ok' ? `✓ ${m.ms} ms` : esc(m.detalle);
  return `<span class="dep ${m.estado}">${txt}</span>`;
}

function celdaVersion(a) {
  const c = a.contrato;
  if (!c) return chico('—');
  const version = c.version ? `v${esc(c.version)} · ` : '';
  const commit = c.commit ? esc(c.commit.slice(0, 7)) : 'sin commit';
  const rama = c.rama ? chico(`rama ${esc(c.rama)}`) : '';
  return `<span class="mono">${version}${commit}</span>${rama}`;
}

function celdaEstado(a) {
  const clase = a.nivel === 'pendiente' ? 'pend' : a.nivel;
  const causa = a.error?.causa && a.nivel !== 'ok'
    ? `<span class="chico" style="max-width:320px">`
      + `${esc(a.error.causa)}</span>`
    : '';
  return `<span class="estado ${clase}">${esc(a.detalle)}</span>${causa}`;
}

function celdaReinicios(a) {
  if (a.reinicios) {
    return `<span class="reinicio" title="Último:`
      + ` ${esc(a.ultimoReinicio)}">↻ ${a.reinicios}</span>`;
  }
  return a.contrato ? '0' : '—';
}

// ---- Tabla ---------------------------------------------------------

function filaApi(s, a) {
  const c = a.contrato;
  const donde = a.servicio ? `/${esc(a.servicio)}` : `:${a.puerto}`;
  const renombrada = a.nombreCatalogo && a.nombreCatalogo !== a.nombre
    ? chico(`catálogo: ${esc(a.nombreCatalogo)}`)
    : '';
  const uptime = c?.uptimeSegundos != null
    ? duracionCorta(c.uptimeSegundos)
    : '—';
  return `<tr>
    <td><span class="api">${esc(a.nombre)}</span>`
    + ` <span class="donde">${donde}</span>${renombrada}</td>
    <td>${celdaContrato(a)}</td>
    <td>${celdaEstado(a)}</td>
    <td>${celdaMongo(a)}</td>
    <td>${celdaVersion(a)}</td>
    <td class="num">${uptime}</td>
    <td class="num">${celdaReinicios(a)}</td>
    <td class="num">${c?.memoriaMB?.rss ? `${c.memoriaMB.rss} MB` : '—'}</td>
    <td class="num">${a.ms != null ? `${a.ms} ms` : '—'}</td>
    <td><button class="secundario" data-probar="${esc(s.nombre)}"`
    + ` data-id="${esc(a.id)}">Probar</button></td>
  </tr>`;
}

function filaGrupo(s, http) {
  const con = http.filter(tieneContrato).length;
  return `<tr class="grupo"><td colspan="10">${esc(cap(s.nombre))}`
    + `${s.demo ? ' (demo)' : ''}<span class="host">${esc(s.host)}</span>
    <button class="secundario" data-probar-servidor="${esc(s.nombre)}">`
    + `Probar todo el servidor</button>
    <span class="cobertura">${con}/${http.length} con contrato</span>`
    + '</td></tr>';
}

export function tablaHtml(servidores, filtro, apisDe) {
  const html = servidores
    .filter((s) => filtro.aceptaServidor(s))
    .map((s) => {
      const apis = filtro.apis(s);
      if (!apis.length) return '';
      const http = apisDe(s).filter(esHttpVisible);
      return filaGrupo(s, http) + apis.map((a) => filaApi(s, a)).join('');
    })
    .join('');
  return html || '<tr><td colspan="10" class="vacio">Nada que mostrar con'
    + ' estos filtros.</td></tr>';
}

// ---- Versiones -----------------------------------------------------

function versionHtml(v) {
  const distinta = v.commits.size > 1;
  const aviso = distinta
    ? `<span class="estado aviso">${v.commits.size} versiones</span>`
    : '';
  const commits = [...v.commits.entries()]
    .sort((a, b) => b[1].servidores.length - a[1].servidores.length)
    .map(([commit, d]) => {
      const rama = d.rama ? ` (${esc(d.rama)})` : '';
      return `<li><span class="mono">${esc(commit.slice(0, 7))}</span>`
        + `${rama}: ${d.servidores.map(esc).join(', ')}</li>`;
    })
    .join('');
  return `<div class="version ${distinta ? 'distinta' : ''}">
    <h3>${esc(v.servicio)} ${aviso}</h3>
    <ul>${commits}</ul>
  </div>`;
}

export function versionesHtml(lista) {
  if (lista.length) return lista.map(versionHtml).join('');
  return '<p class="vacio">Todavía ninguna API responde con el contrato'
    + ' de health. Aparecerán aquí cuando se desplieguen con'
    + ' <code>/api/health/detalle</code>.</p>';
}

export function opcionesServidorHtml(servidores, actual) {
  return '<option value="">Todos los servidores</option>'
    + servidores.map((s) => {
      const sel = s.nombre === actual ? 'selected' : '';
      return `<option value="${esc(s.nombre)}" ${sel}>`
        + `${esc(cap(s.nombre))}</option>`;
    }).join('');
}
