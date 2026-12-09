// Revisión de todas las APIs: cada intervalo (15 min por defecto) se
// revisan todas, se guarda el ciclo en MongoDB y se actualizan el SLO y
// los incidentes.

const { Config } = require('../config/config');
const { CODIGO } = require('../historial/acumulador');
const { enParalelo, esperar } = require('../comun/utiles');
const {
  enMantencion, servidoresActivos,
} = require('../servidores/dominio');
const { mongoDe } = require('./revisor-mongo');

const config = Config.obtener();

// Nivel que se guarda en MongoDB: durante una mantención no cuenta para
// la disponibilidad.
const codigoHistorial = (srv, r) =>
  (enMantencion(srv) && r.nivel !== 'ok' ? 'm' : CODIGO[r.nivel]);

// Confirmar antes de alarmar: si falla, se reintenta (por defecto a los
// 3 s y a los 8 s). Solo es caída si falla todas las veces; si se
// recupera, queda como "falla momentánea".
async function conConfirmacion(revisar) {
  const primera = await revisar();
  if (primera.nivel !== 'error') return primera;
  const esperas = config.opcion('confirmacionEsperasMs');
  let ultima = primera;
  for (const espera of esperas) {
    await esperar(espera);
    ultima = await revisar();
    if (ultima.nivel !== 'error') {
      const fallaMomentanea = primera.error?.titulo || primera.detalle;
      return { ...ultima, fallaMomentanea };
    }
  }
  return { ...ultima, intentos: esperas.length + 1 };
}

class CicloRevision {
  // estado: EstadoApis. items: Items. sesiones: SesionesGateway.
  // alTerminar(): lo que se hace después de guardar el ciclo (SLO,
  // cachés). evaluarIncidentes(): recalcula los incidentes.
  constructor({
    estado, items, sesiones, almacen, alTerminar, evaluarIncidentes,
  }) {
    Object.assign(this, {
      estado, items, sesiones, almacen, alTerminar, evaluarIncidentes,
    });
    this.ultimaRevision = null;
    this.proximaRevision = null;
    this.revisando = false;
    this.enCurso = null;
  }

  // Una tarea por API. filtro: para revisar solo algunas (el seguimiento
  // de las caídas). anotar(srv, id, r): para el ciclo de MongoDB.
  tareasDe(srv, anotar = () => {}, opciones = {}) {
    const { confirmar = true, filtro = () => true } = opciones;
    return this.items.de(srv).filter(filtro).map((item) => async () => {
      const r = confirmar && !srv.demo
        ? await conConfirmacion(item.revisar)
        : await item.revisar();
      this.estado.guardar(item.clave, item.etiqueta, r, srv);
      // El servidor de demostración nunca llega a MongoDB.
      if (!srv.demo) anotar(srv, item.id, r);
    });
  }

  // Revisa un solo servidor (recién agregado o re-detectado) para que se
  // vea de inmediato. No se guarda en MongoDB: el historial sigue el
  // ritmo normal de cada 15 minutos.
  async revisarServidor(srv) {
    await enParalelo(this.tareasDe(srv), 30);
    await this.evaluarIncidentes();
  }

  // Si ya hay una revisión en curso, se espera esa en vez de lanzar otra.
  revisarTodo() {
    if (!this.enCurso) {
      this.enCurso = this.#ejecutar().finally(() => {
        this.enCurso = null;
      });
    }
    return this.enCurso;
  }

  programarProxima() {
    const cada = config.valores.intervaloSegundos * 1000;
    this.proximaRevision = Date.now() + cada;
  }

  // Al apagar el monitoreo de MongoDB, el resultado anterior no debe
  // seguir viéndose en rojo.
  #olvidarMongoApagado() {
    for (const srv of config.valores.servidores) {
      if (!mongoDe(srv)) this.estado.borrar(`${srv.host}:mongo`);
    }
  }

  async #ejecutar() {
    this.revisando = true;
    try {
      // Así los cambios a servidores.json se toman sin reiniciar.
      const credencialesNuevas = config.recargar();
      this.#olvidarMongoApagado();
      if (credencialesNuevas) this.sesiones.olvidarTodas();

      // Para el historial: [nivel, ms] o, si hubo falla,
      // [nivel, ms, "tipo de error"] para los incidentes del dashboard.
      const registro = {};
      const anotar = (srv, id, r) => {
        const codigo = codigoHistorial(srv, r);
        const ms = r.ms ?? null;
        registro[`${srv.nombre}|${id}`] =
          r.error ? [codigo, ms, r.error.titulo] : [codigo, ms];
      };
      const tareas =
        servidoresActivos().flatMap((srv) => this.tareasDe(srv, anotar));
      await enParalelo(tareas, 60);
      this.ultimaRevision = Date.now();
      await this.almacen.guardarCiclo(this.ultimaRevision, registro);
      await this.alTerminar();
      await this.evaluarIncidentes();
    } catch (e) {
      console.error('Error en revisión:', e);
    } finally {
      this.revisando = false;
    }
  }
}

module.exports = { CicloRevision };
