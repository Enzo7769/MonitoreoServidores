// Mapa de calor: una fila por grupo y una celda por tramo de tiempo.
import { variableCss } from '../comun/dom.js';
import { esc, fechaHora, fmtPct } from '../comun/formato.js';
import { fechaEje } from './fechas-eje.js';

const SIN_DATOS = '<p class="nada">Sin datos en el periodo</p>';
const ETIQUETAS_EJE = 6;

function mezclar(a, b, t) {
  const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [ca, cb] = [rgb(a), rgb(b)];
  return '#' + ca
    .map((v, i) => Math.round(v + (cb[i] - v) * t)
      .toString(16).padStart(2, '0'))
    .join('');
}

// Cualquier falla debe notarse: las tasas bajas parten en 25 %.
export function colorFalla(tasa) {
  const cero = variableCss('--falla-0');
  if (tasa === 0) return cero;
  const intensidad = 0.25 + 0.75 * Math.sqrt(tasa);
  return mezclar(cero, variableCss('--falla'), intensidad);
}

function celdaHtml(c, gi, ci) {
  const datos = `data-g="${gi}" data-c="${ci}"`;
  if (!c) return `<span class="celda sin-dato" ${datos}></span>`;
  const fondo = colorFalla(c.fallas / c.checks);
  return `<span class="celda" ${datos} style="background:${fondo}"></span>`;
}

function filaHtml(g, gi) {
  const nombre = esc(g.etiqueta);
  return `<span class="fila-nombre" title="${nombre}">${nombre}</span>`
    + g.celdas.map((c, ci) => celdaHtml(c, gi, ci)).join('');
}

function tipCelda(g, c, inicio, bucketMs) {
  const rango = `${fechaHora(inicio)} – ${fechaHora(inicio + bucketMs)}`;
  const detalle = c
    ? `${c.fallas} fallas de ${c.checks} revisiones`
      + ` (${fmtPct((c.fallas / c.checks) * 100, 1)})`
    : 'Sin datos (monitor apagado)';
  return `<b>${esc(g.etiqueta)}</b>${rango}<br>${detalle}`;
}

export class MapaCalor {
  #tooltip;
  #rampa;

  constructor(tooltip, rampa) {
    this.#tooltip = tooltip;
    this.#rampa = rampa;
  }

  // datos: respuesta de /api/analitica (inicioBuckets, bucketMs).
  dibujar(cont, grupos, datos, horas) {
    if (!grupos.length) {
      cont.innerHTML = SIN_DATOS;
      return;
    }
    const n = grupos[0].celdas.length;
    cont.style.gridTemplateColumns =
      `minmax(110px, 180px) repeat(${n}, minmax(10px, 1fr))`;
    cont.innerHTML = grupos.map(filaHtml).join('')
      + this.#ejeHtml(n, datos, horas);
    this.#conectar(cont, grupos, datos);
    this.#pintarRampa();
  }

  #ejeHtml(n, datos, horas) {
    const cada = Math.max(1, Math.round(n / ETIQUETAS_EJE));
    let html = '<span></span>';
    for (let i = 0; i < n; i++) {
      const t = datos.inicioBuckets + i * datos.bucketMs;
      const txt = i % cada === 0 ? fechaEje(t, horas, horas <= 168) : '';
      html += `<span class="eje-x">${txt}</span>`;
    }
    return html;
  }

  #conectar(cont, grupos, datos) {
    const tip = this.#tooltip;
    cont.querySelectorAll('.celda').forEach((el) => {
      el.addEventListener('mousemove', (e) => {
        const g = grupos[el.dataset.g];
        const c = g.celdas[el.dataset.c];
        const inicio = datos.inicioBuckets + el.dataset.c * datos.bucketMs;
        tip.mostrar(e, tipCelda(g, c, inicio, datos.bucketMs));
      });
      el.addEventListener('mouseleave', () => tip.ocultar());
    });
  }

  #pintarRampa() {
    const cero = variableCss('--falla-0');
    const tope = variableCss('--falla');
    this.#rampa.style.background =
      `linear-gradient(90deg, ${cero}, ${colorFalla(0.0001)}, ${tope})`;
  }
}
