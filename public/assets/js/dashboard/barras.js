// Barras horizontales con tooltip y clic opcional.
import { esc } from '../comun/formato.js';

const SIN_DATOS = '<p class="nada">Sin datos en el periodo</p>';

export class Barras {
  #tooltip;

  constructor(tooltip) {
    this.#tooltip = tooltip;
  }

  // op: { valor(f), max?, texto(f), tooltip(f), clic?(f) }
  dibujar(cont, filas, op) {
    if (!filas.length) {
      cont.innerHTML = SIN_DATOS;
      return;
    }
    const tope = op.max || Math.max(...filas.map(op.valor), 0) || 1;
    cont.innerHTML = filas
      .map((f, i) => this.#barraHtml(f, i, tope, op))
      .join('');
    cont.querySelectorAll('.barra')
      .forEach((el) => this.#conectar(el, filas[el.dataset.i], op));
  }

  #barraHtml(f, i, tope, op) {
    const ancho = Math.max(0, (op.valor(f) / tope) * 100);
    return `<div class="barra ${op.clic ? 'clicable' : ''}" data-i="${i}">
      <span class="nombre">${esc(f.etiqueta)}</span>
      <span class="pista">`
      + `<span class="relleno" style="width:${ancho}%"></span></span>
      <span class="valor">${op.texto(f)}</span>
    </div>`;
  }

  #conectar(el, fila, op) {
    const tip = this.#tooltip;
    el.addEventListener('mousemove', (e) => tip.mostrar(e, op.tooltip(fila)));
    el.addEventListener('mouseleave', () => tip.ocultar());
    if (!op.clic) return;
    el.addEventListener('click', () => {
      tip.ocultar();
      op.clic(fila);
    });
  }
}
