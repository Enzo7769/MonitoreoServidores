// Periodo y servidor elegidos. Los parámetros de la URL
// (?horas=168&servidor=torax) mandan sobre lo recordado.
import { Config } from '../comun/config.js';

export class FiltrosDashboard {
  #almacen;
  #claves;
  horas;
  servidor;

  constructor(almacen, search, config = Config.obtener()) {
    this.#almacen = almacen;
    this.#claves = config.claves;
    const params = new URLSearchParams(search);
    const horasGuardadas = Number(almacen.leer(this.#claves.dashHoras));
    this.horas = Number(params.get('horas')) || horasGuardadas || 24;
    this.servidor = params.has('servidor')
      ? params.get('servidor')
      : almacen.leer(this.#claves.dashServidor) || '';
  }

  cambiarHoras(horas) {
    this.horas = horas;
    this.#almacen.guardar(this.#claves.dashHoras, horas);
  }

  cambiarServidor(servidor) {
    this.servidor = servidor;
    this.#almacen.guardar(this.#claves.dashServidor, servidor);
  }
}
