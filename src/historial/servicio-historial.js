// Lecturas del historial en MongoDB (con caché hasta la siguiente
// revisión) y el resumen diario en CSV.

const fs = require('fs');
const path = require('path');
const { Config } = require('../config/config');
const { nombreApi } = require('../servidores/dominio');
const { fechaLocal, resumenDiario, aCsv } = require('./resumen-diario');

const config = Config.obtener();
const DIA = 86400e3;

class ServicioHistorial {
  constructor(almacen) {
    this.almacen = almacen;
    this.cache = new Map(); // horas -> Promise<ciclos>
  }

  // Se llama después de cada revisión: hay un ciclo nuevo.
  olvidarCache() {
    this.cache.clear();
  }

  ciclosDe(horas) {
    if (!this.cache.has(horas)) {
      const promesa = this.almacen.leerCiclos(Date.now() - horas * 3600e3);
      promesa.catch(() => this.cache.delete(horas));
      this.cache.set(horas, promesa);
    }
    return this.cache.get(horas);
  }

  hoy() {
    return fechaLocal(Date.now(), config.zona());
  }

  // Ciclos de un día local: se pide un margen de ±1 día y se filtra por
  // fecha local.
  async resumenDe(fecha) {
    const base = Date.parse(`${fecha}T00:00:00Z`);
    const ciclos = await this.almacen.leerCiclos(base - DIA, base + 2 * DIA);
    return resumenDiario(ciclos, fecha, config.zona(),
      config.valores.intervaloSegundos, nombreApi);
  }

  async csvDe(fecha) {
    return aCsv(await this.resumenDe(fecha));
  }

  // Guarda en reportes/ el CSV de ayer si todavía no existe (corre
  // después de cada revisión).
  async generarReporteDeAyer() {
    const carpeta = config.rutas.reportes;
    const ayer = fechaLocal(Date.now() - DIA, config.zona());
    const ruta = path.join(carpeta, `resumen-${ayer}.csv`);
    if (fs.existsSync(ruta) || !this.almacen.conectado()) return;
    const filas = await this.resumenDe(ayer);
    if (!filas.length) return;
    fs.mkdirSync(carpeta, { recursive: true });
    fs.writeFileSync(ruta, aCsv(filas));
    console.log(`Resumen diario guardado: ${ruta}`);
  }
}

module.exports = { ServicioHistorial };
