// Diagnóstico de una API con falla: qué pasa y qué revisar.
import { esc, hace } from '../comun/formato.js';

function ultimoOkTxt(api) {
  return api.ultimoOk
    ? `último OK ${hace(api.ultimoOk)}`
    : 'sin respuestas OK desde que arrancó el monitor';
}

export function diagnosticoHtml(api) {
  const e = api.error;
  const icono = api.nivel === 'error' ? '✕' : '⚠';
  const desde = api.desde ? hace(api.desde) : '—';
  return `<div class="diag">
    <span class="tipo-error">${icono} ${esc(e.titulo)}</span>
    <span><b>Por qué pasa:</b> ${esc(e.causa)}</span>
    <span><b>Qué revisar:</b> ${esc(e.sugerencia)}</span>
    <code>${esc(e.tecnico)}</code>
    <span class="meta-diag">Falla desde ${desde} · ${ultimoOkTxt(api)}</span>
  </div>`;
}
