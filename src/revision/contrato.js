// Contrato de health "dts-health/1" (ver contrato-health.js en cada API):
// la API dice ella misma cómo está y de qué depende.

const diagnostico = require('../diagnostico');
const { conError } = require('./resultado');

const RUTA_CONTRATO = '/api/health/detalle';

const esContrato = (json) => typeof json?.contrato === 'string'
  && json.contrato.startsWith('dts-health/');

// Lo que se guarda del contrato en el estado (lo demás no aporta).
function datosContrato(j) {
  return {
    servicio: j.servicio,
    version: j.version,
    commit: j.commit,
    rama: j.rama,
    entorno: j.entorno,
    iniciado: j.iniciado,
    uptimeSegundos: j.uptimeSegundos,
    memoriaMB: j.memoriaMB,
    dependencias: j.dependencias || {},
  };
}

// ok, degradado (aviso) o caido (error, con 503).
function resultadoContrato(r, json, ctxBase, base) {
  const ctx = { ...ctxBase, nombre: json.servicio || ctxBase.nombre };
  const extra = { ...base, contrato: datosContrato(json) };
  if (json.estado === 'caido') {
    const e = diagnostico.deContrato(json, r.codigo, ctx);
    return conError('error', e, extra);
  }
  if (json.estado === 'degradado') {
    const e = diagnostico.deContrato(json, r.codigo, ctx);
    return conError('aviso', e, extra);
  }
  if (r.ms > ctx.lentoMs) {
    return conError('aviso', diagnostico.lenta(r.ms, ctx), extra);
  }
  const mongo = json.dependencias?.mongo;
  const detalle = mongo?.ms != null
    ? `Health OK · Mongo ${mongo.ms} ms`
    : 'Health OK';
  return { ...extra, nivel: 'ok', detalle };
}

module.exports = { RUTA_CONTRATO, esContrato, resultadoContrato };
