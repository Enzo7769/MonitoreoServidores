// Configuración del monitor. Singleton: todos los módulos comparten la
// misma instancia, que se obtiene con Config.obtener().
//
// - rutas y constantes: fijas y congeladas.
// - servidores.json y credenciales.json: se releen en cada revisión
//   (recargar()), así los cambios se toman sin reiniciar el monitor.

const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..', '..');
const LOGS = path.join(RAIZ, 'logs');
const PUBLICA = path.join(RAIZ, 'public');

const RUTAS = Object.freeze({
  raiz: RAIZ,
  servidores: path.join(RAIZ, 'servidores.json'),
  credenciales: path.join(RAIZ, 'credenciales.json'),
  publica: PUBLICA,
  rum: path.join(PUBLICA, 'rum.js'),
  logs: LOGS,
  eventos: path.join(LOGS, 'eventos.log'),
  pendientes: path.join(LOGS, 'pendientes.jsonl'),
  historialViejo: path.join(LOGS, 'historial.jsonl'),
  historialMigrado: path.join(LOGS, 'historial.migrado.jsonl'),
  reportes: path.join(RAIZ, 'reportes'),
});

const CONSTANTES = Object.freeze({
  historialMax: 30, // últimos resultados que se guardan por API
  puertoMongo: 27017,
  sloPorDefecto: 99.5,
  zonaPorDefecto: 'America/Santiago',
  mongoDbPorDefecto: 'monitorAPIs',
});

// Opciones de servidores.json que tienen un valor por defecto.
const POR_DEFECTO = Object.freeze({
  confirmacionEsperasMs: Object.freeze([3000, 8000]),
  intervaloFallaSegundos: 60,
  sslAvisoDias: 30,
  sslRevisarHoras: 6,
});

function leerServidores() {
  return JSON.parse(fs.readFileSync(RUTAS.servidores, 'utf8'));
}

// credenciales.json es opcional:
// { "default": { "idEjecutivo": "...", "password": "..." }, ... }
function leerCredenciales() {
  try {
    return JSON.parse(fs.readFileSync(RUTAS.credenciales, 'utf8'));
  } catch {
    return {};
  }
}

// Listas en una sola línea para que el archivo sea fácil de editar a mano.
function aTexto(valores) {
  const json = JSON.stringify(valores, null, 2);
  return json.replace(/\[\s*([^[\]{}]*?)\s*\]/g, (_, items) => {
    const lista = items.split(/,\s*/).map((s) => s.trim()).filter(Boolean);
    return `[${lista.join(', ')}]`;
  });
}

class Config {
  static #instancia = null;
  static #creando = false;
  #valores;
  #credenciales;

  constructor() {
    if (!Config.#creando) {
      throw new Error('Config es singleton: usa Config.obtener()');
    }
    this.rutas = RUTAS;
    this.constantes = CONSTANTES;
    this.#valores = leerServidores();
    this.#credenciales = leerCredenciales();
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

  // Contenido actual de servidores.json.
  get valores() {
    return this.#valores;
  }

  get credenciales() {
    return this.#credenciales;
  }

  // Vuelve a leer los dos archivos. Devuelve true si cambiaron las
  // credenciales (hay que renovar los tokens del gateway).
  recargar() {
    this.#valores = leerServidores();
    const nuevas = leerCredenciales();
    const cambiaron =
      JSON.stringify(nuevas) !== JSON.stringify(this.#credenciales);
    this.#credenciales = nuevas;
    return cambiaron;
  }

  // Copia nueva de servidores.json, para modificarla y luego guardar().
  leerArchivo() {
    return leerServidores();
  }

  // Escribe servidores.json y lo deja como configuración actual.
  guardar(valores) {
    fs.writeFileSync(RUTAS.servidores, `${aTexto(valores)}\n`);
    this.#valores = valores;
  }

  // Opción de servidores.json o su valor por defecto.
  opcion(clave) {
    return this.#valores[clave] ?? POR_DEFECTO[clave];
  }

  zona() {
    return this.#valores.zonaHoraria || CONSTANTES.zonaPorDefecto;
  }
}

module.exports = { Config };
