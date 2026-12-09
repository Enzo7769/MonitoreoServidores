// Gráfico de línea en SVG con cursor y tooltip.
import { fechaHora } from '../comun/formato.js';
import { fechaEje } from './fechas-eje.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MARGEN = Object.freeze({ l: 52, r: 14, t: 10, b: 24 });
const SIN_DATOS = '<div class="vacio">Sin datos en el periodo</div>';

// Marcas "redondas" del eje Y (1, 2, 2,5, 5 o 10 × 10^n).
export function marcasEje(min, max, n = 4) {
  const paso0 = (max - min) / n || 1;
  const mag = 10 ** Math.floor(Math.log10(paso0));
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * mag)
    .find((p) => p >= paso0);
  const ini = Math.floor(min / paso) * paso;
  const marcas = [];
  for (let v = ini; v <= max + paso * 0.001; v += paso) {
    marcas.push(+v.toFixed(6));
  }
  return marcas;
}

// Corta la línea donde faltan datos (monitor apagado)
// en vez de unir los puntos.
export function tramos(puntos, corteMs) {
  const lista = [];
  puntos.forEach((p, i) => {
    if (i === 0 || p.t - puntos[i - 1].t > corteMs) lista.push([]);
    lista[lista.length - 1].push(p);
  });
  return lista;
}

class Escala {
  constructor(W, H, op, marcas) {
    this.W = W;
    this.H = H;
    this.op = op;
    this.y0 = marcas[0];
    this.y1 = marcas[marcas.length - 1];
  }

  x(t) {
    const { desde, hasta } = this.op;
    const ancho = this.W - MARGEN.l - MARGEN.r;
    return MARGEN.l + ((t - desde) / (hasta - desde)) * ancho;
  }

  y(v) {
    const alto = this.H - MARGEN.t - MARGEN.b;
    const rango = this.y1 - this.y0 || 1;
    return MARGEN.t + (1 - (v - this.y0) / rango) * alto;
  }

  get base() {
    return this.H - MARGEN.b;
  }
}

function grillaYEje(e, marcas) {
  const { W, H, op } = e;
  const lineas = marcas.map((v) =>
    `<line x1="${MARGEN.l}" x2="${W - MARGEN.r}"`
    + ` y1="${e.y(v)}" y2="${e.y(v)}"/>`).join('');
  const etiquetasY = marcas.map((v) =>
    `<text x="${MARGEN.l - 8}" y="${e.y(v) + 4}" text-anchor="end">`
    + `${op.fmtY(v)}</text>`).join('');
  const nX = W < 420 ? 3 : 5;
  let etiquetasX = '';
  for (let i = 0; i <= nX; i++) {
    const t = op.desde + ((op.hasta - op.desde) * i) / nX;
    const ancla = i === 0 ? 'start' : i === nX ? 'end' : 'middle';
    etiquetasX += `<text x="${e.x(t)}" y="${H - 6}"`
      + ` text-anchor="${ancla}">${fechaEje(t, op.horas, false)}</text>`;
  }
  return `<g class="grilla">${lineas}</g>`
    + `<g class="eje">${etiquetasY}${etiquetasX}</g>`
    + `<line class="base" x1="${MARGEN.l}" x2="${W - MARGEN.r}"`
    + ` y1="${e.base}" y2="${e.base}"/>`;
}

function tramoSvg(e, tr, campo) {
  const d = tr.map((p, i) => `${i ? 'L' : 'M'}${e.x(p.t).toFixed(1)},`
    + `${e.y(p[campo]).toFixed(1)}`).join('');
  if (tr.length === 1) {
    return `<circle cx="${e.x(tr[0].t)}" cy="${e.y(tr[0][campo])}"`
      + ' r="3" fill="var(--serie)"/>';
  }
  const ultimo = tr[tr.length - 1];
  const area = `${d}L${e.x(ultimo.t)},${e.base}L${e.x(tr[0].t)},${e.base}Z`;
  return `<path class="area" d="${area}"/><path class="linea" d="${d}"/>`;
}

function cursorYZona(e) {
  return `<g class="cursor" style="display:none">`
    + `<line y1="${MARGEN.t}" y2="${e.base}"/><circle r="4"/></g>`
    + `<rect x="${MARGEN.l}" y="0" width="${e.W - MARGEN.l - MARGEN.r}"`
    + ` height="${e.H}" fill="transparent"/>`;
}

export class GraficoLinea {
  #tooltip;

  constructor(tooltip) {
    this.#tooltip = tooltip;
  }

  // op: { campo, desde, hasta, yMin, yMax, fmtY, fmtTipY,
  //       nombre, horas, corteMs }
  dibujar(cont, puntos, op) {
    cont.innerHTML = '';
    const validos = puntos.filter((p) => p[op.campo] != null);
    if (!validos.length) {
      cont.innerHTML = SIN_DATOS;
      return;
    }
    const marcas = marcasEje(op.yMin, op.yMax);
    const e = new Escala(cont.clientWidth, cont.clientHeight, op, marcas);
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${e.W} ${e.H}`);
    svg.innerHTML = grillaYEje(e, marcas)
      + tramos(validos, op.corteMs)
        .map((tr) => tramoSvg(e, tr, op.campo)).join('')
      + cursorYZona(e);
    cont.appendChild(svg);
    this.#seguirMouse(svg, e, validos, op);
  }

  #seguirMouse(svg, e, validos, op) {
    const cursor = svg.querySelector('.cursor');
    const linea = cursor.querySelector('line');
    const circulo = cursor.querySelector('circle');
    const zona = svg.querySelector('rect');
    zona.addEventListener('mousemove', (ev) => {
      const caja = svg.getBoundingClientRect();
      const px = ((ev.clientX - caja.left) / caja.width) * e.W;
      const cerca = (p) => Math.abs(e.x(p.t) - px);
      const p = validos.reduce((a, b) => (cerca(b) < cerca(a) ? b : a));
      cursor.style.display = '';
      linea.setAttribute('x1', e.x(p.t));
      linea.setAttribute('x2', e.x(p.t));
      circulo.setAttribute('cx', e.x(p.t));
      circulo.setAttribute('cy', e.y(p[op.campo]));
      this.#tooltip.mostrar(ev, `<b>${fechaHora(p.t)}</b>`
        + `${op.nombre}: ${op.fmtTipY(p[op.campo])}`);
    });
    zona.addEventListener('mouseleave', () => {
      cursor.style.display = 'none';
      this.#tooltip.ocultar();
    });
  }
}
