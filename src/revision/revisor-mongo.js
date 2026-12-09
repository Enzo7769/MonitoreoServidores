// Ping a MongoDB de un servidor (solo si lo tiene activado en
// servidores.json → "mongo": { "activo": true }).

const { MongoClient } = require('mongodb');
const { Config } = require('../config/config');
const diagnostico = require('../diagnostico');
const { conError } = require('./resultado');

const miles = (n) => n.toLocaleString('es-CL');

// Puerto entre 1 y 65535; si no viene uno válido, el 27017.
function puertoMongo(valor) {
  const n = Number(valor);
  const valido = Number.isInteger(n) && n >= 1 && n <= 65535;
  return valido ? n : Config.obtener().constantes.puertoMongo;
}

const hostMongo = (srv) => String(srv.mongo?.host || '').trim() || srv.host;

// Destino del ping. null si ese servidor no tiene el monitoreo activo
// (el defecto).
function mongoDe(srv) {
  if (!srv || srv.demo || srv.mongo?.activo !== true) return null;
  return { host: hostMongo(srv), puerto: puertoMongo(srv.mongo.puerto) };
}

function pideUsuario(error) {
  const texto =
    `${error.code || ''} ${error.codeName || ''} ${error.message || ''}`;
  return error.code === 13 || error.code === 18
    || /unauthorized|authentication|requires authentication/i.test(texto);
}

function lenta(ms, destino, lentoMs, ruta, base) {
  return conError('aviso', {
    tipo: 'LENTA',
    titulo: `Lenta (${miles(ms)} ms)`,
    causa: `MongoDB en ${destino.host}:${destino.puerto} respondió, pero el`
      + ` ping tardó ${miles(ms)} ms (límite ${miles(lentoMs)} ms).`,
    sugerencia: 'Revisa la carga del servidor y si mongod está saturado.',
    tecnico: `${ruta} ping → ${ms} ms`,
  }, base);
}

// Un rechazo por usuario cuenta como "arriba": el proceso respondió,
// solo pide credenciales.
async function revisarMongo(srv) {
  const destino = mongoDe(srv);
  const { timeoutMs, lentoMs } = Config.obtener().valores;
  const ruta = `mongodb://${destino.host}:${destino.puerto}`;
  const cliente = new MongoClient(ruta, {
    directConnection: true,
    serverSelectionTimeoutMS: timeoutMs,
    connectTimeoutMS: timeoutMs,
    socketTimeoutMS: timeoutMs,
  });
  const t0 = Date.now();
  try {
    await cliente.connect();
    await cliente.db('admin').command({ ping: 1 });
    const ms = Date.now() - t0;
    const base = { ms, codigo: 200, ruta };
    if (ms > lentoMs) return lenta(ms, destino, lentoMs, ruta, base);
    return { ...base, nivel: 'ok', detalle: 'MongoDB responde' };
  } catch (e) {
    const ms = Date.now() - t0;
    if (pideUsuario(e)) {
      return {
        ms, nivel: 'ok', detalle: 'MongoDB responde (pide usuario)', ruta,
      };
    }
    const ctx = { host: destino.host, puerto: destino.puerto, timeoutMs };
    return conError('error', diagnostico.deMongo(e, ctx), { ms, ruta });
  } finally {
    await cliente.close().catch(() => {});
  }
}

module.exports = { puertoMongo, hostMongo, mongoDe, revisarMongo };
