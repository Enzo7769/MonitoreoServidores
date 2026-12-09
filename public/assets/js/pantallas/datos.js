// Reglas sobre las pantallas: normalizar, filtrar y agrupar.
import { cap } from '../comun/formato.js';

const NIVEL_ORDEN = Object.freeze({
  error: 0,
  aviso: 1,
  ok: 2,
  inactiva: 3,
  cerrada: 4,
});
const LISTAS = [
  'sockets', 'componentes', 'audio', 'llamadas', 'voces', 'errores',
  'eventos',
];
const SIN_SERVIDOR = '(sin servidor conocido)';

export const estaActiva = (p) => !['cerrada', 'inactiva'].includes(p.nivel);
export const tieneProblema = (p) => p.nivel === 'error' || p.nivel === 'aviso';

// Si el monitor corre una versión anterior faltan campos:
// se completan vacíos para que la página no se caiga.
export function normalizar(p) {
  for (const k of LISTAS) if (!Array.isArray(p[k])) p[k] = [];
  if (!p.ids || typeof p.ids !== 'object') p.ids = {};
  p.nombreTipo = p.nombreTipo || cap(p.tipo || 'pantalla');
  p.errores60 = p.errores60 || 0;
  return p;
}

export function prepararRespuesta(respuesta) {
  const pantallas = respuesta.pantallas || [];
  return {
    viejo: pantallas.some((p) => !Array.isArray(p.audio)),
    datos: {
      ...respuesta,
      pantallas: pantallas.map(normalizar),
      incidentes: respuesta.incidentes || [],
    },
  };
}

export class FiltroPantallas {
  constructor({ servidor, tipo, texto, soloProblemas, verCerradas }) {
    this.servidor = servidor;
    this.tipo = tipo;
    this.texto = texto.trim().toLowerCase();
    this.soloProblemas = soloProblemas;
    this.verCerradas = verCerradas;
  }

  acepta(p) {
    return (this.verCerradas || estaActiva(p))
      && (!this.servidor || (p.servidor || '') === this.servidor)
      && (!this.tipo || p.tipo === this.tipo)
      && (!this.soloProblemas || tieneProblema(p))
      && (!this.texto || this.#coincide(p));
  }

  #coincide(p) {
    return [p.nombre, p.ip, p.id, p.pagina, ...Object.values(p.ids)]
      .some((v) => String(v || '').toLowerCase().includes(this.texto));
  }
}

const compararPantallas = (a, b) =>
  NIVEL_ORDEN[a.nivel] - NIVEL_ORDEN[b.nivel]
  || a.nombre.localeCompare(b.nombre);

// [[servidor, pantallas ordenadas], …] ordenado por servidor.
export function agruparPorServidor(pantallas) {
  const grupos = new Map();
  for (const p of pantallas) {
    const g = p.servidor || SIN_SERVIDOR;
    if (!grupos.has(g)) grupos.set(g, []);
    grupos.get(g).push(p);
  }
  return [...grupos.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([srv, ps]) => [srv, ps.sort(compararPantallas)]);
}

export function servidoresConocidos(pantallas) {
  const nombres = pantallas.map((p) => p.servidor).filter(Boolean);
  return [...new Set(nombres)].sort();
}

export function tiposConocidos(pantallas) {
  return new Map(pantallas.map((p) => [p.tipo, p.nombreTipo]));
}
