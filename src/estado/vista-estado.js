// Estado actual de todos los servidores, como lo ven las páginas
// (GET /api/estado) y como lo usan los incidentes y los resúmenes.

const { Config } = require('../config/config');
const catalogo = require('../config/catalogo');
const demo = require('../demo/servidor-demo');
const { tipoDe } = require('../servidores/descubrimiento');
const {
  enMantencion,
  servidoresActivos,
  definicionPuerto,
  nombreServicioGateway,
} = require('../servidores/dominio');
const { PENDIENTE } = require('../revision/resultado');
const {
  mongoDe, puertoMongo, hostMongo,
} = require('../revision/revisor-mongo');
const { calcularDeriva } = require('./deriva');

const config = Config.obtener();

// Las que se vigilan de verdad (sin acceso y pendientes no cuentan).
const vigiladas = (apis) => apis
  .filter((a) => a.nivel !== 'sinacceso' && a.nivel !== 'pendiente');
const contar = (apis, nivel) => apis.filter((a) => a.nivel === nivel).length;

// Solo se comparan APIs conocidas (catálogo); rutas internas del gateway
// como /status no cuentan.
function derivaActual() {
  const reales = config.valores.servidores.map((s) => ({
    ...s,
    tipo: tipoDe(s),
    puertos: s.puertos.filter((p) => catalogo.puertos[p]),
    gateway: s.gateway && {
      ...s.gateway,
      servicios: s.gateway.servicios
        .filter((sv) => catalogo.serviciosGateway[sv]),
    },
  }));
  return calcularDeriva(
    reales,
    (p) => catalogo.puertos[p].nombre,
    (sv) => catalogo.serviciosGateway[sv],
  );
}

class VistaEstado {
  // estado: EstadoApis. certificados: VigilanciaSsl. ciclo: CicloRevision.
  constructor({
    estado, certificados, incidentes, ciclo, seguimiento, almacen,
  }) {
    Object.assign(this, {
      estado, certificados, incidentes, ciclo, seguimiento, almacen,
    });
  }

  construir({ conIncidentes = true } = {}) {
    const deriva = derivaActual();
    return {
      actualizado: this.ciclo.ultimaRevision,
      proximaRevision: this.ciclo.proximaRevision,
      revisando: this.ciclo.revisando,
      seguimiento: this.seguimiento.resumen(),
      mongo: this.almacen.conectado(),
      intervaloSegundos: config.valores.intervaloSegundos,
      ...(conIncidentes ? { incidentes: this.incidentes.lista() } : {}),
      servidores: servidoresActivos()
        .map((srv) => this.#servidor(srv, deriva)),
    };
  }

  servidores() {
    return this.construir({ conIncidentes: false }).servidores;
  }

  servidor(nombre) {
    return this.servidores().find((x) => x.nombre === nombre);
  }

  #servidor(srv, deriva) {
    return {
      nombre: srv.nombre,
      host: srv.host,
      tipo: tipoDe(srv),
      demo: !!srv.demo,
      mantencion: enMantencion(srv) ? srv.mantencion : null,
      ssl: srv.demo
        ? demo.certificado()
        : this.certificados.de(srv.host) || null,
      deriva: deriva.get(srv.nombre) || null,
      apis: [
        ...srv.puertos.map((puerto) => this.#apiDirecta(srv, puerto)),
        ...(srv.gateway?.servicios || [])
          .map((servicio) => this.#apiGateway(srv, servicio)),
        ...this.#apiMongo(srv),
      ],
    };
  }

  #apiDirecta(srv, puerto) {
    const def = definicionPuerto(srv, puerto);
    const est = this.estado.get(`${srv.host}:${puerto}`) || PENDIENTE;
    return {
      id: `${puerto}`,
      puerto,
      // Con contrato de health manda el nombre que reporta la propia API
      // (no el del catálogo).
      nombre: est.contrato?.servicio || def.nombre,
      nombreCatalogo: def.nombre,
      tipo: def.tipo || 'api',
      ...est,
    };
  }

  #apiGateway(srv, servicio) {
    const est = this.estado.get(`${srv.host}:gw:${servicio}`) || PENDIENTE;
    const nombreCatalogo = nombreServicioGateway(servicio);
    return {
      id: `gw:${servicio}`,
      puerto: srv.gateway.puerto,
      servicio,
      nombre: est.contrato?.servicio || nombreCatalogo,
      nombreCatalogo,
      tipo: 'gateway',
      ...est,
    };
  }

  #apiMongo(srv) {
    const destino = mongoDe(srv);
    if (!destino) return [];
    return [{
      id: 'mongo',
      puerto: destino.puerto,
      nombre: 'MongoDB',
      tipo: 'mongo',
      ...(this.estado.get(`${srv.host}:mongo`) || PENDIENTE),
    }];
  }

  // Estado actual (no histórico) para los indicadores "ahora" del
  // dashboard.
  resumenActual(filtroServidor) {
    const servidores = this.servidores()
      .filter((s) => !filtroServidor || s.nombre === filtroServidor);
    let apis = 0;
    let caidas = 0;
    let conProblemas = 0;
    for (const s of servidores) {
      if (s.mantencion) continue; // en mantención: fallas esperables
      const lista = vigiladas(s.apis);
      apis += lista.length;
      caidas += contar(lista, 'error');
      const problema = lista
        .some((a) => a.nivel === 'error' || a.nivel === 'aviso');
      if (problema) conProblemas++;
    }
    return { servidores: servidores.length, apis, caidas, conProblemas };
  }

  // Fila de la pestaña "Servidores".
  resumenServidor(srv) {
    const s = this.servidor(srv.nombre);
    const lista = vigiladas(s?.apis || []);
    return {
      nombre: srv.nombre,
      host: srv.host,
      tipo: tipoDe(srv),
      puertoGateway: srv.gateway?.puerto ?? null,
      demo: !!srv.demo,
      mantencion: s?.mantencion || null,
      ssl: s?.ssl || null,
      deriva: s?.deriva || null,
      directas: srv.puertos.length,
      viaGateway: srv.gateway?.servicios.length ?? 0,
      mongo: {
        activo: !!mongoDe(srv),
        puerto: puertoMongo(srv.mongo?.puerto),
        host: hostMongo(srv),
      },
      ok: contar(lista, 'ok'),
      caidas: contar(lista, 'error'),
      avisos: contar(lista, 'aviso'),
      total: lista.length,
    };
  }
}

module.exports = { VistaEstado };
