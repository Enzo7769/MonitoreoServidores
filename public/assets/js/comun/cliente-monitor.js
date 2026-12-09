// Única puerta de las páginas hacia el backend del monitor.
import { Config } from './config.js';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

export class ClienteMonitor {
  #api;

  constructor(config = Config.obtener()) {
    this.#api = config.api;
  }

  estado() {
    return this.obtener(this.#api.estado);
  }

  revisar() {
    return this.enviar(this.#api.revisar, 'POST');
  }

  analitica({ horas, servidor } = {}) {
    return this.obtener(this.#api.analitica, { horas, servidor });
  }

  // GET con parámetros opcionales (los vacíos no se envían).
  async obtener(ruta, params = {}) {
    return (await fetch(this.#url(ruta, params))).json();
  }

  // Devuelve la respuesta cruda para que quien llama
  // decida qué hacer con el código HTTP.
  pedir(ruta, metodo = 'GET', cuerpo) {
    const opciones = { method: metodo };
    if (cuerpo !== undefined) {
      opciones.headers = JSON_HEADERS;
      opciones.body = JSON.stringify(cuerpo);
    }
    return fetch(ruta, opciones);
  }

  async enviar(ruta, metodo = 'POST', cuerpo) {
    return (await this.pedir(ruta, metodo, cuerpo)).json();
  }

  #url(ruta, params) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v != null && v !== '') q.set(k, v);
    }
    const txt = q.toString();
    return txt ? `${ruta}?${txt}` : ruta;
  }
}
