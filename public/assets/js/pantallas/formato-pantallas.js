// Formatos de la página Pantallas. Los tiempos relativos se
// calculan con la hora del servidor (reloj.ahora) para que no
// dependan del reloj del PC que mira el panel.
import { Config } from '../comun/config.js';

export const reloj = { ahora: null };

const locale = () => Config.obtener().locale;

export function hace(ts, ahora = reloj.ahora || Date.now()) {
  if (!ts) return '—';
  const s = Math.max(0, Math.round((ahora - ts) / 1000));
  if (s < 60) return `hace ${s} s`;
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} d`;
}

// "hace 5 min" → "5 min" (para etiquetas cortas).
export const lapso = (ts) => hace(ts).replace('hace ', '');

export function fecha(ts) {
  if (!ts) return '—';
  const formato = { dateStyle: 'short', timeStyle: 'medium' };
  return new Date(ts).toLocaleString(locale(), formato);
}

export function ms(v) {
  if (v == null) return '—';
  if (v < 1000) return `${v} ms`;
  const s = (v / 1000).toLocaleString(locale(), { maximumFractionDigits: 1 });
  return `${s} s`;
}

export function horaMinuto(ts) {
  const formato = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  return new Date(ts).toLocaleTimeString(locale(), formato);
}

export function horaCompleta(ts) {
  return new Date(ts).toLocaleTimeString(locale(), { hourCycle: 'h23' });
}

export const numero = (n) => n.toLocaleString(locale());
