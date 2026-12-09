// Punto de entrada del "Dashboard": arma las piezas y conecta eventos.
import { AlmacenLocal } from '../comun/almacen-local.js';
import { ClienteMonitor } from '../comun/cliente-monitor.js';
import { Config } from '../comun/config.js';
import { porId } from '../comun/dom.js';
import { cap, esc, fechaIso, fmtMs, fmtPct } from '../comun/formato.js';
import {
  alRedimensionar,
  CicloDeCarga,
  esperaHastaProxima,
} from '../comun/planificador.js';
import { Tooltip } from '../comun/tooltip.js';
import { Barras } from './barras.js';
import { FiltrosDashboard } from './filtros.js';
import { GraficoLinea } from './grafico-linea.js';
import { MapaCalor } from './mapa-calor.js';
import {
  actualizadoTxt,
  avisoDatosHtml,
  chipFiltroHtml,
  incidentesHtml,
  kpisHtml,
  opcionesServidorHtml,
  titulos,
  topApisHtml,
} from './vistas.js';

const tasa = (g) => (g.checks ? (g.fallas / g.checks) * 100 : 0);
const porNombre = (x, y) => x.etiqueta.localeCompare(y.etiqueta);

class PanelDashboard {
  #ui;
  #cliente;
  #filtros;
  #linea;
  #barras;
  #calor;
  #config = Config.obtener();
  #ciclo;
  #datos = null;

  constructor({ ui, cliente, filtros, linea, barras, calor }) {
    this.#ui = ui;
    this.#cliente = cliente;
    this.#filtros = filtros;
    this.#linea = linea;
    this.#barras = barras;
    this.#calor = calor;
    const tiempos = this.#config.tiempos.recargaDashboard;
    this.#ciclo = new CicloDeCarga(
      () => this.#cargar(),
      (d) => esperaHastaProxima(d, tiempos),
    );
  }

  iniciar() {
    const t = this.#config.tiempos;
    this.#prepararCsv();
    this.#conectarEventos();
    this.#pintarFiltros();
    this.#ciclo.iniciar();
    setInterval(() => this.#pintarActualizado(), t.refrescoMetaMs);
    alRedimensionar(() => this.#repintar(), t.redibujoGraficosMs);
    matchMedia('(prefers-color-scheme: dark)')
      .addEventListener('change', () => this.#repintar());
  }

  async #cargar() {
    const { horas, servidor } = this.#filtros;
    try {
      const datos = await this.#cliente.analitica({ horas, servidor });
      if (datos.error) throw new Error(datos.error);
      this.#datos = datos;
      this.#pintarFiltros();
      this.#pintar();
    } catch {
      this.#ui.actualizado.textContent =
        '⚠ No se pudo obtener los datos del monitor';
    }
    return this.#datos;
  }

  #repintar() {
    if (this.#datos) this.#pintar();
  }

  #pintar() {
    const d = this.#datos;
    const ui = this.#ui;
    const horas = this.#filtros.horas;
    // Sin filtro, cada grupo es un servidor: va con mayúscula inicial.
    if (!d.servidor) d.grupos.forEach((g) => { g.etiqueta = cap(g.clave); });
    ui.kpis.innerHTML = kpisHtml(d, horas);
    this.#pintarSeries(d, horas);
    for (const [id, txt] of Object.entries(titulos(d))) {
      ui[id].textContent = txt;
    }
    this.#pintarBarras(d);
    this.#calor.dibujar(ui.calor, [...d.grupos].sort(porNombre), d, horas);
    ui.tablaTop.innerHTML = topApisHtml(d.topApis);
    ui.tablaIncidentes.innerHTML = incidentesHtml(d.incidentes);
    ui.avisoDatos.innerHTML = avisoDatosHtml(d);
    this.#pintarActualizado();
  }

  #pintarSeries(d, horas) {
    const hasta = Date.now();
    const desde = hasta - horas * 3600e3;
    const corteMs = (d.intervaloSegundos || 900) * 1000 * 2.5;
    const comun = { desde, hasta, horas, corteMs };
    const minDisp = Math.min(...d.serie.map((p) => p.disponibilidad), 100);
    this.#linea.dibujar(this.#ui.gDisponibilidad, d.serie, {
      ...comun,
      campo: 'disponibilidad',
      yMin: Math.min(95, Math.floor(minDisp)),
      yMax: 100,
      fmtY: (v) => `${v} %`,
      fmtTipY: (v) => fmtPct(v),
      nombre: 'Disponibilidad',
    });
    this.#linea.dibujar(this.#ui.gLatencia, d.serie, {
      ...comun,
      campo: 'ms',
      yMin: 0,
      yMax: Math.max(...d.serie.map((p) => p.ms ?? 0), 50),
      fmtY: (v) => `${v} ms`,
      fmtTipY: fmtMs,
      nombre: 'Tiempo de respuesta',
    });
  }

  #pintarBarras(d) {
    const filtrar = d.servidor
      ? null
      : (g) => this.#cambiarServidor(g.clave);
    const porFallas = [...d.grupos]
      .sort((x, y) => tasa(y) - tasa(x) || porNombre(x, y));
    this.#barras.dibujar(this.#ui.bFallas, porFallas, {
      valor: tasa,
      max: Math.max(...d.grupos.map(tasa), 5),
      texto: (g) => `${fmtPct(tasa(g), 1)} · ${g.fallas}`,
      tooltip: (g) => `<b>${esc(g.etiqueta)}</b>${g.fallas} fallas de`
        + ` ${g.checks} revisiones<br>Disponibilidad`
        + ` ${fmtPct(g.disponibilidad)}`,
      clic: filtrar,
    });
    const ms = (g) => g.msPromedio ?? 0;
    const porLatencia = [...d.grupos].sort((x, y) => ms(y) - ms(x));
    this.#barras.dibujar(this.#ui.bLatencia, porLatencia, {
      valor: ms,
      texto: (g) => fmtMs(g.msPromedio),
      tooltip: (g) => `<b>${esc(g.etiqueta)}</b>Promedio`
        + ` ${fmtMs(g.msPromedio)} en ${g.checks} revisiones`,
      clic: filtrar,
    });
  }

  #pintarActualizado() {
    if (this.#datos) {
      this.#ui.actualizado.textContent = actualizadoTxt(this.#datos);
    }
  }

  #pintarFiltros() {
    const ui = this.#ui;
    const { horas, servidor } = this.#filtros;
    ui.periodo.querySelectorAll('button').forEach((b) =>
      b.classList.toggle('activo', Number(b.dataset.horas) === horas));
    if (this.#datos) {
      ui.servidor.innerHTML =
        opcionesServidorHtml(this.#datos.servidores, servidor);
    }
    ui.chipFiltro.innerHTML = chipFiltroHtml(servidor);
    const quitar = document.getElementById('quitar');
    if (quitar) quitar.onclick = () => this.#cambiarServidor('');
  }

  #cambiarServidor(servidor) {
    this.#filtros.cambiarServidor(servidor);
    this.#ciclo.ejecutar();
  }

  #cambiarPeriodo(evento) {
    const boton = evento.target.closest('button');
    if (!boton) return;
    this.#filtros.cambiarHoras(Number(boton.dataset.horas));
    this.#ciclo.ejecutar();
  }

  // Resumen diario en CSV: por defecto, el día de hoy.
  #prepararCsv() {
    const { fechaCsv, descargarCsv } = this.#ui;
    const actualizar = () => {
      const fecha = fechaCsv.value;
      descargarCsv.href = `${this.#config.api.resumenCsv}?fecha=${fecha}`;
      descargarCsv.setAttribute('download', `resumen-${fecha}.csv`);
    };
    fechaCsv.value = fechaIso();
    fechaCsv.addEventListener('change', actualizar);
    actualizar();
  }

  #conectarEventos() {
    this.#ui.servidor.addEventListener('change',
      (e) => this.#cambiarServidor(e.target.value));
    this.#ui.periodo.addEventListener('click',
      (e) => this.#cambiarPeriodo(e));
  }
}

function crearPanel() {
  const ui = porId([
    'actualizado', 'periodo', 'servidor', 'chipFiltro', 'fechaCsv',
    'descargarCsv', 'avisoDatos', 'kpis', 'gDisponibilidad', 'gLatencia',
    'tFallas', 'sFallas', 'bFallas', 'tLatencia', 'bLatencia',
    'tCalor', 'sCalor', 'calor', 'rampa', 'tablaTop', 'tablaIncidentes',
    'tooltip',
  ]);
  const tooltip = new Tooltip(ui.tooltip);
  return new PanelDashboard({
    ui,
    cliente: new ClienteMonitor(),
    filtros: new FiltrosDashboard(new AlmacenLocal(), location.search),
    linea: new GraficoLinea(tooltip),
    barras: new Barras(tooltip),
    calor: new MapaCalor(tooltip, ui.rampa),
  });
}

crearPanel().iniciar();
