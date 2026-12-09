// Decide qué servidores y APIs se ven según la búsqueda
// y la casilla "Solo problemas".
import { compararApis, esProblema } from './dominio.js';

export class FiltroServidores {
  #texto;
  #soloProblemas;

  constructor(texto, soloProblemas) {
    this.#texto = String(texto ?? '').trim().toLowerCase();
    this.#soloProblemas = soloProblemas;
  }

  // APIs a mostrar ya ordenadas, o null si el servidor se oculta.
  aplicar(srv) {
    const coincide = this.#coincideServidor(srv);
    let apis = srv.apis.filter((a) => coincide || this.#coincideApi(a));
    if (this.#soloProblemas) apis = apis.filter(esProblema);
    const visible = srv.apis.length ? apis.length > 0 : coincide;
    return visible ? apis.sort(compararApis) : null;
  }

  #contiene(valor) {
    return String(valor ?? '').toLowerCase().includes(this.#texto);
  }

  #coincideServidor(srv) {
    return !this.#texto
      || this.#contiene(srv.nombre)
      || this.#contiene(srv.host);
  }

  #coincideApi(api) {
    return [api.nombre, api.servicio, api.puerto]
      .some((v) => this.#contiene(v));
  }
}
