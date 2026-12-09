// Login del monitor en APIGatewayFila: el gateway pide JWT para revisar
// los servicios que están detrás de él. Un token por host.

const { Config } = require('../config/config');
const { pedirAuto } = require('../red/sondas');
const { leerJson } = require('../comun/utiles');

// Según la versión del gateway, el token viene en el cuerpo o en la
// cookie "token".
function tokenDeCookie(setCookie = []) {
  const valores = setCookie
    .map((c) => c.split(';')[0])
    .filter((c) => c.startsWith('token='))
    .map((c) => decodeURIComponent(c.slice('token='.length)))
    .filter(Boolean);
  return valores[valores.length - 1] || null;
}

class SesionesGateway {
  constructor(protocolos) {
    this.protocolos = protocolos;
    this.tokens = new Map(); // host -> { token } | { error }
    // host -> Promise en curso (evita logins duplicados en paralelo).
    this.logins = new Map();
  }

  // credenciales.json: por nombre del servidor, por host o "default".
  credencialesDe(srv) {
    const cred = Config.obtener().credenciales;
    return cred[srv.nombre] || cred[srv.host] || cred.default || null;
  }

  sesion(host) {
    return this.tokens.get(host);
  }

  olvidar(host) {
    this.tokens.delete(host);
  }

  olvidarTodas() {
    this.tokens.clear();
  }

  async obtenerToken(srv, forzar) {
    if (!forzar && this.tokens.has(srv.host)) {
      return this.tokens.get(srv.host);
    }
    if (this.logins.has(srv.host)) return this.logins.get(srv.host);

    const cred = this.credencialesDe(srv);
    if (!cred) return { error: null };

    const promesa = this.#login(srv, cred).then((resultado) => {
      this.tokens.set(srv.host, resultado);
      this.logins.delete(srv.host);
      return resultado;
    });
    this.logins.set(srv.host, promesa);
    return promesa;
  }

  async #login(srv, cred) {
    const { puerto } = srv.gateway;
    try {
      const r = await pedirAuto(
        this.protocolos.get(`${srv.host}:${puerto}`),
        srv.host,
        puerto,
        '/login/login',
        Config.obtener().valores.timeoutMs,
        { metodo: 'POST', cuerpo: JSON.stringify(cred) },
      );
      const json = leerJson(r.cuerpo);
      const token = json?.token || tokenDeCookie(r.headers['set-cookie']);
      if (token) return { token };
      const error = json?.message || `login respondió ${r.codigo} sin token`;
      return { error };
    } catch (e) {
      return { error: `login falló: ${e.code || e.message}` };
    }
  }
}

module.exports = { SesionesGateway };
