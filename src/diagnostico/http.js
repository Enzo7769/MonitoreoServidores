// Respuesta HTTP de error (5xx) de la API o del gateway.
// Reglas en orden: la primera que aplica arma el diagnóstico.

const {
  donde,
  rutaTecnica,
  revisarProceso,
  mensajeDe,
  conMensaje,
  primeraRegla,
} = require('./comun');

const pareceMongo = (texto) => new RegExp('mongo|27017|'
  + 'MongoServerSelectionError|MongoNetworkError|topology|'
  + 'buffering timed out', 'i').test(texto);

// ': "mensaje"' o '.' (fin de frase) si no hay mensaje.
const dosPuntos = (msg) => (msg ? `: "${msg}"` : '.');
// '. Mensaje: "mensaje"' o '.'.
const mensajeFinal = (msg) => (msg ? `. Mensaje: "${msg}"` : '.');

const mongo = {
  aplica: (h) => pareceMongo(h.msg),
  crear: (h) => ({
    tipo: 'MONGO',
    titulo: 'Base de datos no disponible',
    causa: `${h.ctx.nombre} respondió ${h.codigo} porque no puede`
      + ` conectarse a MongoDB${dosPuntos(h.msg)}`,
    sugerencia: 'Revisa que MongoDB esté arriba ("systemctl status mongod"'
      + ' o su contenedor) y la cadena de conexión del .env de la API.',
  }),
};

const gateway502 = {
  aplica: (h) => h.ctx.viaGateway && h.codigo === 502,
  crear: ({ ctx }) => ({
    tipo: 'GW_502',
    titulo: 'El gateway no llega a la API (502)',
    causa: `El gateway responde, pero ${ctx.nombre} detrás de él`
      + ` (localhost:${ctx.puertoInterno ?? '?'}) no contesta: la API está`
      + ' detenida o caída.',
    sugerencia: revisarProceso(ctx),
  }),
};

const gateway503 = {
  aplica: (h) => h.ctx.viaGateway && h.codigo === 503,
  crear: ({ ctx }) => ({
    tipo: 'GW_503',
    titulo: 'Circuito abierto en el gateway (503)',
    causa: `El gateway dejó de enviar peticiones a ${ctx.nombre} después de`
      + ' varias fallas seguidas (circuit breaker). Lo vuelve a intentar'
      + ' solo en ~60 s.',
    sugerencia: `El problema real está en ${ctx.nombre}:`
      + ` ${revisarProceso(ctx)}`,
  }),
};

const tardo504 = {
  aplica: (h) => h.codigo === 504,
  crear: ({ ctx }) => ({
    tipo: 'HTTP_504',
    titulo: 'La API tardó demasiado (504)',
    causa: `${ctx.viaGateway ? 'El gateway' : 'El proxy'} esperó a`
      + ` ${ctx.nombre} y no respondió a tiempo: está colgada o muy lenta.`,
    sugerencia: `Revisa CPU, memoria y logs de ${ctx.nombre}; verifica que`
      + ' MongoDB responda rápido.',
  }),
};

const delGateway = {
  aplica: (h) => h.ctx.viaGateway && /mensajeError/.test(h.cuerpo || ''),
  crear: ({ ctx, codigo, msg }) => ({
    tipo: 'GW_ERROR',
    titulo: `Error del gateway (${codigo})`,
    causa: `El gateway falló al reenviar la petición a`
      + ` ${ctx.nombre}${dosPuntos(msg)}`,
    sugerencia: `Revisa los logs de APIGatewayFila en ${ctx.host}.`,
  }),
};

const pasarela502 = {
  aplica: (h) => h.codigo === 502,
  crear: ({ ctx, msg }) => ({
    tipo: 'HTTP_502',
    titulo: 'Error de pasarela (502)',
    causa: 'Un intermediario no obtuvo respuesta válida: un proxy delante'
      + ` de ${ctx.nombre} no llega a ella, o ${ctx.nombre} llama a otro`
      + ` servicio que está caído${mensajeFinal(msg)}`,
    sugerencia: 'Revisa si hay un proxy (nginx / Apache) delante de la API'
      + ` y los servicios que ${ctx.nombre} consume; mira sus logs.`,
  }),
};

const noDisponible503 = {
  aplica: (h) => h.codigo === 503,
  crear: ({ ctx, msg }) => ({
    tipo: 'HTTP_503',
    titulo: 'Servicio no disponible (503)',
    causa: `${ctx.nombre} indica que no está lista: está arrancando, en`
      + ` mantención o una dependencia está caída${dosPuntos(msg)}`,
    sugerencia: `Revisa los logs de ${ctx.nombre}.`,
  }),
};

const errorInterno = {
  aplica: () => true,
  crear: ({ ctx, codigo, msg }) => ({
    tipo: `HTTP_${codigo}`,
    titulo: `Error interno de la API (${codigo})`,
    causa: `${ctx.nombre} respondió ${codigo}: algo falló dentro de la API`
      + ' (excepción no controlada o dependencia caída)'
      + `${mensajeFinal(msg)}`,
    sugerencia: `Revisa los logs de ${ctx.nombre} (carpeta logs/ o`
      + ' "pm2 logs") a la hora del error.',
  }),
};

const REGLAS = [
  mongo, gateway502, gateway503, tardo504, delGateway, pasarela502,
  noDisponible503, errorInterno,
];

function deHttp(codigo, cuerpo, ctx) {
  const msg = mensajeDe(cuerpo);
  const tecnico = `GET ${donde(ctx)}${rutaTecnica(ctx)} → HTTP`
    + ` ${codigo}${conMensaje(msg)}`;
  const { tipo, ...resto } =
    primeraRegla(REGLAS, { codigo, cuerpo, ctx, msg });
  return { tipo, tecnico, ...resto };
}

module.exports = { deHttp };
