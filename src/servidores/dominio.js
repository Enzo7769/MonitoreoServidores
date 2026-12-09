// Reglas sobre los servidores configurados: cuáles se vigilan, si están
// en mantención y cómo se llama cada API.

const { Config } = require('../config/config');
const catalogo = require('../config/catalogo');
const demo = require('../demo/servidor-demo');
const { tipoDe } = require('./descubrimiento');

const config = Config.obtener();

const enMantencion = (srv) =>
  !!srv.mantencion && srv.mantencion.hasta > Date.now();

// Los de servidores.json más el de demostración si está activo.
function servidoresActivos() {
  const { servidores, demo: conDemo } = config.valores;
  return conDemo ? [...servidores, demo.SERVIDOR] : servidores;
}

const buscarServidor = (nombre) =>
  config.valores.servidores.find((s) => s.nombre === nombre);

const buscarActivo = (nombre) =>
  servidoresActivos().find((s) => s.nombre === nombre);

// Qué corre en ese puerto del servidor (nombre, rutas de health).
function definicionPuerto(srv, puerto) {
  if (srv.gateway?.puerto === puerto) {
    const nombre = tipoDe(srv) === 'proxy'
      ? 'Proxy (APIGatewayFila)'
      : 'APIGatewayFila';
    return {
      nombre,
      health: ['/health', '/ping'],
      contrato: '/health/detalle',
    };
  }
  return catalogo.puertos[puerto] || { nombre: `Puerto ${puerto}` };
}

const nombreServicioGateway = (servicio) =>
  catalogo.serviciosGateway[servicio] || servicio;

// Nombre legible de una API ("APITicket :3021", "APITicket /tickets").
function nombreApi(nombreServidor, id) {
  if (id === 'mongo') return 'MongoDB';
  if (id.startsWith('gw:')) {
    const servicio = id.slice(3);
    return `${nombreServicioGateway(servicio)} /${servicio}`;
  }
  const srv = buscarServidor(nombreServidor) || {};
  return `${definicionPuerto(srv, Number(id)).nombre} :${id}`;
}

// Nombre del servicio sin el puerto ("APITicket", "MongoDB"...).
function servicioDe(nombreServidor, id) {
  if (id === 'mongo') return 'MongoDB';
  if (id.startsWith('gw:')) return nombreServicioGateway(id.slice(3));
  const srv = buscarServidor(nombreServidor) || {};
  return definicionPuerto(srv, Number(id)).nombre;
}

// Puerto interno de la API que está detrás de un servicio del gateway.
function puertoInternoDe(nombreApiReal) {
  return Object.entries(catalogo.puertos)
    .find(([, d]) => d.nombre === nombreApiReal)?.[0];
}

module.exports = {
  enMantencion,
  servidoresActivos,
  buscarServidor,
  buscarActivo,
  definicionPuerto,
  nombreServicioGateway,
  nombreApi,
  servicioDe,
  puertoInternoDe,
};
