// Seguimiento rápido: mientras algo esté caído, se revisa solo eso cada
// 1 minuto. Así se sabe con precisión cuándo volvió. No se guarda en
// "revisiones" (que sigue cada 15 min para no distorsionar la
// disponibilidad); la hora exacta queda en el incidente.

const { Config } = require('../config/config');
const { enParalelo } = require('../comun/utiles');
const { enMantencion } = require('../servidores/dominio');

const config = Config.obtener();

// Si la revisión completa empieza en menos de esto, ella se encarga.
const MARGEN_REVISION_MS = 20000;

const cadaMs = () => config.opcion('intervaloFallaSegundos') * 1000;

class Seguimiento {
  constructor({ estado, items, ciclo, evaluarIncidentes }) {
    Object.assign(this, { estado, items, ciclo, evaluarIncidentes });
    this.activo = false;
    this.proxima = null;
    this.ultima = null;
    this.timer = null;
  }

  resumen() {
    return {
      activo: this.activo,
      proxima: this.proxima,
      ultima: this.ultima,
      cadaSegundos: cadaMs() / 1000,
    };
  }

  enFalla() {
    return (item) => this.estado.get(item.clave)?.nivel === 'error';
  }

  #hayFallasReales() {
    return config.valores.servidores.some((srv) => !enMantencion(srv)
      && this.items.de(srv).some(this.enFalla()));
  }

  programar() {
    clearTimeout(this.timer);
    if (!this.#hayFallasReales()) {
      this.activo = false;
      this.proxima = null;
      return;
    }
    this.activo = true;
    this.proxima = Date.now() + cadaMs();
    this.timer = setTimeout(() => this.#revisar(), cadaMs());
  }

  async #revisar() {
    const { enCurso, proximaRevision } = this.ciclo;
    const porEmpezar = proximaRevision
      && proximaRevision - Date.now() < MARGEN_REVISION_MS;
    if (enCurso || porEmpezar) {
      this.programar();
      return;
    }
    try {
      const tareas = config.valores.servidores.flatMap((srv) =>
        this.ciclo.tareasDe(srv, undefined, {
          confirmar: false, filtro: this.enFalla(),
        }));
      await enParalelo(tareas, 30);
      this.ultima = Date.now();
      await this.evaluarIncidentes();
    } catch (e) {
      console.error('Error en el seguimiento rápido:', e);
    }
    this.programar();
  }
}

module.exports = { Seguimiento };
