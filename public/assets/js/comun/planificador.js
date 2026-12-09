// Las páginas no consultan las APIs: piden los resultados al
// monitor justo después de cada revisión (cada 15 min, o cada
// 1 min mientras hay caídas en seguimiento).
import { Config } from './config.js';

// `tiempos` permite a cada página usar sus propios márgenes
// (por defecto, los de Config.tiempos.recarga).
export function esperaHastaProxima(datos, tiempos) {
  const t = tiempos || Config.obtener().tiempos.recarga;
  const seguimiento = t.conSeguimiento ? datos?.seguimiento : null;
  const proximas = [
    datos?.proximaRevision,
    seguimiento?.activo && seguimiento.proxima,
  ].filter(Boolean);
  const espera = proximas.length && !datos.revisando
    ? Math.min(...proximas) - Date.now() + t.margenMs
    : t.porDefectoMs;
  return Math.max(t.minimaMs, espera);
}

export class Planificador {
  #temporizador = null;

  programar(tarea, esperaMs) {
    this.cancelar();
    this.#temporizador = setTimeout(tarea, esperaMs);
  }

  cancelar() {
    clearTimeout(this.#temporizador);
  }
}

// Repite `cargar` tras cada revisión y al volver a la pestaña.
export class CicloDeCarga {
  #cargar;
  #calcularEspera;
  #planificador = new Planificador();

  constructor(cargar, calcularEspera = esperaHastaProxima) {
    this.#cargar = cargar;
    this.#calcularEspera = calcularEspera;
  }

  iniciar() {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.ejecutar();
    });
    return this.ejecutar();
  }

  async ejecutar() {
    this.#planificador.cancelar();
    const datos = await this.#cargar();
    const espera = this.#calcularEspera(datos);
    this.#planificador.programar(() => this.ejecutar(), espera);
  }
}

// Llama a `tarea` con un retraso tras el último cambio de tamaño.
export function alRedimensionar(tarea, esperaMs) {
  let pendiente;
  addEventListener('resize', () => {
    clearTimeout(pendiente);
    pendiente = setTimeout(tarea, esperaMs);
  });
}
