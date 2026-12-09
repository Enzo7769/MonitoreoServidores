// Cuadro flotante que sigue al mouse sin salirse de la ventana.
const SEPARACION = 14;
const BORDE = 8;

export class Tooltip {
  #el;

  constructor(elemento) {
    this.#el = elemento;
  }

  mostrar(evento, html) {
    const el = this.#el;
    el.innerHTML = html;
    el.style.display = 'block';
    const r = el.getBoundingClientRect();
    let x = evento.clientX + SEPARACION;
    let y = evento.clientY + SEPARACION;
    if (x + r.width > innerWidth - BORDE) {
      x = evento.clientX - r.width - SEPARACION;
    }
    if (y + r.height > innerHeight - BORDE) {
      y = evento.clientY - r.height - SEPARACION;
    }
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }

  ocultar() {
    this.#el.style.display = 'none';
  }
}
