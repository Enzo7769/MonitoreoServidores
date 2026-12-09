// Detección de las APIs de un servidor: qué puertos del catálogo
// responden y si tiene gateway (o proxy) con qué servicios.
// Lo usan descubrir.js (línea de comandos) y la pestaña "Servidores".

const dns = require('dns').promises;
const catalogo = require('../config/catalogo');
const { probarTcp, pedirAuto } = require('../red/sondas');
const { leerJson, enParalelo } = require('../comun/utiles');

// Tipos de servidor: cómo se llega a sus APIs.
const TIPOS = Object.freeze({
  directo: { nombre: 'Directo', puertoGateway: null },
  gateway: { nombre: 'Con gateway', puertoGateway: 3022 },
  proxy: { nombre: 'Con proxy', puertoGateway: 3023 },
});

function tipoDe(srv) {
  if (srv.tipo) return srv.tipo;
  if (!srv.gateway) return 'directo';
  return srv.gateway.puerto === TIPOS.proxy.puertoGateway
    ? 'proxy'
    : 'gateway';
}

// "https://Maipu.dts.lat:3022/algo" -> "maipu.dts.lat"
function normalizarHost(texto) {
  return String(texto || '').trim().toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .split(/[/:?#]/)[0];
}

const ETIQUETA = '[a-z0-9]([a-z0-9-]*[a-z0-9])?';
const HOST_VALIDO = new RegExp(`^${ETIQUETA}(\\.${ETIQUETA})+$`);
const hostValido = (host) => HOST_VALIDO.test(host) && host.length <= 253;

// "maipu.dts.lat" -> "maipu"
const nombreDesdeHost = (host) => host.split('.')[0];

// El gateway responde a un servicio inexistente con la lista de
// servicios disponibles.
async function detectarGateway(host, candidatos) {
  for (const puerto of candidatos) {
    try {
      const r = await pedirAuto(
        null, host, puerto, '/__monitor_descubrir__', 5000,
      );
      const json = leerJson(r.cuerpo);
      if (Array.isArray(json?.serviciosDisponibles)) {
        return { puerto, servicios: json.serviciosDisponibles };
      }
    } catch {
      // ese puerto no es un gateway: se prueba el siguiente
    }
  }
  return null;
}

async function puertosAbiertos(host, todos) {
  const abiertos = [];
  const escanear = (lista, timeoutMs) => enParalelo(
    lista.map((p) => async () => {
      const r = await probarTcp(host, p, timeoutMs);
      if (r.ok) abiertos.push(p);
    }),
    40,
  );
  await escanear(todos, 3000);
  // Segunda pasada a los que no respondieron, para no perder una API por
  // un corte momentáneo.
  await escanear(todos.filter((p) => !abiertos.includes(p)), 6000);
  return abiertos.sort((a, b) => a - b);
}

// Escanea los puertos del catálogo y detecta el gateway.
// puertoGateway: si viene (3022 / 3023), solo se busca el gateway ahí;
// si no, se autodetecta.
async function descubrirServidor(host, { puertoGateway } = {}) {
  await dns.lookup(host); // lanza ENOTFOUND si el dominio no existe

  const delCatalogo = Object.keys(catalogo.puertos).map(Number);
  const extra = puertoGateway ? [puertoGateway] : [];
  const abiertos =
    await puertosAbiertos(host, [...new Set([...delCatalogo, ...extra])]);

  const candidatos = puertoGateway ? [puertoGateway] : catalogo.puertosGateway;
  const gateway = await detectarGateway(
    host, candidatos.filter((p) => abiertos.includes(p)),
  );
  return { puertos: abiertos, gateway };
}

module.exports = {
  TIPOS,
  tipoDe,
  normalizarHost,
  hostValido,
  nombreDesdeHost,
  descubrirServidor,
};
