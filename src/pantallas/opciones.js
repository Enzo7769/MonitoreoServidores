// Límites y opciones por defecto del monitoreo de pantallas (RUM).
// Las opciones se pueden cambiar en servidores.json → "rum".

const LIMITES = Object.freeze({
  cuerpo: 8 * 1024,
  pantallas: 2000,
  eventos: 40,
  errores: 30,
  llamadas: 40, // endpoints distintos que se recuerdan por pantalla
  eventosPendientes: 5000,
  // Mensajes por minuto desde una misma IP (una sucursal entera sale por
  // la misma) y desde una misma pantalla.
  cupoIpMinuto: 600,
  cupoPantallaMinuto: 30,
  // Sin reportes por más de 12 h: ya no se vigila.
  inactivaMs: 12 * 3600e3,
});

const TIPOS_MENSAJE = new Set([
  'hola', 'latido', 'socket', 'error', 'llamada', 'audio', 'adios',
]);
const TIPOS_AUDIO = Object.freeze({
  voz: 'Voz', sonido: 'Sonido', video: 'Video',
});
const ID_VALIDO = /^[a-z0-9-]{8,64}$/i;
const CLAVE_VALIDA = /^[\w.-]{1,40}$/;

const POR_DEFECTO = Object.freeze({
  // Sin latidos por más de N min: la pantalla se cayó, se colgó o
  // perdió la red.
  sinLatidoMin: 3,
  socketMin: 2, // WebSocket desconectado por más de N min
  erroresUmbral: 20, // errores de JavaScript en 15 min para avisar
  llamadasMin: 5, // ventana para juzgar las llamadas a APIs
  // Fallos de un mismo endpoint en esa ventana: error si ninguna salió
  // bien, aviso si algunas sí.
  fallosUmbral: 3,
  // Si la voz o el sonido fallaron en estos minutos y no volvieron a
  // sonar: error.
  audioMin: 15,
  // Tótem sin imprimir tickets por más de N min dentro de "horario"
  // (solo si hay horario): aviso.
  ticketsSinMin: 60,
  // { "dias": [1,2,3,4,5,6], "desde": "07:00", "hasta": "21:00" }
  // (0 = domingo). null = siempre.
  horario: null,
  olvidarDias: 7, // sin reportes por más de N días: se borran solas
  retencionEventosDias: 30,
  token: null, // si se define, rum.js debe mandarlo (data-token)
});

module.exports = {
  LIMITES,
  TIPOS_MENSAJE,
  TIPOS_AUDIO,
  ID_VALIDO,
  CLAVE_VALIDA,
  POR_DEFECTO,
};
