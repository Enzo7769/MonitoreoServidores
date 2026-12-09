// HTML de la lista de servidores y de la vista previa al agregar.
import { cap, esc, fechaDia, hora, plural } from '../comun/formato.js';
import {
  faltantesParaVigilar,
  NOMBRE_TIPO,
  nombreDesdeHost,
  puertoDelTipo,
} from './dominio.js';

const estado = (clase, txt, titulo = '') => {
  const attr = titulo ? ` title="${titulo}"` : '';
  return `<span class="estado ${clase}"${attr}>${txt}</span>`;
};
const boton = (clase, atributos, txt) =>
  `<button class="${clase}" ${atributos}>${txt}</button>`;

export function vistaPreviaHtml(host, tipo) {
  return `Se agregará como <b>${esc(cap(nombreDesdeHost(host)))}</b>`
    + ` (${esc(host)}) · ${NOMBRE_TIPO[tipo]}${puertoDelTipo(tipo)}`;
}

function sslTexto(c) {
  if (!c || c.dias == null) return estado('pend', '—');
  if (c.dias < 0) return estado('error', 'Vencido');
  const invalidos = (c.invalidos || [])
    .map((i) => `:${i.puerto} ${i.problema}`).join('; ');
  const extra = invalidos ? ` · ${invalidos}` : '';
  const titulo = `Vence el ${fechaDia(c.venceEl)} · ${esc(c.emisor || '')}`;
  return estado(c.nivel, `${c.dias} días${esc(extra)}`, titulo);
}

// APIs que tienen los demás servidores del mismo tipo y este no:
// no se están vigilando.
function derivaHtml(s) {
  const f = s.deriva?.faltantes || [];
  if (!f.length) return '';
  const lista = f.map((x) => {
    const donde = x.puerto ? `:${x.puerto}` : `/${esc(x.servicio)}`;
    return `${esc(x.nombre)} ${donde}`;
  }).join(', ');
  const datos = esc(JSON.stringify(faltantesParaVigilar(f)));
  const cuantas = f.length === 1 ? 'una API' : `${f.length} APIs`;
  const titulo = 'Sumarlas al monitoreo: si no están corriendo,'
    + ' aparecerán en rojo';
  return `<div class="deriva">⚠ No se vigila ${cuantas} que tienen los`
    + ` demás: ${lista}
    ${boton('secundario', `data-vigilar="${esc(s.nombre)}"`
      + ` data-faltantes="${datos}" title="${titulo}"`, 'Vigilar')}</div>`;
}

function mongoHtml(s) {
  if (s.demo) return estado('pend', '—');
  const on = !!s.mongo?.activo;
  const puerto = s.mongo?.puerto || 27017;
  const titulo = on
    ? `Se hace ping a MongoDB en ${s.mongo.host}:${puerto}.`
      + ' Clic para apagarlo.'
    : 'Apagado: no se revisa MongoDB de este servidor.'
      + ' Clic para activarlo (puerto 27017).';
  const atributos = `data-mongo="${esc(s.nombre)}"`
    + ` data-activo="${on ? '1' : '0'}" title="${esc(titulo)}"`;
  return boton(`secundario${on ? ' mongo-on' : ''}`, atributos,
    on ? `Activo :${puerto}` : 'Apagado');
}

// Primera regla que aplica gana (se extiende sumando reglas).
const REGLAS_ESTADO = [
  {
    aplica: (s) => s.mantencion,
    html: (s) => estado('mant',
      `🔧 Mantención hasta ${hora(s.mantencion.hasta)}`),
  },
  {
    aplica: (s) => !s.total,
    html: () => estado('pend', 'Esperando revisión'),
  },
  {
    aplica: (s) => s.caidas === s.total,
    html: () => estado('error', 'Caído'),
  },
  {
    aplica: (s) => s.caidas,
    html: (s) => estado('error', plural(s.caidas, 'caída', 'caídas')),
  },
  {
    aplica: (s) => s.avisos,
    html: (s) => estado('aviso', plural(s.avisos, 'lenta', 'lentas')),
  },
  {
    aplica: () => true,
    html: (s) => estado('ok', `${s.ok}/${s.total} OK`),
  },
];

const estadoTexto = (s) => REGLAS_ESTADO.find((r) => r.aplica(s)).html(s);

function accionesHtml(s) {
  if (s.demo) {
    return boton('secundario', 'data-quitar-demo', 'Quitar demo');
  }
  const nombre = esc(s.nombre);
  const mantencion = s.mantencion
    ? boton('secundario', `data-fin-mantencion="${nombre}"`,
      'Terminar mantención')
    : boton('secundario', `data-mantencion="${nombre}"`
      + ' title="Silenciar mientras despliegan"', '🔧 Mantención');
  return mantencion
    + boton('secundario', `data-redetectar="${nombre}"`, 'Re-detectar')
    + boton('peligro', `data-eliminar="${nombre}"`
      + ` data-host="${esc(s.host)}"`, 'Eliminar');
}

function filaServidor(s) {
  const demo = s.demo ? ' <span class="etiqueta-demo">DEMO</span>' : '';
  const simulado = s.demo ? ' · simulado, no se guarda en MongoDB' : '';
  const puertoGw = s.puertoGateway ? ` :${s.puertoGateway}` : '';
  return `<tr>
    <td><b>${esc(cap(s.nombre))}</b>${demo}`
    + `<span class="host">${esc(s.host)}${simulado}</span></td>
    <td><span class="etiqueta-tipo">${NOMBRE_TIPO[s.tipo]}${puertoGw}`
    + `</span></td>
    <td class="num">${s.directas}</td>
    <td class="num">${s.viaGateway || '—'}</td>
    <td>${estadoTexto(s)}${derivaHtml(s)}</td>
    <td>${sslTexto(s.ssl)}</td>
    <td>${mongoHtml(s)}</td>
    <td><div class="acciones">${accionesHtml(s)}</div></td>
  </tr>`;
}

export const filaMensaje = (color, txt) =>
  `<tr><td colspan="8" style="color:var(${color})">${txt}</td></tr>`;

export function listaHtml(servidores) {
  return servidores.map(filaServidor).join('')
    || filaMensaje('--muted', 'No hay servidores.');
}
