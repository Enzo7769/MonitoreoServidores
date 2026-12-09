// Reglas de negocio sobre servidores y APIs. Sin DOM ni HTML.
import { Config } from '../comun/config.js';

const SIN_PROBLEMA = ['ok', 'sinacceso'];

// 'sinacceso' (gris) no es problema: el monitor no tiene token.
export function esProblema(api) {
  return !SIN_PROBLEMA.includes(api.nivel);
}

export function nivelServidor(srv) {
  if (srv.mantencion) return 'mantencion'; // fallas esperables
  if (!srv.apis.length) return 'error';
  if (srv.apis.some((a) => a.nivel === 'error')) return 'error';
  if (srv.apis.some((a) => a.nivel === 'aviso')) return 'aviso';
  return 'ok';
}

export function conNivel(servidores) {
  return servidores.map((s) => ({ ...s, nivel: nivelServidor(s) }));
}

export function contarNiveles(servidores) {
  const apis = { ok: 0, aviso: 0, error: 0, sinacceso: 0 };
  let conProblema = 0;
  let enMantencion = 0;
  for (const s of servidores) {
    if (s.nivel === 'mantencion') {
      enMantencion++;
      continue;
    }
    if (s.nivel !== 'ok') conProblema++;
    for (const a of s.apis) if (a.nivel in apis) apis[a.nivel]++;
  }
  const vigilados = servidores.length - enMantencion;
  return { apis, conProblema, enMantencion, vigilados };
}

function rango(nivel) {
  return Config.obtener().ordenNiveles[nivel] ?? 3;
}

export function compararServidores(a, b) {
  return rango(a.nivel) - rango(b.nivel)
    || a.nombre.localeCompare(b.nombre);
}

export function compararApis(a, b) {
  return rango(a.nivel) - rango(b.nivel)
    || a.puerto - b.puerto
    || a.nombre.localeCompare(b.nombre);
}

export function contarApis(srv) {
  const con = (nivel) => srv.apis.filter((a) => a.nivel === nivel);
  return {
    ok: con('ok').length,
    visibles: srv.apis.filter((a) => a.nivel !== 'sinacceso').length,
    caidas: con('error').length,
    avisos: con('aviso').length, // lentas, 429, no-Socket.IO…
  };
}

export function agruparApis(apis) {
  const deTipo = (tipo) => apis.filter((a) => a.tipo === tipo);
  const especial = (a) => a.tipo === 'gateway' || a.tipo === 'mongo';
  return {
    directas: apis.filter((a) => !especial(a)),
    mongo: deTipo('mongo'),
    gateway: deTipo('gateway'),
  };
}

export function apisConFalla(srv) {
  const grave = (a) => a.nivel === 'error' || a.nivel === 'aviso';
  return srv.apis.filter((a) => a.error && grave(a));
}
