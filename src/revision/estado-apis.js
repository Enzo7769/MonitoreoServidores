// Último resultado de cada API (clave "host:puerto", "host:gw:servicio"
// o "host:mongo") con su historial, desde cuándo está así y los
// reinicios detectados.

const { Config } = require('../config/config');
const diagnostico = require('../diagnostico');
const { registrarEvento } = require('../comun/registro');
const { enMantencion } = require('../servidores/dominio');

function porQue(r) {
  if (!r.error) return r.detalle;
  return `${r.error.titulo} — ${r.error.causa} [${r.error.tecnico}]`;
}

class EstadoApis {
  #mapa = new Map();

  get(clave) {
    return this.#mapa.get(clave);
  }

  borrar(clave) {
    this.#mapa.delete(clave);
  }

  // Olvida todas las APIs de un host.
  borrarHost(host) {
    for (const clave of [...this.#mapa.keys()]) {
      if (clave.startsWith(`${host}:`)) this.#mapa.delete(clave);
    }
  }

  // Guarda el resultado r de una API y anota los cambios en el registro
  // de eventos (si tiene etiqueta).
  guardar(clave, etiqueta, r, srv) {
    const previo = this.#mapa.get(clave);
    const largo = Config.obtener().constantes.historialMax;
    const historial =
      [...(previo?.historial || []), r.nivel].slice(-largo);
    const cambio = !previo || previo.nivel !== r.nivel;
    const nota = srv && enMantencion(srv) ? ' [en mantención]' : '';
    if (previo && cambio && etiqueta) {
      registrarEvento(`${etiqueta}  ${previo.nivel} -> ${r.nivel}`
        + `  (${porQue(r)})${nota}`);
    }
    if (r.fallaMomentanea && etiqueta) {
      registrarEvento(`${etiqueta}  falla momentánea (${r.fallaMomentanea}),`
        + ` se recuperó al reintentar${nota}`);
    }
    const ultimoOk = r.nivel === 'ok' ? Date.now() : previo?.ultimoOk ?? null;
    const reinicio = this.#reinicios(previo, r, etiqueta);
    this.#mapa.set(clave, {
      ...r,
      historial,
      ultimoOk,
      ...reinicio,
      desde: cambio ? Date.now() : previo.desde,
      revisado: Date.now(),
    });
  }

  // Con el contrato de health se sabe cuándo arrancó el proceso. Si
  // cambió entre dos revisiones, la API se reinició (a propósito o
  // porque se cayó y pm2 o Docker la levantó).
  #reinicios(previo, r, etiqueta) {
    let reinicios = previo?.reinicios || 0;
    let ultimoReinicio = previo?.ultimoReinicio || null;
    const inicioPrevio = previo?.contrato?.iniciado;
    const inicioNuevo = r.contrato?.iniciado;
    if (inicioPrevio && inicioNuevo && inicioPrevio !== inicioNuevo) {
      reinicios += 1;
      ultimoReinicio = inicioNuevo;
      if (etiqueta) {
        const e = diagnostico.reiniciada(
          inicioPrevio, inicioNuevo, { nombre: r.contrato.servicio },
        );
        registrarEvento(`${etiqueta}  ${e.titulo} — ${e.causa}`
          + ` [${e.tecnico}]`);
      }
    }
    return { reinicios, ultimoReinicio };
  }
}

module.exports = { EstadoApis };
