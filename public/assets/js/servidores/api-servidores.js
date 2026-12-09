// Operaciones del backend sobre servidores. Lanza un Error con
// el mensaje del servidor si la respuesta no es 2xx.
import { ClienteMonitor } from '../comun/cliente-monitor.js';
import { Config } from '../comun/config.js';

export class ApiServidores {
  #cliente;
  #rutas;

  constructor(cliente = new ClienteMonitor(), config = Config.obtener()) {
    this.#cliente = cliente;
    this.#rutas = config.api.servidores;
  }

  listar() {
    return this.#pedir('GET', this.#rutas.base);
  }

  agregar(host, tipo) {
    return this.#pedir('POST', this.#rutas.base, { host, tipo });
  }

  eliminar(nombre) {
    const ruta = `${this.#rutas.base}?nombre=${encodeURIComponent(nombre)}`;
    return this.#pedir('DELETE', ruta);
  }

  cambiarDemo(activo) {
    return this.#pedir('POST', this.#rutas.demo, { activo });
  }

  cambiarMongo(nombre, activo) {
    return this.#pedir('POST', this.#rutas.mongo, { nombre, activo });
  }

  vigilar(nombre, faltantes) {
    return this.#pedir('POST', this.#rutas.vigilar,
      { nombre, ...faltantes });
  }

  mantencion(nombre, minutos, motivo) {
    return this.#pedir('POST', this.#rutas.mantencion,
      { nombre, minutos, motivo });
  }

  redetectar(nombre) {
    return this.#pedir('POST', this.#rutas.redetectar, { nombre });
  }

  async #pedir(metodo, ruta, cuerpo) {
    const r = await this.#cliente.pedir(ruta, metodo, cuerpo);
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(datos.error || `Error ${r.status}`);
    return datos;
  }
}
