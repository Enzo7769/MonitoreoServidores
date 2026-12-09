// Monitor de APIs: arma las piezas y arranca los ciclos.
//
//   revision/   revisa cada API (directa, vía gateway, MongoDB, SSL)
//   estado/     cómo se ve el estado actual en el dashboard
//   incidentes/ agrupa las fallas por causa y abre/cierra incidentes
//   historial/  guarda cada ciclo en MongoDB y calcula la analítica
//   slo/        objetivo y presupuesto de error del mes
//   pantallas/  lo que reportan visores, UAC y tótems (rum.js)
//   http/       dashboard y puerto público de las pantallas

const fs = require('fs');
const { Config } = require('./config/config');
const catalogo = require('./config/catalogo');
const almacen = require('./historial/almacen');
const { registrarEvento } = require('./comun/registro');
const {
  enMantencion, servidoresActivos, definicionPuerto,
} = require('./servidores/dominio');
const { AdministradorServidores } = require('./servidores/administrador');
const { EstadoApis } = require('./revision/estado-apis');
const { RevisorDirecto } = require('./revision/revisor-directo');
const { SesionesGateway } = require('./revision/sesiones-gateway');
const { RevisorGateway } = require('./revision/revisor-gateway');
const { Items } = require('./revision/items');
const { CicloRevision } = require('./revision/ciclo');
const { Seguimiento } = require('./revision/seguimiento');
const { VigilanciaSsl } = require('./revision/vigilancia-ssl');
const { VistaEstado } = require('./estado/vista-estado');
const Incidentes = require('./incidentes/incidentes');
const { Agrupador } = require('./incidentes/agrupador');
const { ServicioSlo } = require('./slo/servicio-slo');
const { ServicioHistorial } = require('./historial/servicio-historial');
const { Pantallas } = require('./pantallas/pantallas');
const { ServidorHttp } = require('./http/servidor-http');

const config = Config.obtener();

// ---- Piezas --------------------------------------------------------------

const estado = new EstadoApis();
const protocolos = new Map(); // "host:puerto" -> 'https' | 'http'
const sesiones = new SesionesGateway(protocolos);
const items = new Items({
  directo: new RevisorDirecto(protocolos),
  gateway: new RevisorGateway(protocolos, sesiones),
});
const incidentes = new Incidentes(almacen);
const certificados = new VigilanciaSsl();
const slo = new ServicioSlo(almacen);
const historial = new ServicioHistorial(almacen);

const buscarPorHost = (host) =>
  servidoresActivos().find((s) => s.host.toLowerCase() === host);

// Cómo ve el monitor el WebSocket al que se conecta una pantalla (para
// separar "se cayó el servidor" de "la sucursal no llega").
function ubicarSocket(host, puerto) {
  const srv = buscarPorHost(host);
  if (!srv) return null;
  const vigilado = srv.puertos.includes(puerto);
  const est = vigilado ? estado.get(`${srv.host}:${puerto}`) : null;
  const conocido = srv.gateway?.puerto === puerto || catalogo.puertos[puerto];
  return {
    servidor: srv.nombre,
    nombre: conocido
      ? `${definicionPuerto(srv, puerto).nombre} :${puerto}`
      : `Puerto ${puerto}`,
    nivel: enMantencion(srv) ? 'mantencion' : est?.nivel || null,
  };
}

// Visores, UAC y tótems que reportan desde el navegador con
// public/rum.js.
const pantallas = new Pantallas({
  almacen,
  opciones: () => ({
    rum: config.valores.rum,
    zona: config.zona(),
    demo: !!config.valores.demo,
  }),
  ubicarHost: (host) => buscarPorHost(host)?.nombre || null,
  ubicarSocket,
});

// Se declara antes de usarse; la vista y el agrupador se crean abajo.
let agrupador = null;
async function evaluarIncidentes() {
  try {
    await incidentes.evaluar(agrupador.agrupar());
  } catch (e) {
    console.error('Error evaluando incidentes:', e);
  }
}

const ciclo = new CicloRevision({
  estado,
  items,
  sesiones,
  almacen,
  evaluarIncidentes,
  alTerminar: async () => {
    historial.olvidarCache();
    await slo.actualizar();
  },
});
const seguimiento =
  new Seguimiento({ estado, items, ciclo, evaluarIncidentes });
const vista = new VistaEstado({
  estado, certificados, incidentes, ciclo, seguimiento, almacen,
});
agrupador = new Agrupador({ vista, slo: () => slo.actual, pantallas });

const administrador = new AdministradorServidores({
  estado,
  sesiones,
  evaluarIncidentes,
  revisarServidor: (srv) => ciclo.revisarServidor(srv),
  resumen: (srv) => vista.resumenServidor(srv),
});

incidentes.on('abierto', (i) => registrarEvento(
  `[${i.servidor}] INCIDENTE abierto: ${i.titulo} — ${i.tipo}`,
));
incidentes.on('resuelto', (i) => {
  const min = Math.round((i.fin - i.inicio) / 60000);
  registrarEvento(
    `[${i.servidor}] INCIDENTE resuelto: ${i.titulo} (duró ${min} min)`,
  );
});

// ---- MongoDB -------------------------------------------------------------

// Migración única: el historial que la versión anterior guardaba en
// archivo pasa a la cola de pendientes para que almacen.js lo suba a
// MongoDB.
function migrarHistorialLocal() {
  const { historialViejo, pendientes, historialMigrado } = config.rutas;
  if (!fs.existsSync(historialViejo)) return;
  fs.appendFileSync(pendientes, fs.readFileSync(historialViejo));
  fs.renameSync(historialViejo, historialMigrado);
}

async function conectarMongo() {
  migrarHistorialLocal();
  const { valores } = config;
  const mongoUri = process.env.MONGO_URI || valores.mongoUri;
  if (!mongoUri) {
    console.error('Falta "mongoUri" en servidores.json: el historial no se'
      + ' guardará.');
    return;
  }
  try {
    // El SLO es por mes calendario: se guardan al menos 35 días para
    // tener siempre el mes completo.
    await almacen.conectar({
      mongoUri,
      mongoDb: valores.mongoDb,
      retencionDias: Math.max(valores.retencionDias || 30, 35),
    });
    await incidentes.cargar();
    await pantallas.cargar();
    const base = valores.mongoDb || config.constantes.mongoDbPorDefecto;
    const uri = mongoUri.replace(/\/\/[^@/]*@/, '//***@');
    console.log(`Historial en MongoDB: ${uri} base "${base}"`);
  } catch (e) {
    console.error(`No se pudo conectar a MongoDB (${e.message}). Se`
      + ' reintenta en la próxima revisión.');
  }
}

// ---- HTTP ----------------------------------------------------------------

const puertoDashboard =
  Number(process.env.PUERTO_DASHBOARD) || config.valores.puertoDashboard;
// Puerto público opcional (servidores.json → "rum.puerto"): expone SOLO
// /rum.js y /api/beacon, para abrirlo en el firewall a las sucursales
// sin publicar el panel.
const puertoRum = Number(process.env.PUERTO_RUM) || config.valores.rum?.puerto;

const servidorHttp = new ServidorHttp({
  vista,
  ciclo,
  seguimiento,
  historial,
  slo,
  incidentes,
  almacen,
  pantallas,
  administrador,
  estado,
  items,
  evaluarIncidentes,
  puertoRum,
});
const { protocolo } = servidorHttp;

servidorHttp.escucharDashboard(puertoDashboard, () => {
  const { servidores, intervaloSegundos } = config.valores;
  console.log(`Monitor de APIs en ${protocolo}://localhost:${puertoDashboard}`);
  console.log(`Revisando ${servidores.length} servidores cada`
    + ` ${intervaloSegundos}s. Cambios de estado en logs/eventos.log\n`);
});

if (puertoRum && puertoRum !== puertoDashboard) {
  servidorHttp.escucharRum(puertoRum, () => console.log(
    `Reportes de pantallas (rum.js) en ${protocolo}://localhost:${puertoRum}`,
  ));
}

// ---- Ciclos --------------------------------------------------------------

// Pantallas: cada 30 s se guardan los cambios y se revisan sus
// incidentes (no esperan la revisión de APIs, que es cada 15 min).
setInterval(() => {
  pantallas.guardar()
    .catch((e) => console.error('Error guardando pantallas:', e.message));
  evaluarIncidentes();
}, 30e3);

async function revisarCertificados() {
  if (await certificados.revisarPendientes()) await evaluarIncidentes();
}

(async function revisarPeriodicamente() {
  if (!almacen.conectado()) await conectarMongo();
  await ciclo.revisarTodo();
  ciclo.programarProxima();
  seguimiento.programar();
  revisarCertificados().catch((e) =>
    console.error('Error revisando certificados:', e.message));
  historial.generarReporteDeAyer().catch((e) =>
    console.error('Error generando resumen diario:', e.message));
  setTimeout(revisarPeriodicamente, config.valores.intervaloSegundos * 1000);
}());
