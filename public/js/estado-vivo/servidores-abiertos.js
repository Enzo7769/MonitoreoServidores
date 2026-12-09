// Recuerda qué tarjetas están abiertas (por defecto todas
// contraídas) y lo guarda entre visitas.
import { Config } from '../comun/config.js';

export class ServidoresAbiertos {
  #nombres;
  #almacen;
  #clave;

  constructor(almacen, config = Config.obtener()) {
    this.#almacen = almacen;
    this.#clave = config.claves.abiertos;
    this.#nombres = new Set(this.#leer());
  }

  // /?abrir=torax abre ese servidor (enlaces de la pestaña Resumen).
  abrirDesdeUrl(search) {
    new URLSearchParams(search).getAll('abrir')
      .forEach((n) => this.#nombres.add(n));
  }

  get hayAbiertos() {
    return this.#nombres.size > 0;
  }

  estaAbierto(nombre) {
    return this.#nombres.has(nombre);
  }

  alternar(nombre) {
    if (this.#nombres.has(nombre)) this.#nombres.delete(nombre);
    else this.#nombres.add(nombre);
    this.#guardar();
    return this.#nombres.has(nombre);
  }

  cerrarTodos() {
    this.#nombres.clear();
    this.#guardar();
  }

  #leer() {
    try {
      return JSON.parse(this.#almacen.leer(this.#clave) || '[]');
    } catch {
      return [];
    }
  }

  #guardar() {
    this.#almacen.guardar(this.#clave, JSON.stringify([...this.#nombres]));
  }
}
