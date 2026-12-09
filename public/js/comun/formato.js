// Funciones puras para mostrar textos, fechas y duraciones.
import { Config } from './config.js';

const ENTIDADES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function esc(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => ENTIDADES[c]);
}

export function cap(valor) {
  const s = String(valor ?? '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function cuentaRegresiva(ts) {
  const s = Math.max(0, Math.round((ts - Date.now()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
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

export function hora(ts) {
  const opciones = { hour: '2-digit', minute: '2-digit' };
  return new Date(ts).toLocaleTimeString(Config.obtener().locale, opciones);
}

export function plural(n, singular, varios) {
  return `${n} ${n === 1 ? singular : varios}`;
}
