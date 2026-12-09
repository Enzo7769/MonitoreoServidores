// Servidor de demostración: muestra cómo se ven las fallas en todas las
// pestañas. Es simulado (no hace conexiones) y sus resultados NO se
// guardan en MongoDB, así no afecta la disponibilidad, los incidentes ni
// los CSV reales. Se activa con "demo": true en servidores.json o desde
// la pestaña Servidores.

const diagnostico = require('../diagnostico');
const catalogo = require('../config/catalogo');

const DIA = 86400e3;

const SERVIDOR = {
  nombre: 'demo',
  host: 'demo.dts.lat',
  tipo: 'gateway',
  demo: true,
  puertos: [3000, 3002, 3010, 3016, 3021, 3022, 3023, 3027],
  gateway: {
    puerto: 3022,
    servicios: ['tickets', 'visores', 'oficinas', 'ejecutivos'],
  },
};

const LIMITES = { timeoutMs: 5000, lentoMs: 2000 };
const ok = (ms, detalle = 'Health OK') =>
  ({ nivel: 'ok', detalle, ms, codigo: 200 });
const falla = (nivel, error, extra = {}) =>
  ({ ...extra, nivel, detalle: error.titulo, error });

// Contrato de health simulado (dts-health/1). La hora de inicio es fija
// para que el monitor no crea que la API se reinicia en cada revisión.
const INICIO_DEMO = new Date(Date.now() - 3 * DIA).toISOString();

function dependencias({ mongo, ms, sinMongo }) {
  if (sinMongo) return {};
  return {
    mongo: mongo === 'ok'
      ? { estado: 'ok', detalle: 'conectado', ms }
      : { estado: 'caido', detalle: 'desconectado', ms: null },
  };
}

function contrato(servicio, opciones = {}) {
  const {
    mongo = 'ok', ms = 6, commit = '45c6a2f51120', sinMongo = false,
  } = opciones;
  const uptime = (Date.now() - Date.parse(INICIO_DEMO)) / 1000;
  return {
    servicio,
    version: '1.0.0',
    commit,
    rama: 'main',
    entorno: 'production',
    iniciado: INICIO_DEMO,
    uptimeSegundos: Math.round(uptime),
    memoriaMB: { rss: 92, heap: 41 },
    dependencias: dependencias({ mongo, ms, sinMongo }),
  };
}

const okConContrato = (ms, servicio, opciones) => {
  const c = contrato(servicio, opciones);
  const mongo = c.dependencias.mongo;
  const detalle = mongo ? `Health OK · Mongo ${mongo.ms} ms` : 'Health OK';
  return { ...ok(ms, detalle), contrato: c };
};

// Resultado simulado de cada API directa, por puerto.
const PUERTOS = {
  3002: (ctx) => falla('error', diagnostico.deRed(
    { code: 'ECONNREFUSED', fase: 'conexion' }, ctx,
  )),
  3016: (ctx) => falla('error', diagnostico.deRed(
    { code: 'ECONNREFUSED' }, ctx,
  )),
  // La API responde, pero informa con el contrato que perdió MongoDB.
  3021: (ctx, nombre) => {
    const c = contrato(nombre, { mongo: 'caido' });
    const error =
      diagnostico.deContrato({ ...c, estado: 'caido' }, 503, ctx);
    return falla('error', error, { ms: 9, codigo: 503, contrato: c });
  },
  3023: (ctx, nombre) => falla('aviso', diagnostico.lenta(2840, ctx), {
    ms: 2840, codigo: 200, contrato: contrato(nombre, { ms: 2700 }),
  }),
  // Sin contrato: como una API antigua.
  3010: () => ok(31, 'Responde (health pide token)'),
  3027: () => ok(22, 'Socket.IO acepta sesiones'),
  3022: (ctx, nombre) => okConContrato(14, nombre, { sinMongo: true }),
};

function resultadoPuerto(puerto) {
  const def = catalogo.puertos[puerto];
  const nombre = puerto === 3022
    ? 'APIGatewayFila'
    : def?.nombre || `Puerto ${puerto}`;
  const ctx = {
    ...LIMITES,
    nombre,
    host: SERVIDOR.host,
    puerto,
    ws: def?.tipo === 'ws',
    ruta: '/api/health/detalle',
  };
  const simular = PUERTOS[puerto];
  if (simular) return simular(ctx, nombre);
  return okConContrato(18 + (puerto % 7) * 4, nombre);
}

const CUERPO_GATEWAY = '{"mensajeError":"Error al contactar el servicio",'
  + '"detalle":"connect ECONNREFUSED"}';

// Resultado simulado de cada servicio vía gateway.
const SERVICIOS = {
  visores: (ctx) => falla(
    'error', diagnostico.deHttp(502, CUERPO_GATEWAY, ctx),
    { ms: 35, codigo: 502 },
  ),
  ejecutivos: (ctx) => falla('error', diagnostico.deRed(
    { code: 'ETIMEDOUT', fase: 'respuesta' }, ctx,
  )),
  // Corre un commit distinto al de los demás servidores: así se ve en
  // "Versiones desplegadas".
  oficinas: (ctx, nombre) =>
    okConContrato(52, nombre, { commit: '9f3e21ab07cd' }),
};

function resultadoServicio(servicio) {
  const nombre = catalogo.serviciosGateway[servicio] || servicio;
  const puertoInterno = Object.entries(catalogo.puertos)
    .find(([, d]) => d.nombre === nombre)?.[0];
  const ctx = {
    ...LIMITES,
    nombre,
    host: SERVIDOR.host,
    viaGateway: true,
    servicio,
    puertoGateway: 3022,
    puertoInterno,
  };
  const simular = SERVICIOS[servicio];
  if (simular) return simular(ctx, nombre);
  return okConContrato(40 + servicio.length * 3, nombre);
}

// Certificado simulado que vence en 9 días, para ver el aviso de SSL.
function certificado() {
  const venceEl = Date.now() + 9 * DIA + 3600e3;
  return {
    revisado: Date.now(),
    nivel: 'aviso',
    venceEl,
    dias: 9,
    emisor: 'GlobalSign nv-sa',
    distintos: 1,
    puertos: SERVIDOR.puertos.map((puerto) => ({
      puerto, venceEl, dias: 9, valido: true, problema: null,
    })),
    vencidos: [],
    porVencer: [...SERVIDOR.puertos],
    invalidos: [],
  };
}

// Historial simulado del mes para la pestaña SLO (no viene de MongoDB):
// cada API del Demo con un comportamiento distinto, para ver todos los
// estados del presupuesto de error.
//   3021 APITicket: muchas caídas -> presupuesto agotado
//   3016 apiRestfulUAC: cayó en la última hora -> consumo muy rápido
//   /visores: cae ~30 min cada día la última semana -> no le alcanza
//   3023 APIEstadisticas: una caída de 40 min hace días -> va bien
//   el resto: sin fallas
const FALLAS_SLO = {
  3021: ({ i }) => i % 9 === 0,
  3016: ({ fin, t }) => fin - t <= 3600e3,
  'gw:visores': ({ t, diasAtras }) => new Date(t).getUTCHours() === 13
    && new Date(t).getUTCMinutes() < 30 && diasAtras <= 6,
  3023: ({ diasAtras }) => diasAtras > 5 && diasAtras <= 5 + 40 / 1440,
};

function ciclosSlo(ventana, intervaloMs, ahora = Date.now()) {
  const claves = [
    ...SERVIDOR.puertos.map(String),
    ...SERVIDOR.gateway.servicios.map((s) => `gw:${s}`),
  ];
  const fin = Math.min(ahora, ventana.hasta);
  const ciclos = [];
  for (let t = ventana.desde, i = 0; t < fin; t += intervaloMs, i++) {
    const d = {};
    const momento = { i, t, fin, diasAtras: (fin - t) / DIA };
    for (const id of claves) {
      const malo = FALLAS_SLO[id]?.(momento) ?? false;
      d[`${SERVIDOR.nombre}|${id}`] = [malo ? 'e' : 'o', malo ? null : 20];
    }
    ciclos.push({ t, d });
  }
  return ciclos;
}

module.exports = {
  SERVIDOR,
  resultadoPuerto,
  resultadoServicio,
  certificado,
  ciclosSlo,
};
