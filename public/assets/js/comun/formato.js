// Funciones puras para mostrar textos, números, fechas y duraciones.
import { Config } from './config.js';

const ENTIDADES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const locale = () => Config.obtener().locale;

export function esc(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => ENTIDADES[c]);
}

export function cap(valor) {
  const s = String(valor ?? '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function plural(n, singular, varios) {
  return `${n} ${n === 1 ? singular : varios}`;
}

// ---- Números -----------------------------------------------------------

export function fmtMs(v) {
  if (v == null) return '—';
  return `${Math.round(v).toLocaleString(locale())} ms`;
}

export function fmtPct(v, decimales = 2) {
  if (v == null) return '—';
  const txt = v >= 99.995 ? '100' : v.toFixed(decimales);
  return `${txt.replace('.', ',')} %`;
}

export function promedio(valores) {
  if (!valores.length) return null;
  return valores.reduce((a, b) => a + b, 0) / valores.length;
}

// ---- Tiempo ------------------------------------------------------------

export function relojMmSs(segundos) {
  const s = Math.max(0, Math.round(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function cuentaRegresiva(ts) {
  return relojMmSs(((ts || 0) - Date.now()) / 1000);
}

export function hace(ts) {
  if (!ts) return '—';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return `hace ${s}s`;
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} d`;
}

export function duracionCorta(seg) {
  if (seg < 3600) return `${Math.max(1, Math.round(seg / 60))} min`;
  if (seg < 86400) return `${Math.round(seg / 3600)} h`;
  return `${Math.round(seg / 86400)} d`;
}

export function duracion(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

// ---- Fechas ------------------------------------------------------------

const HH_MM = { hour: '2-digit', minute: '2-digit' };
const DD_MM = { day: '2-digit', month: '2-digit' };

export function hora(ts) {
  return new Date(ts).toLocaleTimeString(locale(), HH_MM);
}

export function fechaHora(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleString(locale(), { ...DD_MM, ...HH_MM });
}

export function fechaCorta(ts) {
  return new Date(ts).toLocaleString(locale(), DD_MM);
}

export function fechaDia(ts) {
  return new Date(ts).toLocaleDateString(locale());
}

// AAAA-MM-DD en hora local (para <input type="date">).
export function fechaIso(fecha = new Date()) {
  const dos = (n) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}`
    + `-${dos(fecha.getDate())}`;
}
