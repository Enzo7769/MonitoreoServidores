// Cada API de un servidor como "ítem": su id, su clave en el estado, su
// etiqueta para el registro de eventos y cómo revisarla.

const demo = require('../demo/servidor-demo');
const { definicionPuerto } = require('../servidores/dominio');
const { mongoDe, revisarMongo } = require('./revisor-mongo');

const serviciosDe = (srv) => srv.gateway?.servicios || [];

function itemsDemo(srv) {
  return [
    ...srv.puertos.map((puerto) => ({
      id: String(puerto),
      clave: `${srv.host}:${puerto}`,
      revisar: async () => demo.resultadoPuerto(puerto),
    })),
    ...serviciosDe(srv).map((servicio) => ({
      id: `gw:${servicio}`,
      clave: `${srv.host}:gw:${servicio}`,
      revisar: async () => demo.resultadoServicio(servicio),
    })),
  ];
}

function itemMongo(srv) {
  const destino = mongoDe(srv);
  if (!destino) return [];
  return [{
    id: 'mongo',
    clave: `${srv.host}:mongo`,
    etiqueta: `[${srv.nombre}] MongoDB:${destino.puerto}`,
    revisar: () => revisarMongo(srv),
  }];
}

class Items {
  constructor({ directo, gateway }) {
    this.directo = directo;
    this.gateway = gateway;
  }

  de(srv) {
    if (srv.demo) return itemsDemo(srv);
    return [
      ...srv.puertos.map((puerto) => ({
        id: String(puerto),
        clave: `${srv.host}:${puerto}`,
        etiqueta: `[${srv.nombre}] ${definicionPuerto(srv, puerto).nombre}`
          + `:${puerto}`,
        revisar: () => this.directo.revisar(srv, puerto),
      })),
      ...serviciosDe(srv).map((servicio) => ({
        id: `gw:${servicio}`,
        clave: `${srv.host}:gw:${servicio}`,
        etiqueta: `[${srv.nombre}] gateway/${servicio}`,
        revisar: () => this.gateway.revisar(srv, servicio),
      })),
      ...itemMongo(srv),
    ];
  }
}

module.exports = { Items };
