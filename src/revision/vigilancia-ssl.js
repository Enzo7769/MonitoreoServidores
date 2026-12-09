// Certificados SSL de cada servidor, revisados cada 6 h (configurable
// con "sslRevisarHoras").

const { Config } = require('../config/config');
const { enParalelo } = require('../comun/utiles');
const certificados = require('./certificados');

const config = Config.obtener();

const puertosDe = (srv) => [...new Set([
  ...srv.puertos,
  ...(srv.gateway ? [srv.gateway.puerto] : []),
])];

class VigilanciaSsl {
  #porHost = new Map(); // host -> resumen (ver certificados.js)

  de(host) {
    return this.#porHost.get(host);
  }

  // Revisa los servidores que llevan más del plazo sin revisar.
  // Devuelve true si revisó alguno.
  async revisarPendientes() {
    const cadaMs = config.opcion('sslRevisarHoras') * 3600e3;
    const vencidos = (srv) =>
      Date.now() - (this.#porHost.get(srv.host)?.revisado || 0) > cadaMs;
    const pendientes = config.valores.servidores.filter(vencidos);
    const opciones = {
      timeoutMs: config.valores.timeoutMs,
      avisoDias: config.opcion('sslAvisoDias'),
    };
    await enParalelo(pendientes.map((srv) => async () => {
      const resumen = await certificados.revisarServidor(
        srv.host, puertosDe(srv), opciones,
      );
      this.#porHost.set(srv.host, resumen);
    }), 4);
    return pendientes.length > 0;
  }
}

module.exports = { VigilanciaSsl };
