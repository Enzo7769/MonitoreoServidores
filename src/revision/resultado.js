// Forma de los resultados de una revisión.
// nivel: 'ok' (verde) | 'aviso' (amarillo) | 'error' (rojo)
//        | 'sinacceso' (gris) | 'pendiente'

// Resultado con diagnóstico: "detalle" es el título corto; "error" trae
// causa y sugerencia.
function conError(nivel, error, extra = {}) {
  return { ...extra, nivel, detalle: error.titulo, error };
}

const PENDIENTE = Object.freeze({
  nivel: 'pendiente',
  detalle: 'Esperando primera revisión',
  historial: Object.freeze([]),
});

// Lo que se guarda de cada respuesta para mostrar en el detalle.
const base = (r, ruta) => ({
  ms: r.ms,
  codigo: r.codigo,
  ruta,
  cuerpo: r.cuerpo.slice(0, 300),
});

const es2xx = (codigo) => codigo >= 200 && codigo < 300;
// 5xx salvo 501 (no implementado): la API o una dependencia falló.
const esFallaServidor = (codigo) => codigo >= 500 && codigo !== 501;

module.exports = { conError, PENDIENTE, base, es2xx, esFallaServidor };
