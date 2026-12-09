// Los WebSockets de DTS son Socket.IO: el saludo real es una petición
// "polling" de Engine.IO, que debe responder 200 con una sesión:
//   0{"sid":"...", ...}   (EIO=3 antepone el largo: "96:0{...")

const { pedirAuto } = require('./sondas');

const RUTA_SOCKETIO = '/socket.io/?EIO=4&transport=polling';

const esSesion = (codigo, cuerpo) =>
  codigo === 200 && /^(\d+:)?0\{.*"sid"/s.test(cuerpo || '');

async function probarSocketIO(preferido, host, port, timeoutMs) {
  let r = await pedirAuto(preferido, host, port, RUTA_SOCKETIO, timeoutMs);
  // Servidores con python-socketio antiguo solo hablan Engine.IO 3.
  if (r.codigo === 400 && /unsupported|version/i.test(r.cuerpo)) {
    const ruta = RUTA_SOCKETIO.replace('EIO=4', 'EIO=3');
    r = await pedirAuto(r.proto, host, port, ruta, timeoutMs);
  }
  return { ...r, sesion: esSesion(r.codigo, r.cuerpo) };
}

module.exports = { probarSocketIO, RUTA_SOCKETIO };
