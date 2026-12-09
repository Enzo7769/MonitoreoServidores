// Lo que se manda a la pestaña "Pantallas" por cada pantalla.

const { TIPOS_AUDIO } = require('./opciones');
const { nombreTipo } = require('./formato');
const {
  HORA, llamadasEn, fallidasEn, erroresEn,
} = require('./conteos');

const MIN = 60e3;

function ticketsDe(p, ahora) {
  if (!p.tickets) return null;
  return {
    hoy: p.tickets.hoy || 0,
    ultimo: p.tickets.ultimo || null,
    fallidas15: fallidasEn(p, 15 * MIN, ahora),
    fallidas60: fallidasEn(p, HORA, ahora),
  };
}

function llamadasDe(p, op, ahora) {
  return (p.llamadas || []).map((l) => {
    const v5 = llamadasEn(l, op.llamadasMin * MIN, ahora);
    const v60 = llamadasEn(l, HORA, ahora);
    return {
      metodo: l.metodo,
      url: l.url,
      ruta: l.ruta,
      nombre: l.nombre,
      error: l.error || '',
      ultimoOk: l.ultimoOk || null,
      ultimoFallo: l.ultimoFallo || null,
      ok5: v5.ok,
      fallos5: v5.f,
      ok60: v60.ok,
      fallos60: v60.f,
    };
  }).filter((l) => l.ok60 + l.fallos60 > 0);
}

function audioDe(p, op, ahora) {
  return (p.audio || []).map((a) => {
    const v = llamadasEn(a, op.audioMin * MIN, ahora);
    const v60 = llamadasEn(a, HORA, ahora);
    return {
      tipo: a.tipo,
      nombreTipo: TIPOS_AUDIO[a.tipo],
      ok: v.ok,
      fallos: v.f,
      ok60: v60.ok,
      fallos60: v60.f,
      error: a.error || '',
      ultimoOk: a.ultimoOk || null,
      ultimoFallo: a.ultimoFallo || null,
      src: a.src || '',
      voz: a.voz || '',
    };
  });
}

// p: pantalla guardada; est: resultado de evaluar().
function vistaPantalla(p, est, { nombre, op, ahora }) {
  return {
    id: p.id,
    nombre,
    alias: p.alias || '',
    nombreReportado: p.nombre || '',
    tipo: p.tipo,
    nombreTipo: nombreTipo(p.tipo),
    ids: p.ids || {},
    servidor: p.servidor || null,
    demo: !!p.demo,
    pagina: p.pagina,
    ip: p.ip,
    ua: p.ua,
    primeraVez: p.primeraVez,
    ultimoLatido: p.ultimoLatido,
    abiertaDesde: p.abiertaDesde || null,
    cargas: p.cargas || 0,
    carga: p.carga || null,
    memoriaMB: p.memoriaMB ?? null,
    bloqueoMaxMs: p.bloqueoMaxMs ?? null,
    sockets: p.sockets || [],
    componentes: p.componentes || [],
    tickets: ticketsDe(p, ahora),
    llamadas: llamadasDe(p, op, ahora),
    audio: audioDe(p, op, ahora),
    voces: p.voces || [],
    errores15: erroresEn(p, 15 * MIN, ahora),
    errores60: erroresEn(p, HORA, ahora),
    errores: (p.errores || []).map(({ clave, historial, ...e }) => e),
    eventos: [...(p.eventos || [])].reverse(),
    nivel: est.nivel,
    detalle: est.detalle,
    porServidor: !!est.porServidor,
  };
}

module.exports = { vistaPantalla };
