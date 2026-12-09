// La página no consulta las APIs: pide los resultados al monitor
// justo después de cada revisión (cada 15 min, o cada 1 min
// mientras hay caídas en seguimiento).
import { Config } from '../comun/config.js';

export function esperaHastaProxima(datos, config = Config.obtener()) {
  const t = config.tiempos;
  const seguimiento = datos?.seguimiento;
  const proximas = [
    datos?.proximaRevision,
    seguimiento?.activo && seguimiento.proxima,
  ].filter(Boolean);
  const espera = proximas.length && !datos.revisando
    ? Math.min(...proximas) - Date.now() + t.margenTrasRevisionMs
    : t.esperaPorDefectoMs;
  return Math.max(t.esperaMinimaMs, espera);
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
