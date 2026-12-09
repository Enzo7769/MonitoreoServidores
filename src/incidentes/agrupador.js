// Convierte el estado actual en grupos de falla (clave -> grupo) para
// incidentes.js. Por servidor se busca primero la causa más amplia: el
// servidor caído entero, MongoDB caído (varias APIs con error de base de
// datos), el gateway caído, y lo que queda se informa API por API.
// Además se suman el SLO y las pantallas.

const { incidenteSsl } = require('../revision/certificados');
const { incidenteSlo } = require('../slo/informe');
const {
  enMantencion, buscarActivo, buscarServidor,
} = require('../servidores/dominio');

const ERRORES_DE_RED = new Set([
  'PUERTO_CERRADO', 'TIMEOUT_CONEXION', 'TIMEOUT_RESPUESTA',
  'CONEXION_CORTADA', 'DNS', 'INALCANZABLE', 'SSL',
]);
const deRed = (a) => ERRORES_DE_RED.has(a.error?.tipo);
const nombreItem = (a) =>
  `${a.nombre}${a.servicio ? ` /${a.servicio}` : ` :${a.puerto}`}`;

// "Servidor sin respuesta" solo si fallan todas y ninguna alcanzó a
// responder HTTP (si alguna devolvió un 500, el servidor está arriba:
// son fallas de cada API).
const servidorCaido = {
  aplica: ({ vigiladas, fallas }) => vigiladas.length >= 2
    && fallas.length === vigiladas.length && fallas.every(deRed),
  grupo({ s, fallas }) {
    const tipos = new Set(fallas.map((a) => a.error?.tipo));
    const comun = tipos.size === 1 ? fallas[0].error : null;
    const n = fallas.length;
    return {
      clave: 'servidor',
      alcance: 'servidor',
      nivel: 'error',
      titulo: 'Servidor sin respuesta',
      tipo: comun?.titulo || 'Todas las APIs fallan',
      causa: comun
        ? `Las ${n} APIs de ${s.host} fallan con el mismo error.`
          + ` ${comun.causa}`
        : `Las ${n} APIs de ${s.host} fallan a la vez: el servidor está`
          + ' apagado, sin red o con un problema general.',
      sugerencia: comun?.sugerencia || `Entra a ${s.host} y revisa que esté`
        + ' encendido, con red y con espacio en disco.',
      apis: fallas.map(nombreItem),
      miembros: fallas,
      final: true,
    };
  },
};

const mongoCaido = {
  aplica: ({ fallas }) =>
    fallas.filter((a) => a.error?.tipo === 'MONGO').length >= 2,
  grupo({ s, fallas }) {
    const mongo = fallas.filter((a) => a.error?.tipo === 'MONGO');
    return {
      clave: 'mongo',
      alcance: 'mongo',
      nivel: 'error',
      titulo: `MongoDB no disponible (${mongo.length} APIs)`,
      tipo: 'Base de datos no disponible',
      causa: `${mongo.length} APIs de ${s.host} no pueden conectarse a`
        + ' MongoDB al mismo tiempo: el problema es la base de datos, no'
        + ' cada API.',
      sugerencia: mongo[0].error.sugerencia,
      apis: mongo.map(nombreItem),
      miembros: mongo,
    };
  },
};

// El propio puerto del gateway y los servicios que pasan por él (todos
// tienen puerto = puerto del gateway).
const caidasGateway = ({ srvCfg, fallas }) => {
  const puertoGw = srvCfg?.gateway?.puerto;
  if (!puertoGw) return [];
  return fallas.filter((a) => a.puerto === puertoGw && deRed(a));
};

const gatewayCaido = {
  aplica: (caso) => caidasGateway(caso).length >= 2,
  grupo(caso) {
    const gw = caidasGateway(caso);
    const puertoGw = caso.srvCfg.gateway.puerto;
    return {
      clave: 'gateway',
      alcance: 'gateway',
      nivel: 'error',
      titulo: `Gateway sin respuesta (${gw.length} APIs)`,
      tipo: gw[0].error.titulo,
      causa: `El gateway de ${caso.s.host} (:${puertoGw}) no responde, así`
        + ' que ninguna API que depende de él es alcanzable.'
        + ` ${gw[0].error.causa}`,
      sugerencia: gw[0].error.sugerencia,
      apis: gw.map(nombreItem),
      miembros: gw,
    };
  },
};

// En orden: cada regla que aplica arma su grupo y saca sus APIs de la
// lista; "final" corta las siguientes.
const REGLAS_SERVIDOR = [servidorCaido, mongoCaido, gatewayCaido];

function grupoApi(a) {
  return {
    alcance: 'api',
    nivel: 'error',
    titulo: nombreItem(a),
    tipo: a.error?.titulo || a.detalle,
    causa: a.error?.causa || a.detalle,
    sugerencia: a.error?.sugerencia || '',
    apis: [nombreItem(a)],
  };
}

class Agrupador {
  // vista: VistaEstado. slo(): resultado del SLO del mes (o null).
  constructor({ vista, slo, pantallas }) {
    this.vista = vista;
    this.slo = slo;
    this.pantallas = pantallas;
  }

  agrupar() {
    const grupos = new Map();
    for (const s of this.vista.servidores()) {
      if (!s.mantencion) this.#deServidor(s, grupos);
    }
    this.#deSlo(grupos);
    this.#dePantallas(grupos);
    return grupos;
  }

  #deServidor(s, grupos) {
    const agregar = (clave, g) => grupos.set(`${s.nombre}|${clave}`, {
      servidor: s.nombre, persistir: !s.demo, ...g,
    });
    const ssl = incidenteSsl(s.nombre, s.host, s.ssl);
    if (ssl) agregar('ssl', { alcance: 'ssl', ...ssl });

    const vigiladas = s.apis
      .filter((a) => a.nivel !== 'sinacceso' && a.nivel !== 'pendiente');
    const caso = {
      s,
      srvCfg: buscarActivo(s.nombre),
      vigiladas,
      fallas: vigiladas.filter((a) => a.nivel === 'error'),
    };
    if (!caso.fallas.length) return;

    for (const regla of REGLAS_SERVIDOR) {
      if (!regla.aplica(caso)) continue;
      const { clave, miembros, final, ...g } = regla.grupo(caso);
      agregar(clave, g);
      if (final) return;
      caso.fallas = caso.fallas.filter((a) => !miembros.includes(a));
    }
    for (const a of caso.fallas) agregar(a.id, grupoApi(a));
  }

  // APIs cuyo presupuesto de error del mes está en riesgo o agotado.
  #deSlo(grupos) {
    for (const f of this.slo()?.apis || []) {
      const srv = buscarServidor(f.servidor);
      if (!srv || enMantencion(srv)) continue;
      const inc = incidenteSlo(f);
      if (inc) {
        grupos.set(`${f.servidor}|slo:${f.id}`, {
          servidor: f.servidor, persistir: true, ...inc,
        });
      }
    }
  }

  // Sin reportes, sin WebSocket o con muchos errores de JavaScript.
  #dePantallas(grupos) {
    for (const [clave, g] of this.pantallas.grupos()) {
      const srv = buscarActivo(g.servidor);
      if (srv && enMantencion(srv)) continue;
      grupos.set(clave, g);
    }
  }
}

module.exports = { Agrupador };
