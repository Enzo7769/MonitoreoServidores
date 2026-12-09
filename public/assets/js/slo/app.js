// Punto de entrada de "SLO / SLA": carga el mes y pinta.
import { AlmacenLocal } from '../comun/almacen-local.js';
import { ClienteMonitor } from '../comun/cliente-monitor.js';
import { Config } from '../comun/config.js';
import { porId } from '../comun/dom.js';
import { cap, esc, hora } from '../comun/formato.js';
import { opcionesMes, dur, pct, pctObjetivo } from './formato-slo.js';
import { graficoPresupuestoSvg } from './grafico-presupuesto.js';
import {
  filaVacia,
  filasApisHtml,
  kpisHtml,
  opcionesServidorHtml,
  servidoresHtml,
  ventanaHtml,
} from './vistas.js';

class PanelSlo {
  #ui;
  #cliente;
  #almacen;
  #config = Config.obtener();
  #datos = null;

  constructor(ui, cliente, almacen) {
    this.#ui = ui;
    this.#cliente = cliente;
    this.#almacen = almacen;
  }

  iniciar() {
    this.#conectarEventos();
    this.#cargar();
    setInterval(() => this.#cargar(), this.#config.tiempos.recargaSloMs);
  }

  async #cargar() {
    const ui = this.#ui;
    try {
      const r = await this.#cliente.pedir(this.#rutaSlo());
      const datos = await r.json();
      if (!r.ok) throw new Error(datos.error || `Error ${r.status}`);
      this.#datos = datos;
      this.#pintarSelectores(datos);
      this.#pintar();
    } catch (e) {
      ui.meta.textContent = `⚠ ${e.message}`;
      ui.filas.innerHTML = filaVacia(esc(e.message));
    }
  }

  #rutaSlo() {
    const mes = this.#ui.mes.value;
    const ruta = this.#config.api.slo;
    return mes ? `${ruta}?mes=${mes}` : ruta;
  }

  #pintarSelectores(datos) {
    const { mes, servidor } = this.#ui;
    if (!mes.options.length) {
      mes.innerHTML = opcionesMes(datos.mesActual);
      mes.value = datos.ventana.mes;
    }
    const clave = this.#config.claves.sloServidor;
    const actual = servidor.value || this.#almacen.leer(clave) || '';
    servidor.innerHTML = opcionesServidorHtml(datos.apis, actual);
  }

  #pintar() {
    const ui = this.#ui;
    const datos = this.#datos;
    const filtroSrv = ui.servidor.value;
    const soloRiesgo = ui.soloRiesgo.checked;
    const apis = datos.apis.filter((f) =>
      (!filtroSrv || f.servidor === filtroSrv)
      && (!soloRiesgo || f.estado !== 'ok'));
    ui.ventana.innerHTML = ventanaHtml(datos);
    ui.kpis.innerHTML = kpisHtml(datos, filtroSrv);
    ui.filas.innerHTML = filasApisHtml(datos, apis, soloRiesgo);
    ui.servidores.innerHTML = servidoresHtml(datos.servidores, filtroSrv);
    this.#pintarDescarga(datos.ventana.mes);
    ui.meta.textContent = `Calculado ${hora(Date.now())}`;
  }

  #pintarDescarga(mes) {
    const enlace = this.#ui.descargar;
    const ruta = this.#config.api.sloCsv;
    enlace.href = `${ruta}?mes=${encodeURIComponent(mes)}`;
    enlace.setAttribute('download', `sla-${mes}.csv`);
  }

  #mostrarDetalle(api) {
    const ui = this.#ui;
    const restante = api.restanteMs >= 0
      ? `quedan ${dur(api.restanteMs)} de ${dur(api.permitidoMs)}`
      : `se pasó por ${dur(-api.restanteMs)}`;
    ui.detTitulo.textContent = `${api.nombre} · ${cap(api.servidor)}`;
    ui.detSub.textContent = `Objetivo ${pctObjetivo(api.objetivo)}`
      + ` · disponibilidad ${pct(api.disponibilidad, 3)} · ${restante}`;
    ui.detGrafico.innerHTML =
      graficoPresupuestoSvg(api, this.#datos.ventana);
    ui.dlgDetalle.showModal();
  }

  #conectarEventos() {
    const ui = this.#ui;
    const clave = this.#config.claves.sloServidor;
    ui.mes.addEventListener('change', () => this.#cargar());
    ui.servidor.addEventListener('change', () => {
      this.#almacen.guardar(clave, ui.servidor.value);
      this.#pintar();
    });
    ui.soloRiesgo.addEventListener('change', () => this.#pintar());
    ui.filas.addEventListener('click', (e) => {
      const tr = e.target.closest('tr.fila-api');
      if (tr) this.#mostrarDetalle(this.#datos.apis[Number(tr.dataset.i)]);
    });
    ui.detCerrar.addEventListener('click', () => ui.dlgDetalle.close());
  }
}

const ui = porId([
  'meta', 'mes', 'servidor', 'soloRiesgo', 'descargar', 'ventana',
  'kpis', 'filas', 'servidores', 'dlgDetalle', 'detTitulo', 'detSub',
  'detGrafico', 'detCerrar',
]);
new PanelSlo(ui, new ClienteMonitor(), new AlmacenLocal()).iniciar();
