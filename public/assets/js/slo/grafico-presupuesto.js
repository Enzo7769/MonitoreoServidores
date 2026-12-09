// Gráfico "burn-down": presupuesto restante día a día
// comparado con un gasto parejo durante el mes.
import { dur } from './formato-slo.js';

const W = 760;
const H = 280;
const M = Object.freeze({ l: 64, r: 14, t: 12, b: 28 });

export function puntosRestantes(api) {
  let restante = api.permitidoMs;
  const puntos = [{ dia: 0, ms: restante }];
  for (const d of api.diario) {
    restante -= d.maloMs;
    puntos.push({ dia: d.dia + 1, ms: restante });
  }
  return puntos;
}

function escala(dias, max, minY) {
  return {
    x: (dia) => M.l + (dia / dias) * (W - M.l - M.r),
    y: (ms) => M.t
      + (1 - (ms - minY) / (max - minY || 1)) * (H - M.t - M.b),
  };
}

function ejes(e, marcas, dias) {
  const lineas = marcas.map((t) =>
    `<line x1="${M.l}" x2="${W - M.r}" y1="${e.y(t)}" y2="${e.y(t)}"/>`);
  const textosY = marcas.map((t) =>
    `<text x="${M.l - 8}" y="${e.y(t) + 4}" text-anchor="end">`
    + `${t < 0 ? '−' : ''}${dur(t)}</text>`);
  const textosX = [0, Math.round(dias / 2), dias].map((d) => {
    const ancla = d === 0 ? 'start' : d === dias ? 'end' : 'middle';
    const n = d + (d === dias ? 0 : 1);
    return `<text x="${e.x(d)}" y="${H - 8}" text-anchor="${ancla}">`
      + `día ${n}</text>`;
  });
  return `<g class="grilla">${lineas.join('')}</g>`
    + `<g class="eje">${textosY.join('')}${textosX.join('')}</g>`;
}

export function graficoPresupuestoSvg(api, ventana) {
  const dias = Math.round((ventana.hasta - ventana.desde) / 86400e3);
  const max = api.permitidoMs;
  const puntos = puntosRestantes(api);
  const minY = Math.min(0, ...puntos.map((p) => p.ms));
  const e = escala(dias, max, minY);
  const marcas = [max, max / 2, 0, ...(minY < 0 ? [minY] : [])];
  const ideal = `<line x1="${e.x(0)}" y1="${e.y(max)}" x2="${e.x(dias)}"`
    + ` y2="${e.y(0)}" stroke="var(--ideal)" stroke-width="2"`
    + ' stroke-dasharray="5 4"/>';
  const d = puntos.map((p, i) => `${i ? 'L' : 'M'}${e.x(p.dia).toFixed(1)},`
    + `${e.y(p.ms).toFixed(1)}`).join('');
  const linea = `<path d="${d}" fill="none" stroke="var(--serie)"`
    + ' stroke-width="2"/>';
  const circulos = puntos.map((p) => `<circle cx="${e.x(p.dia)}"`
    + ` cy="${e.y(p.ms)}" r="3" fill="var(--serie)"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img"`
    + ' aria-label="Presupuesto de error restante por día">'
    + ejes(e, marcas, dias) + ideal + linea + circulos + '</svg>';
}
