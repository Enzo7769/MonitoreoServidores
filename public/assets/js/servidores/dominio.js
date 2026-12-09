// Reglas de la página Servidores. Sin DOM ni HTML.
import { plural } from '../comun/formato.js';

export const NOMBRE_TIPO = Object.freeze({
  directo: 'Directo',
  gateway: 'Con gateway',
  proxy: 'Con proxy',
});

const PUERTO_TIPO = Object.freeze({
  gateway: ' · gateway en :3022',
  proxy: ' · proxy en :3023',
});

export const puertoDelTipo = (tipo) => PUERTO_TIPO[tipo] || '';

// "https://Maipu.dts.lat:3000/x" → "maipu.dts.lat"
export function normalizarHost(texto) {
  return String(texto || '').trim().toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .split(/[/:?#]/)[0];
}

export const nombreDesdeHost = (host) => host.split('.')[0];

export function describir(s) {
  const partes = [plural(s.directas, 'puerto directo', 'puertos directos')];
  if (s.viaGateway) {
    partes.push(`${s.viaGateway} servicios vía :${s.puertoGateway}`);
  }
  return partes.join(' + ');
}

// La demo primero; luego alfabético.
export function ordenarServidores(servidores) {
  return servidores
    .sort((a, b) => (b.demo - a.demo) || a.nombre.localeCompare(b.nombre));
}

// APIs que faltan, en el formato que espera /api/servidores/vigilar.
export function faltantesParaVigilar(faltantes) {
  return {
    puertos: faltantes.filter((x) => x.puerto).map((x) => x.puerto),
    servicios: faltantes.filter((x) => x.servicio).map((x) => x.servicio),
  };
}

export function textoDuracion(minutos) {
  if (minutos < 60) return `${minutos} min`;
  return `${minutos / 60} ${minutos === 60 ? 'hora' : 'horas'}`;
}
