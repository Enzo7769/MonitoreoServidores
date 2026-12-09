// Título con fecha, estado general y los cuatro indicadores.
import { Config } from '../comun/config.js';
import { plural } from '../comun/formato.js';
import { ICONO } from './iconos.js';

const FORMATO_FECHA = {
  weekday: 'long',
  day: '2-digit',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
};

export function fechaTxt(estado) {
  if (!estado.actualizado) return 'Primera revisión en curso…';
  const locale = Config.obtener().locale;
  return new Date(estado.actualizado)
    .toLocaleString(locale, FORMATO_FECHA)
    .replace(/^./, (c) => c.toUpperCase());
}

export function estadoGeneralHtml(general) {
  return `<span class="estado-general ${general.nivel}">`
    + `${general.texto}</span>`;
}

function tile({ clase, etiqueta, numero, pie, icono }) {
  return `<div class="tile ${clase}">
    <div class="etiqueta">${etiqueta}</div>
    <div class="numero">${numero}</div>
    <div class="pie">${pie}</div>${icono}
  </div>`;
}

const unir = (partes) => partes.filter(Boolean).join(' · ');
const nivel = (hay, mal) => (hay ? mal : 'ok');

// Cada función arma un indicador; para sumar uno, se agrega aquí.
const TILES = [
  (t) => ({
    clase: t.operativos === t.total ? 'ok' : 'aviso',
    etiqueta: 'Servidores operativos',
    numero: `${t.operativos}<small>/ ${t.total}</small>`,
    pie: unir([
      t.operativos === t.total
        ? 'Todos sin problemas'
        : `${t.total - t.operativos} requieren atención`,
      t.enMantencion && `🔧 ${t.enMantencion} en mantención`,
    ]),
    icono: ICONO.servidor,
  }),
  (t) => ({
    clase: nivel(t.conProblemas, 'aviso'),
    etiqueta: 'Servidores con problemas',
    numero: t.conProblemas,
    pie: t.conProblemas ? 'Alguna API caída o lenta' : 'Ninguno',
    icono: ICONO.aviso,
  }),
  (t) => ({
    clase: nivel(t.caidos, 'error'),
    etiqueta: 'Servidores caídos',
    numero: t.caidos,
    pie: t.caidos ? 'Sin respuesta de ninguna API' : 'Ninguno',
    icono: ICONO.caido,
  }),
  (t) => ({
    clase: nivel(t.apisCaidas, 'error'),
    etiqueta: 'APIs caídas',
    numero: `${t.apisCaidas}<small>/ ${t.apisTotal}</small>`,
    pie: unir([
      t.apisCaidas ? 'Sin respuesta' : 'Todas responden',
      t.apisLentas && plural(t.apisLentas, 'lenta', 'lentas'),
    ]),
    icono: ICONO.api,
  }),
];

export function tilesHtml(totales) {
  return TILES.map((crear) => tile(crear(totales))).join('');
}
