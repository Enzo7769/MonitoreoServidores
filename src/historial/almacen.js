// Guarda y lee el historial de revisiones en MongoDB.
//
// Base "monitorAPIs" (configurable), colección "revisiones": un
// documento por ciclo  { t: Date, d: { "servidor|id": [nivel, ms] } }.
// Un índice TTL borra solo los documentos más antiguos que
// `retencionDias`.
//
// Si Mongo no responde al guardar, el ciclo queda en
// logs/pendientes.jsonl y se sube en el siguiente intento, así no se
// pierden datos por una caída de Mongo.

const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');
const { Config } = require('../config/config');

const DIA_SEG = 86400;
const rutaPendientes = () => Config.obtener().rutas.pendientes;

const db = {
  cliente: null,
  revisiones: null,
  // Uno por falla agrupada, con inicio y fin exactos.
  incidentes: null,
  // Último estado de cada visor, UAC o tótem (ver pantallas/).
  pantallas: null,
  // Cargas, cortes de WebSocket y errores de las pantallas (con TTL).
  eventosPantallas: null,
  retencionEventos: null,
};

// Crea el índice TTL "t_ttl" o actualiza su duración si cambió.
async function asegurarTtl(nombreDb, coleccion, segundos) {
  const indices = await coleccion.indexes().catch(() => []);
  const ttl = indices.find((i) => i.name === 't_ttl');
  if (!ttl) {
    await coleccion.createIndex(
      { t: 1 }, { name: 't_ttl', expireAfterSeconds: segundos },
    );
  } else if (ttl.expireAfterSeconds !== segundos) {
    await db.cliente.db(nombreDb).command({
      collMod: coleccion.collectionName,
      index: { name: 't_ttl', expireAfterSeconds: segundos },
    });
  }
}

async function conectar({
  mongoUri, mongoDb = 'monitorAPIs', retencionDias = 30,
}) {
  db.cliente = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 10000 });
  await db.cliente.connect();
  const base = db.cliente.db(mongoDb);
  db.revisiones = base.collection('revisiones');
  db.pantallas = base.collection('pantallas');
  db.eventosPantallas = base.collection('pantallas_eventos');
  await db.eventosPantallas.createIndex({ pantalla: 1, t: -1 });

  await asegurarTtl(mongoDb, db.revisiones, retencionDias * DIA_SEG);

  db.incidentes = base.collection('incidentes');
  await db.incidentes.createIndex({ inicio: -1 });
  await db.incidentes.createIndex({ estado: 1 });
  // Los resueltos se guardan un año (los activos no tienen "fin").
  await db.incidentes.createIndex(
    { fin: 1 }, { name: 'fin_ttl', expireAfterSeconds: 365 * DIA_SEG },
  );

  await subirPendientes();
}

// ---- Incidentes -----------------------------------------------------

const aFecha = (ms) => (ms ? new Date(ms) : null);

function aDocumento(inc) {
  const { id, persistir, ...resto } = inc;
  return {
    ...resto,
    inicio: new Date(inc.inicio),
    fin: aFecha(inc.fin),
    actualizado: new Date(inc.actualizado),
  };
}

const desdeDocumento = (doc) => ({
  ...doc,
  id: doc._id,
  inicio: doc.inicio.getTime(),
  fin: doc.fin ? doc.fin.getTime() : null,
  actualizado: doc.actualizado?.getTime(),
});

async function guardarIncidente(inc) {
  if (!db.incidentes) return;
  await db.incidentes.updateOne(
    { _id: inc.id }, { $set: aDocumento(inc) }, { upsert: true },
  );
}

async function incidentesActivos() {
  if (!db.incidentes) return [];
  const docs = await db.incidentes.find({ estado: 'activo' }).toArray();
  return docs.map(desdeDocumento);
}

// Incidentes que se cruzan con el periodo [desde, ahora]: empezaron
// después, o siguen o terminaron después.
async function leerIncidentes(desde, { servidor } = {}) {
  if (!db.incidentes) return null;
  const fecha = new Date(desde);
  const filtro = {
    $or: [
      { inicio: { $gte: fecha } },
      { fin: { $gte: fecha } },
      { estado: 'activo' },
    ],
  };
  if (servidor) filtro.servidor = servidor;
  const docs = await db.incidentes.find(filtro)
    .sort({ inicio: -1 }).limit(500).toArray();
  return docs.map(desdeDocumento);
}

// ---- Pantallas (RUM) ------------------------------------------------

async function leerPantallas() {
  if (!db.pantallas) return [];
  const docs = await db.pantallas.find({}).toArray();
  return docs.map(({ _id, ...p }) => ({ ...p, id: _id }));
}

async function guardarPantallas(docs, eventos, retencionDias = 30) {
  if (!db.pantallas) return;
  if (db.retencionEventos !== retencionDias) {
    await asegurarTtl(
      db.eventosPantallas.dbName, db.eventosPantallas,
      retencionDias * DIA_SEG,
    );
    db.retencionEventos = retencionDias;
  }
  if (docs.length) {
    const reemplazos = docs.map(({ id, ...p }) => ({
      replaceOne: { filter: { _id: id }, replacement: p, upsert: true },
    }));
    await db.pantallas.bulkWrite(reemplazos, { ordered: false });
  }
  if (eventos.length) {
    const conFecha = eventos.map((e) => ({ ...e, t: new Date(e.t) }));
    await db.eventosPantallas.insertMany(conFecha, { ordered: false });
  }
}

async function borrarPantallas(ids) {
  if (!db.pantallas || !ids.length) return;
  await db.pantallas.deleteMany({ _id: { $in: ids } });
}

// ---- Revisiones -----------------------------------------------------

function leerLinea(linea) {
  try {
    const c = JSON.parse(linea);
    return { t: new Date(c.t), d: c.d };
  } catch {
    return null;
  }
}

async function subirPendientes() {
  const ruta = rutaPendientes();
  if (!fs.existsSync(ruta)) return;
  const docs = fs.readFileSync(ruta, 'utf8').split('\n').filter(Boolean)
    .map(leerLinea).filter(Boolean);
  if (docs.length) await db.revisiones.insertMany(docs, { ordered: false });
  fs.unlinkSync(ruta);
  if (docs.length) {
    console.log(`Subidos ${docs.length} ciclos pendientes a MongoDB`);
  }
}

async function guardarCiclo(t, d) {
  try {
    if (!db.revisiones) throw new Error('sin conexión a MongoDB');
    await subirPendientes();
    await db.revisiones.insertOne({ t: new Date(t), d });
  } catch (e) {
    const ruta = rutaPendientes();
    console.error(
      `No se pudo guardar en MongoDB (${e.message}); queda en ${ruta}`,
    );
    fs.mkdirSync(path.dirname(ruta), { recursive: true });
    fs.appendFileSync(ruta, `${JSON.stringify({ t, d })}\n`);
  }
}

// Devuelve [{ t (ms), d }] entre desde y hasta, ordenados por fecha.
async function leerCiclos(desde, hasta = Date.now()) {
  if (!db.revisiones) return [];
  const docs = await db.revisiones
    .find(
      { t: { $gte: new Date(desde), $lte: new Date(hasta) } },
      { projection: { _id: 0, t: 1, d: 1 } },
    )
    .sort({ t: 1 })
    .toArray();
  return docs.map((doc) => ({ t: doc.t.getTime(), d: doc.d }));
}

const conectado = () => !!db.revisiones;

async function cerrar() {
  if (db.cliente) await db.cliente.close();
}

module.exports = {
  conectar,
  guardarCiclo,
  leerCiclos,
  conectado,
  cerrar,
  guardarIncidente,
  incidentesActivos,
  leerIncidentes,
  leerPantallas,
  guardarPantallas,
  borrarPantallas,
};
