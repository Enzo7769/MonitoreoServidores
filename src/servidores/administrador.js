// Pestaña "Servidores": agregar, re-detectar, mantención, MongoDB,
// vigilar APIs extra y eliminar. Cada operación recibe el cuerpo de la
// petición y devuelve { codigo, datos } para responder.

const { Config } = require('../config/config');
const catalogo = require('../config/catalogo');
const demo = require('../demo/servidor-demo');
const { registrarEvento } = require('../comun/registro');
const descubrimiento = require('./descubrimiento');
const { servidoresActivos } = require('./dominio');
const { mongoDe, puertoMongo } = require('../revision/revisor-mongo');

const config = Config.obtener();
const { TIPOS } = descubrimiento;

const ok = (datos) => ({ codigo: 200, datos });
const falla = (codigo, error) => ({ codigo, datos: { error } });
const NO_ENCONTRADO = falla(404, 'Servidor no encontrado');

const noExiste = (host) => `${host} no existe (el DNS no lo encuentra).`;

// Detecta y guarda en srv; devuelve un aviso si el tipo elegido no calza
// con lo encontrado.
async function detectarYAplicar(srv) {
  const { puertoGateway } = TIPOS[descubrimiento.tipoDe(srv)];
  const r =
    await descubrimiento.descubrirServidor(srv.host, { puertoGateway });
  srv.puertos = r.puertos;
  if (r.gateway) srv.gateway = r.gateway;
  else delete srv.gateway;

  if (!r.puertos.length) {
    return 'No respondió ningún puerto: revisa el firewall o que el'
      + ' servidor esté encendido.';
  }
  if (puertoGateway && !r.gateway) {
    return r.puertos.includes(puertoGateway)
      ? `El puerto ${puertoGateway} responde, pero no parece un gateway:`
        + ' solo se vigilan las APIs directas.'
      : `El puerto ${puertoGateway} no responde: solo se vigilan las APIs`
        + ' directas.';
  }
  return null;
}

function textoAgregado(srv, tipo) {
  const gw = srv.gateway
    ? `, ${srv.gateway.servicios.length} servicios vía :${srv.gateway.puerto}`
    : '';
  return `[${srv.nombre}] servidor agregado (${TIPOS[tipo].nombre},`
    + ` ${srv.puertos.length} puertos${gw})`;
}

class AdministradorServidores {
  // estado: EstadoApis. sesiones: SesionesGateway.
  // revisarServidor(srv): revisión inmediata. evaluarIncidentes().
  // resumen(srv): fila de la pestaña.
  constructor({
    estado, sesiones, revisarServidor, evaluarIncidentes, resumen,
  }) {
    Object.assign(this, {
      estado, sesiones, revisarServidor, evaluarIncidentes, resumen,
    });
  }

  // Lee servidores.json, busca el servidor por nombre y, si existe,
  // ejecuta cambiar(srv, archivo).
  async #conServidor(nombre, cambiar) {
    const archivo = config.leerArchivo();
    const srv = archivo.servidores.find((s) => s.nombre === nombre);
    if (!srv) return NO_ENCONTRADO;
    return cambiar(srv, archivo);
  }

  lista() {
    return ok({
      servidores: servidoresActivos().map(this.resumen),
      tipos: TIPOS,
      demo: !!config.valores.demo,
    });
  }

  // { activo } -> mostrar u ocultar el servidor de demostración.
  async demo({ activo }) {
    const archivo = config.leerArchivo();
    archivo.demo = !!activo;
    config.guardar(archivo);
    if (archivo.demo) await this.revisarServidor(demo.SERVIDOR);
    else this.estado.borrarHost(demo.SERVIDOR.host);
    return ok({ demo: archivo.demo });
  }

  // { host, tipo } -> agregar.
  async agregar(cuerpo) {
    const host = descubrimiento.normalizarHost(cuerpo.host);
    const tipo = cuerpo.tipo in TIPOS ? cuerpo.tipo : 'directo';
    if (!descubrimiento.hostValido(host)) {
      return falla(400,
        'Escribe un dominio válido, por ejemplo maipu.dts.lat');
    }
    const archivo = config.leerArchivo();
    const nombre = descubrimiento.nombreDesdeHost(host);
    if (archivo.servidores.some((s) => s.host === host)) {
      return falla(409, `${host} ya está en la lista.`);
    }
    if (archivo.servidores.some((s) => s.nombre === nombre)) {
      return falla(409, `Ya existe un servidor llamado "${nombre}".`);
    }

    const srv = { nombre, host, tipo, puertos: [] };
    let aviso;
    try {
      aviso = await detectarYAplicar(srv);
    } catch (e) {
      return falla(422, e.code === 'ENOTFOUND'
        ? noExiste(host)
        : `No se pudo revisar ${host}: ${e.message}`);
    }
    if (!srv.puertos.length) return falla(422, aviso);

    archivo.servidores.push(srv);
    config.guardar(archivo);
    registrarEvento(textoAgregado(srv, tipo));
    await this.revisarServidor(srv);
    return { codigo: 201, datos: { servidor: this.resumen(srv), aviso } };
  }

  // { nombre, activo, puerto?, host? } -> ping a MongoDB de ese
  // servidor. activo false deja la sonda apagada y conserva puerto/host
  // por si se vuelve a encender.
  mongo(cuerpo) {
    return this.#conServidor(cuerpo.nombre, async (srv, archivo) => {
      const previo = srv.mongo || {};
      const puerto = puertoMongo(cuerpo.puerto ?? previo.puerto);
      const host = String(cuerpo.host ?? previo.host ?? '').trim();
      srv.mongo = { activo: !!cuerpo.activo, puerto };
      if (host && host !== srv.host) srv.mongo.host = host;

      config.guardar(archivo);
      if (srv.mongo.activo) {
        const destino = mongoDe(srv);
        registrarEvento(`[${srv.nombre}] monitoreo de MongoDB activado`
          + ` (${destino.host}:${destino.puerto})`);
        await this.revisarServidor(srv);
      } else {
        this.estado.borrar(`${srv.host}:mongo`);
        registrarEvento(`[${srv.nombre}] monitoreo de MongoDB desactivado`);
      }
      return ok({ servidor: this.resumen(srv) });
    });
  }

  // { nombre } -> volver a detectar sus APIs.
  async redetectar({ nombre }) {
    if (nombre === demo.SERVIDOR.nombre) {
      return falla(400, 'El servidor de demostración es simulado: no tiene'
        + ' APIs que detectar.');
    }
    return this.#conServidor(nombre, async (srv, archivo) => {
      let aviso;
      try {
        aviso = await detectarYAplicar(srv);
      } catch (e) {
        return falla(422,
          e.code === 'ENOTFOUND' ? noExiste(srv.host) : e.message);
      }
      config.guardar(archivo);
      await this.revisarServidor(srv);
      return ok({ servidor: this.resumen(srv), aviso });
    });
  }

  // { nombre, minutos, motivo } -> silenciar (minutos 0 = terminar).
  mantencion({ nombre, minutos, motivo }) {
    return this.#conServidor(nombre, async (srv, archivo) => {
      const min = Math.min(Math.max(Number(minutos) || 0, 0), 24 * 60);
      if (min > 0) {
        srv.mantencion = {
          desde: Date.now(),
          hasta: Date.now() + min * 60000,
          motivo: String(motivo || '').slice(0, 200),
        };
        const m = srv.mantencion.motivo;
        registrarEvento(`[${nombre}] en mantención por ${min} min`
          + `${m ? ` (${m})` : ''}`);
      } else {
        delete srv.mantencion;
        registrarEvento(`[${nombre}] fin de la mantención`);
      }
      config.guardar(archivo);
      // Al terminar, ver de inmediato cómo quedó; al empezar, cerrar sus
      // incidentes abiertos.
      if (min === 0) await this.revisarServidor(srv);
      else await this.evaluarIncidentes();
      return ok({ servidor: this.resumen(srv) });
    });
  }

  // { nombre, puertos[], servicios[] } -> sumar APIs que "deberían"
  // estar.
  vigilar({ nombre, puertos = [], servicios = [] }) {
    return this.#conServidor(nombre, async (srv, archivo) => {
      const nuevosPuertos = puertos.map(Number)
        .filter((p) => catalogo.puertos[p] && !srv.puertos.includes(p));
      srv.puertos = [...srv.puertos, ...nuevosPuertos].sort((a, b) => a - b);
      const nuevosServicios = srv.gateway
        ? servicios.filter((sv) => typeof sv === 'string'
          && !srv.gateway.servicios.includes(sv))
        : [];
      if (nuevosServicios.length) {
        srv.gateway.servicios.push(...nuevosServicios);
      }
      config.guardar(archivo);
      const lista = [
        ...nuevosPuertos.map((p) => `:${p}`),
        ...nuevosServicios.map((sv) => `/${sv}`),
      ].join(', ');
      registrarEvento(`[${nombre}] se vigilan además: ${lista}`);
      await this.revisarServidor(srv);
      return ok({ servidor: this.resumen(srv) });
    });
  }

  async eliminar(nombre) {
    const archivo = config.leerArchivo();
    if (nombre === demo.SERVIDOR.nombre) {
      archivo.demo = false;
      config.guardar(archivo);
      this.estado.borrarHost(demo.SERVIDOR.host);
      return ok({ eliminado: nombre });
    }
    const srv = archivo.servidores.find((s) => s.nombre === nombre);
    if (!srv) return NO_ENCONTRADO;
    archivo.servidores = archivo.servidores.filter((s) => s !== srv);
    config.guardar(archivo);
    this.estado.borrarHost(srv.host);
    this.sesiones.olvidar(srv.host);
    registrarEvento(`[${nombre}] servidor eliminado del monitoreo`);
    return ok({ eliminado: nombre });
  }
}

module.exports = { AdministradorServidores };
