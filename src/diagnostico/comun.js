// Piezas que comparten los diagnósticos.
//
// ctx: { nombre, host, puerto, ws, viaGateway, servicio, puertoGateway,
//        puertoInterno, ruta, timeoutMs, lentoMs }

const seg = (ms) => `${Math.round(ms / 1000)} s`;
const miles = (n) => n.toLocaleString('es-CL');

function donde(ctx) {
  return ctx.viaGateway
    ? `${ctx.host}:${ctx.puertoGateway}/${ctx.servicio}`
    : `${ctx.host}:${ctx.puerto}`;
}

// Ruta que se muestra en el detalle técnico.
const rutaTecnica = (ctx, viaGateway = '/health') =>
  (ctx.viaGateway ? viaGateway : ctx.ruta || '');

const revisarProceso = (ctx) => `En ${ctx.host}: revisa ${ctx.nombre} con`
  + ' "pm2 status" y "pm2 logs", o "docker ps -a" y "docker logs"; mira el'
  + ' último error y reiníciala.';

// Extrae un mensaje legible de la respuesta (JSON o HTML).
function mensajeDe(cuerpo) {
  if (!cuerpo) return '';
  try {
    const j = JSON.parse(cuerpo);
    const m = j.mensajeError || j.message || j.mensaje || j.error
      || j.detalle || j.status;
    return typeof m === 'string' ? m : JSON.stringify(m ?? j).slice(0, 160);
  } catch {
    return cuerpo.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      .slice(0, 160);
  }
}

// ' · "mensaje"' o '' si no hay mensaje.
const conMensaje = (msg) => (msg ? ` · "${msg}"` : '');

// Primer resultado de una lista de reglas { aplica, crear }.
function primeraRegla(reglas, ...args) {
  return reglas.find((r) => r.aplica(...args))?.crear(...args) ?? null;
}

module.exports = {
  seg,
  miles,
  donde,
  rutaTecnica,
  revisarProceso,
  mensajeDe,
  conMensaje,
  primeraRegla,
};
