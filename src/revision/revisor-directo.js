// Revisión de una API (o WebSocket) que se alcanza directo en su puerto.

const { Config } = require('../config/config');
const diagnostico = require('../diagnostico');
const { pedirAuto } = require('../red/sondas');
const { probarSocketIO, RUTA_SOCKETIO } = require('../red/socketio');
const { leerJson } = require('../comun/utiles');
const { definicionPuerto } = require('../servidores/dominio');
const {
  conError, base, es2xx, esFallaServidor,
} = require('./resultado');
const {
  RUTA_CONTRATO, esContrato, resultadoContrato,
} = require('./contrato');

const RUTAS_HEALTH = ['/api/health', '/health'];

// Cómo se interpreta la respuesta de una ruta de health. Cada regla
// devuelve el resultado final, o null para probar la siguiente ruta.
const RESPUESTAS_HEALTH = [
  {
    aplica: (r) => es2xx(r.codigo),
    resultado: (r, ctx, b) => (r.ms > ctx.lentoMs
      ? conError('aviso', diagnostico.lenta(r.ms, ctx), b)
      : { ...b, nivel: 'ok', detalle: 'Health OK' }),
  },
  {
    aplica: (r) => r.codigo === 401 || r.codigo === 403,
    resultado: (r, ctx, b) => ({
      ...b,
      nivel: 'ok',
      detalle: `Responde (health pide token · HTTP ${r.codigo})`,
    }),
  },
  {
    aplica: (r) => r.codigo === 429,
    resultado: (r, ctx, b) =>
      conError('aviso', diagnostico.limitada(r.codigo, r.cuerpo, ctx), b),
  },
  {
    // Un health que devuelve 5xx suele significar Mongo u otra
    // dependencia caída.
    aplica: (r) => esFallaServidor(r.codigo),
    resultado: (r, ctx, b) =>
      conError('error', diagnostico.deHttp(r.codigo, r.cuerpo, ctx), b),
  },
];

class RevisorDirecto {
  // protocolos: Map "host:puerto" -> 'https' | 'http' (el que funcionó).
  constructor(protocolos) {
    this.protocolos = protocolos;
  }

  async revisar(srv, puerto) {
    const def = definicionPuerto(srv, puerto);
    const { timeoutMs, lentoMs } = Config.obtener().valores;
    const ctx = {
      nombre: def.nombre,
      host: srv.host,
      puerto,
      ws: def.tipo === 'ws',
      timeoutMs,
      lentoMs,
    };
    const clave = `${srv.host}:${puerto}`;
    if (def.tipo === 'ws') return this.#revisarSocket(srv, puerto, clave, ctx);
    return this.#revisarHttp(srv, puerto, clave, def, ctx);
  }

  // Pide la ruta recordando el protocolo. Si no hay respuesta HTTP,
  // devuelve { error } con el diagnóstico de red.
  async #pedir(srv, puerto, clave, ruta, ctx) {
    ctx.ruta = ruta;
    try {
      const r = await pedirAuto(
        this.protocolos.get(clave), srv.host, puerto, ruta, ctx.timeoutMs,
      );
      this.protocolos.set(clave, r.proto);
      return { r };
    } catch (e) {
      return { error: conError('error', diagnostico.deRed(e, ctx)) };
    }
  }

  // Socket.IO: no basta con que el puerto esté abierto, tiene que
  // entregar una sesión.
  async #revisarSocket(srv, puerto, clave, ctx) {
    ctx.ruta = RUTA_SOCKETIO;
    let r;
    try {
      r = await probarSocketIO(
        this.protocolos.get(clave), srv.host, puerto, ctx.timeoutMs,
      );
    } catch (e) {
      return conError('error', diagnostico.deRed(e, ctx));
    }
    this.protocolos.set(clave, r.proto);
    const b = base(r, RUTA_SOCKETIO);
    if (!r.sesion) {
      return conError('aviso',
        diagnostico.noSocketIO(r.codigo, r.cuerpo, ctx), b);
    }
    if (r.ms > ctx.lentoMs) {
      return conError('aviso', diagnostico.lenta(r.ms, ctx), b);
    }
    return { ...b, nivel: 'ok', detalle: 'Socket.IO acepta sesiones' };
  }

  async #revisarHttp(srv, puerto, clave, def, ctx) {
    // Contrato de health (dts-health/1): si la API lo tiene, manda.
    // Si no, se revisa como siempre.
    const rutaContrato = def.contrato || RUTA_CONTRATO;
    const contrato = await this.#pedir(srv, puerto, clave, rutaContrato, ctx);
    if (contrato.error) return contrato.error;
    const jc = leerJson(contrato.r.cuerpo);
    if (esContrato(jc)) {
      const rc = contrato.r;
      return resultadoContrato(rc, jc, ctx, base(rc, rutaContrato));
    }

    let ultimo = null;
    for (const ruta of def.health || RUTAS_HEALTH) {
      const { r, error } = await this.#pedir(srv, puerto, clave, ruta, ctx);
      if (error) return error;
      const b = base(r, ruta);
      const regla = RESPUESTAS_HEALTH.find((x) => x.aplica(r));
      if (regla) return regla.resultado(r, ctx, b);
      // 404, 501, 400, 405, 3xx…: probar la siguiente ruta.
      ultimo = b;
    }
    return sinHealth(ultimo, ctx);
  }
}

// El proceso contesta HTTP pero no tiene ruta de health: está vivo.
function sinHealth(ultimo, ctx) {
  if (ultimo.ms > ctx.lentoMs) {
    return conError('aviso', diagnostico.lenta(ultimo.ms, ctx),
      { ...ultimo, sinHealth: true });
  }
  return {
    ...ultimo,
    nivel: 'ok',
    sinHealth: true,
    detalle: `Viva (sin /health · HTTP ${ultimo.codigo})`,
  };
}

module.exports = { RevisorDirecto };
