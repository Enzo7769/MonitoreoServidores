// Modo "pantalla llena": con todos los servidores contraídos,
// elige el número de columnas que mejor llena la ventana.
// Si no caben, vuelve al modo con scroll.
import { Config } from '../comun/config.js';

// Busca tarjetas apaisadas (ancho = proporción × alto) lo más
// grandes posible. Función pura: fácil de probar.
export function mejorDistribucion(n, ancho, alto, gap, reglas) {
  let mejor = null;
  for (let cols = 1; cols <= n; cols++) {
    const filas = Math.ceil(n / cols);
    const anchoCol = (ancho - gap * (cols - 1)) / cols;
    const altoFila = (alto - gap * (filas - 1)) / filas;
    if (cols > 1 && anchoCol < reglas.anchoMinimo) break;
    const tamano = Math.min(anchoCol / reglas.proporcion, altoFila);
    if (!mejor || tamano > mejor.tamano) {
      mejor = { cols, alto: altoFila, tamano };
    }
  }
  return mejor;
}

export class AjustadorGrilla {
  #grilla;
  #cuerpo;
  #botonContraer;
  #reglas;

  constructor(grilla, cuerpo, botonContraer, config = Config.obtener()) {
    this.#grilla = grilla;
    this.#cuerpo = cuerpo;
    this.#botonContraer = botonContraer;
    this.#reglas = config.grilla;
  }

  get pantallaLlena() {
    return this.#cuerpo.classList.contains('lleno');
  }

  ajustar() {
    const tarjetas = this.#grilla.querySelectorAll('.srv');
    const hayAbiertos = !!this.#grilla.querySelector('.srv.abierto');
    this.#botonContraer.hidden = !hayAbiertos;
    const llena = !hayAbiertos && tarjetas.length > 0;
    this.#cuerpo.classList.toggle('lleno', llena);
    this.#grilla.style.gridTemplateColumns = '';
    if (llena) this.#repartir(tarjetas.length);
  }

  #repartir(n) {
    const { ancho, alto, gap } = this.#medidas();
    const mejor = mejorDistribucion(n, ancho, alto, gap, this.#reglas);
    if (mejor.alto < this.#reglas.altoMinimo) {
      this.#cuerpo.classList.remove('lleno');
      return;
    }
    this.#grilla.style.gridTemplateColumns =
      `repeat(${mejor.cols}, minmax(0, 1fr))`;
  }

  #medidas() {
    const g = this.#grilla;
    const e = getComputedStyle(g);
    const px = (v) => parseFloat(v) || 0;
    return {
      gap: px(e.rowGap) || this.#reglas.gapPorDefecto,
      ancho: g.clientWidth - px(e.paddingLeft) - px(e.paddingRight),
      alto: g.clientHeight - px(e.paddingTop) - px(e.paddingBottom),
    };
  }
}
