// Reglas de "Test de APIs" sobre el contrato de health.
// Sin DOM ni HTML.
import { cap } from '../comun/formato.js';

// Interesan las APIs HTTP: los WebSockets y el ping de Mongo
// no tienen contrato.
export const esWs = (a) => a.tipo === 'ws';
const esMongo = (a) => a.tipo === 'mongo' || a.id === 'mongo';
export const tieneContrato = (a) => !!a.contrato;
export const esHttpVisible = (a) => !esWs(a) && a.nivel !== 'sinacceso';

export const apisDe = (s) => s.apis.filter((a) => !esMongo(a));

const estadoMongo = (a) => a.contrato.dependencias?.mongo?.estado;

// servicio → commit → { rama, servidores }
export function versionesPorServicio(servidores) {
  const mapa = new Map();
  for (const s of servidores) {
    for (const a of apisDe(s)) {
      const c = a.contrato;
      if (!c?.servicio) continue;
      if (!mapa.has(c.servicio)) {
        mapa.set(c.servicio, { servicio: c.servicio, commits: new Map() });
      }
      const clave = c.commit || 'sin commit';
      const v = mapa.get(c.servicio);
      if (!v.commits.has(clave)) {
        v.commits.set(clave, { rama: c.rama, servidores: [] });
      }
      v.commits.get(clave).servidores.push(cap(s.nombre));
    }
  }
  return [...mapa.values()].sort((a, b) =>
    b.commits.size - a.commits.size || a.servicio.localeCompare(b.servicio));
}

export function indicadores(servidores) {
  const todas = servidores.flatMap((s) => apisDe(s).filter(esHttpVisible));
  const con = todas.filter(tieneContrato);
  const mongoMal = ['caido', 'degradado'];
  return {
    total: todas.length,
    conContrato: con.length,
    cobertura: todas.length
      ? Math.round((con.length / todas.length) * 100)
      : 0,
    mongoOk: con.filter((a) => estadoMongo(a) === 'ok').length,
    mongoMal: con.filter((a) => mongoMal.includes(estadoMongo(a))).length,
    reinicios: todas.reduce((n, a) => n + (a.reinicios || 0), 0),
    distintas: versionesPorServicio(servidores)
      .filter((v) => v.commits.size > 1).length,
  };
}

export class FiltroApis {
  constructor({ servidor, texto, soloProblemas, soloSinContrato }) {
    this.servidor = servidor;
    this.texto = texto.trim().toLowerCase();
    this.soloProblemas = soloProblemas;
    this.soloSinContrato = soloSinContrato;
  }

  aceptaServidor(s) {
    return !this.servidor || s.nombre === this.servidor;
  }

  apis(s) {
    let apis = apisDe(s).filter((a) => this.#coincide(a));
    if (this.soloProblemas) {
      apis = apis.filter((a) =>
        a.nivel === 'error' || a.nivel === 'aviso' || a.reinicios);
    }
    if (this.soloSinContrato) {
      apis = apis.filter((a) => esHttpVisible(a) && !tieneContrato(a));
    }
    return apis;
  }

  #coincide(a) {
    if (!this.texto) return true;
    return [a.nombre, a.servicio || '', String(a.puerto)]
      .some((v) => v.toLowerCase().includes(this.texto));
  }
}

// Resumen legible de una API probada, para mostrar como JSON.
export function resultadoPrueba(a) {
  const diagnostico = a.error && a.nivel !== 'ok'
    ? {
      diagnostico: {
        titulo: a.error.titulo,
        causa: a.error.causa,
        queRevisar: a.error.sugerencia,
        tecnico: a.error.tecnico,
      },
    }
    : {};
  const reinicios = a.reinicios
    ? { reinicios: a.reinicios, ultimoReinicio: a.ultimoReinicio }
    : {};
  return {
    api: a.nombre,
    donde: a.servicio ? `/${a.servicio}` : `:${a.puerto}`,
    estado: a.nivel,
    detalle: a.detalle,
    respuestaMs: a.ms,
    consulta: a.ruta,
    codigoHttp: a.codigo,
    contrato: a.contrato || 'sin contrato (solo /health clásico)',
    ...diagnostico,
    ...reinicios,
  };
}
