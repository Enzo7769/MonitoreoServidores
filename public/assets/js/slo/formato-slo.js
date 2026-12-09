// Formatos propios del SLO: porcentajes con más precisión,
// duraciones del presupuesto y burn rate.
import { Config } from '../comun/config.js';
import { cap } from '../comun/formato.js';

export function pct(v, decimales = 2) {
  if (v == null) return '—';
  const txt = v >= 99.9995 ? '100' : v.toFixed(decimales);
  return `${txt.replace('.', ',')} %`;
}

// Objetivos como 99,5 % llevan un decimal; 99 % ninguno.
export const pctObjetivo = (v) => pct(v, v % 1 ? 1 : 0);

export function dur(ms) {
  const min = Math.round(Math.abs(ms) / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${String(min % 60).padStart(2, '0')} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

export function burnTexto(v) {
  const clase = v >= 6 ? 'alto' : v >= 1 ? 'medio' : '';
  const txt = v < 0.05 ? '0' : v.toFixed(1).replace('.', ',');
  return `<span class="${clase}">${txt}×</span>`;
}

const dos = (n) => String(n).padStart(2, '0');

// El mes en curso y los dos anteriores, para el selector.
export function opcionesMes(actual) {
  const [anio, mes] = actual.split('-').map(Number);
  const locale = Config.obtener().locale;
  const formato = { month: 'long', year: 'numeric', timeZone: 'UTC' };
  const lista = [];
  for (let i = 0; i < 3; i++) {
    const d = new Date(Date.UTC(anio, mes - 1 - i, 15));
    const valor = `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}`;
    const nombre = cap(d.toLocaleDateString(locale, formato));
    const enCurso = i === 0 ? ' (en curso)' : '';
    lista.push(`<option value="${valor}">${nombre}${enCurso}</option>`);
  }
  return lista.join('');
}
