// Configuración del panel en el navegador.
// Singleton: todos los módulos comparten la misma instancia,
// que se obtiene con Config.obtener() y no se puede modificar.

// Congela un objeto y todos los objetos que contiene.
function congelar(objeto) {
  for (const valor of Object.values(objeto)) {
    if (valor && typeof valor === 'object') congelar(valor);
  }
  return Object.freeze(objeto);
}

const VALORES = {
  // Rutas del backend (monitor.js).
  api: {
    estado: '/api/estado',
    revisar: '/api/revisar',
    analitica: '/api/analitica',
    resumenCsv: '/api/resumen.csv',
    slo: '/api/slo',
    sloCsv: '/api/slo.csv',
    pantallas: '/api/pantallas',
    pantallasAlias: '/api/pantallas/alias',
    pantallasOlvidar: '/api/pantallas/olvidar',
    testApisProbar: '/api/test-apis/probar',
    servidores: {
      base: '/api/servidores',
      demo: '/api/servidores/demo',
      mongo: '/api/servidores/mongo',
      vigilar: '/api/servidores/vigilar',
      mantencion: '/api/servidores/mantencion',
      redetectar: '/api/servidores/redetectar',
    },
  },

  // Claves de localStorage (preferencias de cada usuario).
  claves: {
    abiertos: 'abiertos',
    soloProblemas: 'solo',
    dashHoras: 'dash-horas',
    dashServidor: 'dash-servidor',
    sloServidor: 'slo-servidor',
    pantServidor: 'pant-servidor',
    pantTipo: 'pant-tipo',
    testServidor: 'test-servidor',
  },

  tiempos: {
    // Recarga tras cada revisión del monitor (Estado en vivo, Resumen).
    recarga: {
      margenMs: 8000,
      porDefectoMs: 15000,
      minimaMs: 8000,
      conSeguimiento: true,
    },
    recargaDashboard: {
      margenMs: 20000,
      porDefectoMs: 30000,
      minimaMs: 20000,
      conSeguimiento: false,
    },
    recargaSloMs: 5 * 60000,
    recargaPantallasMs: 15000,
    recargaTestApisMs: 60000,
    refrescoMetaMs: 1000,
    redimensionMs: 100,
    redibujoGraficosMs: 150,
  },

  // Modo "pantalla llena" de Estado en vivo.
  grilla: {
    anchoMinimo: 170,
    proporcion: 3.2,
    altoMinimo: 44,
    gapPorDefecto: 16,
  },

  ordenNiveles: { error: 0, aviso: 1, mantencion: 2, ok: 3 },
  largoHistorial: 30,
  locale: 'es-CL',
};

export class Config {
  static #instancia = null;
  static #creando = false;

  constructor() {
    if (!Config.#creando) {
      throw new Error('Config es singleton: usa Config.obtener()');
    }
    Object.assign(this, structuredClone(VALORES));
    congelar(this);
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
