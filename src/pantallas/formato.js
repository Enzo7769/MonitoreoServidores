// Limpieza de lo que mandan los navegadores y textos de hora.

const { capitalizar } = require('../comun/utiles');

const CONTROL = /[\u0000-\u001f\u007f]/g;

// Texto seguro: sin caracteres de control y con largo máximo.
function texto(v, max = 200) {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  return String(v).replace(CONTROL, ' ').trim().slice(0, max);
}

// Entero entre 0 y max, o null si no es un número válido.
function entero(v, max) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : null;
}

const DIAS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function horaLocal(ts, zona) {
  const formato = new Intl.DateTimeFormat('en-US', {
    timeZone: zona,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const p = Object.fromEntries(
    formato.formatToParts(ts).map((x) => [x.type, x.value]),
  );
  return {
    dia: DIAS.indexOf(p.weekday),
    minutos: Number(p.hour) * 60 + Number(p.minute),
  };
}

function aMinutos(hhmm, porDefecto) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : porDefecto;
}

function enHorario(ts, horario, zona) {
  if (!horario) return true;
  const { dia, minutos } = horaLocal(ts, zona);
  const dias =
    Array.isArray(horario.dias) ? horario.dias : [1, 2, 3, 4, 5, 6];
  return dias.includes(dia)
    && minutos >= aMinutos(horario.desde, 0)
    && minutos < aMinutos(horario.hasta, 1440);
}

// "14:05" en la zona del monitor.
const reloj = (ts, zona) => new Date(ts).toLocaleTimeString('es-CL', {
  timeZone: zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

const NOMBRE_TIPO = {
  visor: 'Visor', uac: 'UAC', totem: 'Tótem', front: 'Pantalla',
};
const nombreTipo = (tipo) =>
  NOMBRE_TIPO[tipo] || capitalizar(tipo || 'pantalla');

// Host y puerto de una URL (http, https, ws o wss), o null.
function destinoDe(url) {
  try {
    const u = new URL(url);
    const seguro = u.protocol === 'https:' || u.protocol === 'wss:';
    return {
      host: u.hostname.toLowerCase(),
      puerto: Number(u.port) || (seguro ? 443 : 80),
    };
  } catch {
    return null;
  }
}

module.exports = {
  texto,
  entero,
  enHorario,
  reloj,
  nombreTipo,
  destinoDe,
};
