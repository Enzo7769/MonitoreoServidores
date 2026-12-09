// SLO y presupuesto de error del mes, a partir del historial en MongoDB.
//
// servidores.json:
//   "slo": { "objetivo": 99.5, "porServicio": { "APITicket": 99.9 },
//            "porServidor": { "torax": 99.9 } }

const { Config } = require('../config/config');
const demo = require('../demo/servidor-demo');
const { nombreApi, servicioDe } = require('../servidores/dominio');
const { ventanaMes } = require('./ventana');
const { calcular } = require('./calculo');

const config = Config.obtener();
const CACHE_MESES_MS = 15 * 60e3;

// Objetivo de una API: por servicio > por servidor > por defecto.
function objetivoDe(nombreServidor, id) {
  const c = config.valores.slo || {};
  const porDefecto = config.constantes.sloPorDefecto;
  const v = c.porServicio?.[servicioDe(nombreServidor, id)]
    ?? c.porServidor?.[nombreServidor] ?? c.objetivo ?? porDefecto;
  return Math.min(Math.max(Number(v) || porDefecto, 50), 99.999);
}

const opcionesCalculo = (ventana) => ({
  ventana,
  intervaloMs: config.valores.intervaloSegundos * 1000,
  objetivoDe,
  nombreDe: nombreApi,
});

class ServicioSlo {
  constructor(almacen) {
    this.almacen = almacen;
    this.actual = null; // mes en curso, recalculado en cada revisión
    this.meses = new Map(); // "2026-10" -> { en, datos } (meses anteriores)
  }

  mesActual() {
    return ventanaMes(null, config.zona()).mes;
  }

  async calcularMes(mes) {
    const ventana = ventanaMes(mes, config.zona());
    const ciclos = await this.almacen.leerCiclos(ventana.desde, ventana.hasta);
    return calcular(ciclos, opcionesCalculo(ventana));
  }

  async actualizar() {
    if (!this.almacen.conectado()) return;
    try {
      this.actual = await this.calcularMes(null);
    } catch (e) {
      console.error('Error calculando el SLO:', e.message);
    }
  }

  // Mes pedido (o el actual). Los meses anteriores se cachean 15 min.
  async de(mes) {
    if (!mes || mes === this.mesActual()) {
      if (!this.actual) await this.actualizar();
      return this.actual;
    }
    const c = this.meses.get(mes);
    if (c && Date.now() - c.en < CACHE_MESES_MS) return c.datos;
    const datos = await this.calcularMes(mes);
    this.meses.set(mes, { en: Date.now(), datos });
    return datos;
  }

  // Lo que se muestra en la pestaña "SLO": lo de MongoDB más, si está
  // activo, el servidor de demostración. null si no hay de dónde sacar.
  async paraMostrar(mes) {
    const datos = this.almacen.conectado() ? await this.de(mes) : null;
    if (!config.valores.demo) return datos;
    const ventana = ventanaMes(mes, config.zona());
    const intervaloMs = config.valores.intervaloSegundos * 1000;
    const deDemo =
      calcular(demo.ciclosSlo(ventana, intervaloMs), opcionesCalculo(ventana));
    if (!datos) return deDemo;
    return {
      ...datos,
      apis: [...deDemo.apis, ...datos.apis],
      servidores: [...deDemo.servidores, ...datos.servidores],
    };
  }

  // Objetivos configurados, para mostrarlos junto al resultado.
  objetivos() {
    const c = config.valores.slo;
    return {
      objetivoPorDefecto: c?.objetivo ?? config.constantes.sloPorDefecto,
      objetivosConfigurados: {
        porServicio: c?.porServicio || {},
        porServidor: c?.porServidor || {},
      },
    };
  }
}

module.exports = { ServicioSlo, objetivoDe };
