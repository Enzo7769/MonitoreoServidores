// Chips del encabezado con el total de servidores y APIs.
const TITULO_SIN_ACCESO = 'Servicios detrás del gateway que piden JWT.'
  + ' Configura credenciales.json.';

function chip(clase, texto, titulo) {
  const attr = titulo ? ` title="${titulo}"` : '';
  return `<span class="chip ${clase}"${attr}>${texto}</span>`;
}

// Cada regla devuelve un chip o '' si no corresponde mostrarlo.
const CHIPS = [
  (c) => chip(
    c.conProblema ? 'error' : 'ok',
    `${c.vigilados - c.conProblema}/${c.vigilados} servidores OK`,
  ),
  (c) => c.enMantencion
    && chip('mantencion', `🔧 ${c.enMantencion} en mantención`),
  (c) => chip('ok', `${c.apis.ok} OK`),
  (c) => c.apis.aviso && chip('aviso', `${c.apis.aviso} con aviso`),
  (c) => c.apis.error && chip('error', `${c.apis.error} caídas`),
  (c) => c.apis.sinacceso && chip(
    'sinacceso',
    `${c.apis.sinacceso} sin acceso`,
    TITULO_SIN_ACCESO,
  ),
];

export function resumenHtml(conteo) {
  return CHIPS.map((regla) => regla(conteo) || '').join('');
}
