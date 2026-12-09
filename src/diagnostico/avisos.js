// Diagnósticos de casos en que la API responde, pero no como se espera:
// lenta, limitada (429), otro servicio en el puerto del WebSocket,
// login del gateway rechazado, servicio retirado o reinicio.

const {
  miles,
  donde,
  rutaTecnica,
  mensajeDe,
  conMensaje,
} = require('./comun');

function lenta(ms, ctx) {
  return {
    tipo: 'LENTA',
    tecnico: `GET ${donde(ctx)}${rutaTecnica(ctx)} → ${ms} ms`
      + ` (límite ${ctx.lentoMs} ms)`,
    titulo: `Lenta (${miles(ms)} ms)`,
    causa: `${ctx.nombre} respondió bien pero tardó ${miles(ms)} ms (el`
      + ` límite es ${miles(ctx.lentoMs)} ms): carga alta en el servidor,`
      + ' consultas lentas a MongoDB o red congestionada.',
    sugerencia: 'Si se repite, revisa CPU y memoria del servidor'
      + ' ("pm2 monit") y los tiempos de MongoDB.',
  };
}

// El puerto atiende, pero no entrega una sesión Socket.IO: hay otro
// servicio en ese puerto o el WebSocket está mal configurado. Los
// clientes (visores, UAC) no podrán conectarse.
function noSocketIO(codigo, cuerpo, ctx) {
  const msg = mensajeDe(cuerpo);
  return {
    tipo: 'NO_SOCKETIO',
    tecnico: `GET ${ctx.host}:${ctx.puerto}/socket.io/?EIO=4&transport=`
      + `polling → HTTP ${codigo}${conMensaje(msg)}`,
    titulo: 'Responde, pero no como Socket.IO',
    causa: `El puerto ${ctx.puerto} contesta HTTP ${codigo} en vez de abrir`
      + ` una sesión de ${ctx.nombre}: en ese puerto corre otro servicio, o`
      + ' el WebSocket arrancó con una configuración distinta.',
    sugerencia: `En ${ctx.host}, revisa qué proceso usa el puerto`
      + ` ("sudo ss -tlnp | grep ${ctx.puerto}") y que sea ${ctx.nombre}.`,
  };
}

// 429: la API (o el gateway) limita peticiones. Responde: es aviso.
function limitada(codigo, cuerpo, ctx) {
  const msg = mensajeDe(cuerpo);
  const delGateway =
    ctx.viaGateway && /mensajeError|gateway/i.test(cuerpo || '');
  const quien = delGateway ? 'El gateway' : ctx.nombre;
  return {
    tipo: 'HTTP_429',
    tecnico: `GET ${donde(ctx)}${rutaTecnica(ctx)} → HTTP`
      + ` ${codigo}${conMensaje(msg)}`,
    titulo: 'Demasiadas peticiones (429)',
    causa: `${quien} está rechazando peticiones por límite de tasa (rate`
      + ' limit): recibe más tráfico del permitido. La API está viva, pero'
      + ' algunos usuarios pueden estar recibiendo errores.',
    sugerencia: 'Revisa si hay tráfico anormal o si el límite'
      + ' (express-rate-limit / globalLimiter del gateway) es demasiado'
      + ' bajo para la operación normal.',
  };
}

function loginFallido(error, ctx) {
  return {
    tipo: 'LOGIN',
    tecnico: `POST ${ctx.host}:${ctx.puertoGateway}/login/login → ${error}`,
    titulo: 'Login del monitor falló',
    causa: 'El gateway pide JWT y el usuario de credenciales.json fue'
      + ` rechazado: ${error}. Sin login no se puede revisar`
      + ` ${ctx.nombre}.`,
    sugerencia: 'Revisa idEjecutivo y password en credenciales.json (y'
      + ' que el usuario no tenga cambio de clave pendiente).',
  };
}

function servicioRetirado(ctx) {
  return {
    tipo: 'GW_SIN_SERVICIO',
    tecnico: `GET ${donde(ctx)}/health → 404 Servicio no encontrado`,
    titulo: 'El gateway ya no publica este servicio',
    causa: `El gateway de ${ctx.host} ya no tiene configurado`
      + ` "${ctx.servicio}" (config/apis.js).`,
    sugerencia: 'Si fue a propósito, usa "Re-detectar" en la pestaña'
      + ' Servidores para actualizar la lista.',
  };
}

// Reinicio entre dos revisiones (cambió la hora de inicio del proceso).
function reiniciada(previoInicio, nuevoInicio, ctx) {
  const hora = new Date(nuevoInicio).toLocaleString('es-CL');
  return {
    tipo: 'REINICIO',
    tecnico: `inicio del proceso: ${previoInicio} → ${nuevoInicio}`,
    titulo: 'Se reinició',
    causa: `${ctx.nombre} se reinició entre dos revisiones. Si nadie la`
      + ' reinició a propósito, probablemente se cayó y pm2 o Docker la'
      + ' levantó de nuevo.',
    sugerencia: 'Revisa en "pm2 logs" o "docker logs" el error justo'
      + ` antes de ${hora}.`,
  };
}

module.exports = {
  lenta,
  noSocketIO,
  limitada,
  loginFallido,
  servicioRetirado,
  reiniciada,
};
