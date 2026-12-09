// Conteos sobre los historiales [t, ...] que guarda cada pantalla.

const HORA = 3600e3;

// Deja solo lo de la última hora.
const ultimaHora = (historial, ahora) =>
  (historial || []).filter(([t]) => ahora - t < HORA);

// Llamadas (o reproducciones de audio) buenas y fallidas en `ms`.
function llamadasEn(l, ms, ahora) {
  return (l.historial || [])
    .filter(([t]) => ahora - t < ms)
    .reduce((s, [, ok, f]) => ({ ok: s.ok + ok, f: s.f + f }), { ok: 0, f: 0 });
}

const sumaEn = (historial, ms, ahora) => (historial || [])
  .filter(([t]) => ahora - t < ms)
  .reduce((s, [, n]) => s + n, 0);

// Impresiones fallidas del tótem en `ms`.
const fallidasEn = (p, ms, ahora) =>
  sumaEn(p.tickets?.historialFallidas, ms, ahora);

// Errores de JavaScript (o de la app) en `ms`.
const erroresEn = (p, ms, ahora) => sumaEn(p.ocurrencias, ms, ahora);

module.exports = {
  HORA,
  ultimaHora,
  llamadasEn,
  sumaEn,
  fallidasEn,
  erroresEn,
};
