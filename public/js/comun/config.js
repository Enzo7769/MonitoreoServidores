// Configuración del panel en el navegador.
// Singleton: todos los módulos comparten la misma instancia,
// que se obtiene con Config.obtener() y no se puede modificar.
export class Config {
  static #instancia = null;
  static #creando = false;

  constructor() {
    if (!Config.#creando) {
      throw new Error('Config es singleton: usa Config.obtener()');
    }
    this.api = Object.freeze({
      estado: '/api/estado',
      revisar: '/api/revisar',
    });
    this.claves = Object.freeze({
      abiertos: 'abiertos',
      soloProblemas: 'solo',
    });
    this.tiempos = Object.freeze({
      margenTrasRevisionMs: 8000,
      esperaPorDefectoMs: 15000,
      esperaMinimaMs: 8000,
      refrescoMetaMs: 1000,
      redimensionMs: 100,
    });
    this.grilla = Object.freeze({
      anchoMinimo: 170,
      proporcion: 3.2,
      altoMinimo: 44,
      gapPorDefecto: 16,
    });
    this.ordenNiveles = Object.freeze({
      error: 0,
      aviso: 1,
      mantencion: 2,
      ok: 3,
    });
    this.largoHistorial = 30;
    this.locale = 'es-CL';
    Object.freeze(this);
  }

  static obtener() {
    if (!Config.#instancia) {
      Config.#creando = true;
      try {
        Config.#instancia = new Config();
      } finally {
        Config.#creando = false;
      }
    }
    return Config.#instancia;
  }
}
