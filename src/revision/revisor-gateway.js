// Revisión de una API a través de APIGatewayFila (o del proxy):
// GET /<servicio>/health en el puerto del gateway.

const { Config } = require('../config/config');
const diagnostico = require('../diagnostico');
const { pedirAuto } = require('../red/sondas');
const { leerJson } = require('../comun/utiles');
const { tipoDe } = require('../servidores/descubrimiento');
const {
  nombreServicioGateway, puertoInternoDe,
} = require('../servidores/dominio');
const {
  conError, base, es2xx, esFallaServidor,
} = require('./resultado');
const { esContrato, resultadoContrato } = require('./contrato');

const pideToken = (r) => r.codigo === 401 && /JWT|token/i.test(r.cuerpo);

// Cómo se interpreta la respuesta del health vía gateway. La última
// regla (la API real respondió otra cosa) aplica siempre.
const RESPUESTAS = [
  {
    aplica: (r) => es2xx(r.codigo),
    resultado: ({ r, ctx, b }) => (r.ms > ctx.lentoMs
      ? conError('aviso', diagnostico.lenta(r.ms, ctx), b)
      : { ...b, nivel: 'ok', detalle: 'Health OK' }),
  },
  {
    // Rechazo del propio gateway: no llegamos a la API.
    aplica: (r, json) => r.codigo === 401 && json?.mensajeError,
    resultado: ({ ctx, b, json, conCredenciales, sesion }) => {
      if (!conCredenciales) {
        return {
          ...b,
          nivel: 'sinacceso',
          detalle: 'Requiere JWT (configura credenciales.json)',
        };
      }
      const motivo = sesion?.error || json.mensajeError;
      return conError('aviso', diagnostico.loginFallido(motivo, ctx), b);
    },
  },
  {
    aplica: (r, json) => r.codigo === 404 && json?.serviciosDisponibles,
    resultado: ({ ctx, b }) =>
      conError('aviso', diagnostico.servicioRetirado(ctx), b),
  },
  {
    // El rate limit puede ser del gateway (globalLimiter) o de la API.
    aplica: (r) => r.codigo === 429,
    resultado: ({ r, ctx, b }) =>
      conError('aviso', diagnostico.limitada(r.codigo, r.cuerpo, ctx), b),
  },
  {
    // 502/503 del gateway = la API de atrás no responde (o circuit
    // breaker abierto).
    aplica: (r) => esFallaServidor(r.codigo),
    resultado: ({ r, ctx, b }) =>
      conError('error', diagnostico.deHttp(r.codigo, r.cuerpo, ctx), b),
  },
  {
    // 404 o 501 de la API real: el proceso está vivo, sin /health.
    aplica: (r) => r.codigo === 404 || r.codigo === 501,
    resultado: ({ r, b }) => ({
      ...b,
      nivel: 'ok',
      sinHealth: true,
      detalle: `Viva (sin /health · HTTP ${r.codigo})`,
    }),
  },
  {
    // 401/403… de la API real: el proceso está vivo.
    aplica: () => true,
    resultado: ({ r, b }) =>
      ({ ...b, nivel: 'ok', detalle: `Responde (HTTP ${r.codigo})` }),
  },
];

class RevisorGateway {
  constructor(protocolos, sesiones) {
    this.protocolos = protocolos;
    this.sesiones = sesiones;
  }

  async revisar(srv, servicio) {
    const { puerto } = srv.gateway;
    const ruta = `/${servicio}/health`;
    const ctx = this.#contexto(srv, servicio);
    const consulta = { srv, puerto, sesion: this.sesiones.sesion(srv.host) };

    let r;
    try {
      // Primero el contrato de health (el gateway lo reenvía a
      // /api/health/detalle de la API).
      const rutaContrato = `/${servicio}/health/detalle`;
      const rc = await this.#pedirConSesion(consulta, rutaContrato);
      const jc = leerJson(rc.cuerpo);
      if (esContrato(jc)) {
        return resultadoContrato(rc, jc, ctx,
          base(rc, `${rutaContrato} (gateway :${puerto})`));
      }
      r = await this.#pedirConSesion(consulta, ruta);
    } catch (e) {
      // No respondió el gateway mismo: el diagnóstico apunta a él, no a
      // la API de atrás.
      const nombre = tipoDe(srv) === 'proxy'
        ? 'el proxy (APIGatewayFila)'
        : 'APIGatewayFila';
      return conError('error', diagnostico.deRed(e, {
        ...ctx, nombre, viaGateway: false, puerto, ruta,
      }));
    }

    const json = leerJson(r.cuerpo);
    const regla = RESPUESTAS.find((x) => x.aplica(r, json));
    return regla.resultado({
      r,
      ctx,
      json,
      b: base(r, `${ruta} (gateway :${puerto})`),
      conCredenciales: !!this.sesiones.credencialesDe(srv),
      sesion: consulta.sesion,
    });
  }

  #contexto(srv, servicio) {
    const { timeoutMs, lentoMs } = Config.obtener().valores;
    const nombre = nombreServicioGateway(servicio);
    return {
      nombre,
      host: srv.host,
      viaGateway: true,
      servicio,
      puertoGateway: srv.gateway.puerto,
      puertoInterno: puertoInternoDe(nombre),
      timeoutMs,
      lentoMs,
    };
  }

  async #consultar({ srv, puerto }, token, ruta) {
    const clave = `${srv.host}:${puerto}`;
    const headers = token
      ? { Authorization: `Bearer ${token}`, Cookie: `token=${token}` }
      : {};
    const { timeoutMs } = Config.obtener().valores;
    const r = await pedirAuto(
      this.protocolos.get(clave), srv.host, puerto, ruta, timeoutMs,
      { headers },
    );
    this.protocolos.set(clave, r.proto);
    return r;
  }

  // El gateway pide JWT: hacer login (o renovar el token vencido) y
  // reintentar una vez. consulta.sesion queda con la sesión usada.
  async #pedirConSesion(consulta, ruta) {
    const { srv } = consulta;
    let r = await this.#consultar(consulta, consulta.sesion?.token, ruta);
    if (pideToken(r) && this.sesiones.credencialesDe(srv)) {
      consulta.sesion = await this.sesiones.obtenerToken(srv, true);
      if (consulta.sesion.token) {
        r = await this.#consultar(consulta, consulta.sesion.token, ruta);
      }
    }
    return r;
  }
}

module.exports = { RevisorGateway };
