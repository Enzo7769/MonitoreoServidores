// Única puerta de la página hacia el backend del monitor.
import { Config } from './config.js';

export class ClienteMonitor {
  #api;

  constructor(config = Config.obtener()) {
    this.#api = config.api;
  }

  async estado() {
    return (await fetch(this.#api.estado)).json();
  }

  async revisar() {
    const opciones = { method: 'POST' };
    return (await fetch(this.#api.revisar, opciones)).json();
  }
}
