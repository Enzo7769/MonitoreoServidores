// Acumulado de revisiones: cuántas, cuántas fallaron y tiempos de
// respuesta. Lo usan el dashboard y el resumen diario.
//
// Niveles guardados en cada ciclo: o = ok, a = aviso, e = error,
// s = sin acceso, m = falla durante una mantención (s y m no cuentan
// para la disponibilidad).

const CODIGO = Object.freeze({
  ok: 'o', aviso: 'a', error: 'e', sinacceso: 's',
});

const noCuenta = (nivel) => nivel === 's' || nivel === 'm';

const nuevoAcum = () => ({
  checks: 0, fallas: 0, avisos: 0, sumMs: 0, nMs: 0, maxMs: 0,
});

function sumar(acum, falla, aviso, ms) {
  acum.checks++;
  if (falla) acum.fallas++;
  if (aviso) acum.avisos++;
  if (ms != null) {
    acum.sumMs += ms;
    acum.nMs++;
    if (ms > acum.maxMs) acum.maxMs = ms;
  }
}

const disponibilidad = (a) =>
  (a.checks ? (1 - a.fallas / a.checks) * 100 : null);
const msPromedio = (a) => (a.nMs ? Math.round(a.sumMs / a.nMs) : null);

// "servidor|id" -> ["servidor", "id"]
function separarClave(clave) {
  const corte = clave.indexOf('|');
  return [clave.slice(0, corte), clave.slice(corte + 1)];
}

module.exports = {
  CODIGO,
  noCuenta,
  nuevoAcum,
  sumar,
  disponibilidad,
  msPromedio,
  separarClave,
};
