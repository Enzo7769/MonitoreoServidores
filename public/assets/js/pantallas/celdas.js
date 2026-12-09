// Celdas de la tabla de pantallas: conexiones, audio y llamadas.
import { esc } from '../comun/formato.js';
import { hace, lapso } from './formato-pantallas.js';

const chico = (txt) => `<span class="chico">${txt}</span>`;
const insignia = (ok, titulo, txt) =>
  `<span class="ws ${ok ? 'ok' : 'caido'}" title="${titulo}">${txt}</span>`;

// "Red → UDT-tramites, API_TICKET (test.dts.lat:3020)"
// se acorta a "Red → test.dts.lat:3020".
const nombreCorto = (n) => n.replace(/^Red → .*\((.*)\)$/, 'Red → $1');

// WebSockets del front y componentes del equipo
// (la app, la impresora y la red de un tótem).
export function celdaSockets(p) {
  const componentes = p.componentes.map((c) =>
    ({ ...c, url: c.nombre, nombre: nombreCorto(c.nombre) }));
  const todos = [...componentes, ...p.sockets];
  if (!todos.length) return chico('ninguna');
  return todos.map((s) => {
    const titulo = esc(s.url) + (s.error ? ` — ${esc(s.error)}` : '');
    const desde = s.ok ? '' : ` · ${lapso(s.desde)}`;
    return insignia(s.ok, titulo, `${esc(s.nombre)}${desde}`);
  }).join('');
}

// Lo último que pasó con la voz, el sonido y el video
// (un fallo sin recuperarse = rojo).
function insigniaAudio(a) {
  const mudo = a.ultimoFallo && !(a.ultimoOk > a.ultimoFallo);
  const icono = a.tipo === 'video' ? '🎬' : mudo ? '🔇' : '🔊';
  const texto = mudo
    ? `${a.nombreTipo}: ${a.error}`
    : `${a.nombreTipo} ${hace(a.ultimoOk).replace('hace ', '· ')}`;
  return insignia(!mudo, esc(a.voz || a.src), `${icono} ${esc(texto)}`);
}

export function celdaAudio(p) {
  if (!p.audio.length) return chico('sin audio todavía');
  const voz = p.audio.find((a) => a.tipo === 'voz' && a.voz);
  return p.audio.map(insigniaAudio).join('')
    + (voz ? chico(`voz: ${esc(voz.voz)}`) : '');
}

function insigniaLlamada(l) {
  const titulo = `${esc(l.metodo)} ${esc(l.url)} — ${esc(l.error)}`;
  const verbo = l.fallos5 === 1 ? 'falla' : 'fallan';
  const ok = l.ok5 ? ` / ${l.ok5} ok` : '';
  return insignia(false, titulo,
    `${esc(l.nombre)} ${esc(l.ruta)} · ${l.fallos5} ${verbo}${ok}`);
}

export function celdaLlamadas(p) {
  const recientes = p.llamadas.filter((l) => l.ok5 + l.fallos5 > 0);
  if (!recientes.length) return chico('—');
  const fallan = recientes.filter((l) => l.fallos5 > 0)
    .sort((a, b) => b.fallos5 - a.fallos5);
  const ok = recientes.reduce((s, l) => s + l.ok5, 0);
  const mas = fallan.length > 3 ? chico(`y ${fallan.length - 3} más`) : '';
  const endpoints = fallan.length ? '' : ` · ${recientes.length} endpoints`;
  const llamadas = ok === 1 ? 'llamada OK' : 'llamadas OK';
  return fallan.slice(0, 3).map(insigniaLlamada).join('')
    + mas + chico(`${ok} ${llamadas}${endpoints}`);
}
