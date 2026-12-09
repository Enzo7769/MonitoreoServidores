// Punto de entrada de "Resumen": arma las piezas y pinta.
import { ClienteMonitor } from '../comun/cliente-monitor.js';
import { Config } from '../comun/config.js';
import { porId } from '../comun/dom.js';
import { cuentaRegresiva } from '../comun/formato.js';
import { CicloDeCarga } from '../comun/planificador.js';
import { clasificar, estadoGeneral, totales } from './clasificacion.js';
import {
  estadoGeneralHtml,
  fechaTxt,
  tilesHtml,
} from './vistas-cabecera.js';
import { infoMonitoreoHtml, infoTiemposHtml } from './vistas-info.js';
import {
  conDeriva,
  derivaHtml,
  incidentesHtml,
  problemasHtml,
  servidoresHtml,
} from './vistas-tablas.js';

function textoMeta(estado) {
  if (estado.revisando) return 'Revisión en curso…';
  if (!estado.proximaRevision) return '';
  const seg = estado.seguimiento;
  const caidas = seg?.activo && seg.proxima
    ? ` · ⟳ caídas en ${cuentaRegresiva(seg.proxima)}`
    : '';
  return `Próxima revisión en ${cuentaRegresiva(estado.proximaRevision)}`
    + caidas;
}

class PanelResumen {
  #ui;
  #cliente;
  #estado = null;
  #analitica = null;

  constructor(ui, cliente) {
    this.#ui = ui;
    this.#cliente = cliente;
  }

  iniciar() {
    new CicloDeCarga(() => this.#cargar()).iniciar();
    const cada = Config.obtener().tiempos.refrescoMetaMs;
    setInterval(() => this.#pintarMeta(), cada);
  }

  async #cargar() {
    try {
      const [estado, analitica] = await Promise.all([
        this.#cliente.estado(),
        this.#cliente.analitica({ horas: 24 }).catch(() => null),
      ]);
      this.#estado = estado;
      this.#analitica = analitica && !analitica.error ? analitica : null;
      this.#pintar();
    } catch {
      this.#ui.meta.textContent = '⚠ No se pudo conectar con el monitor';
    }
    return this.#estado;
  }

  #pintar() {
    const ui = this.#ui;
    const estado = this.#estado;
    const t = totales(estado.servidores.map(clasificar));
    ui.fecha.textContent = fechaTxt(estado);
    ui.estadoGeneral.innerHTML = estadoGeneralHtml(estadoGeneral(t));
    ui.tiles.innerHTML = tilesHtml(t);
    ui.infoMonitoreo.innerHTML = infoMonitoreoHtml(estado, t);
    ui.infoTiempos.innerHTML = infoTiemposHtml(t, this.#analitica);
    ui.tablaIncidentes.innerHTML = incidentesHtml(estado.incidentes);
    ui.tablaServidores.innerHTML = servidoresHtml(t);
    const deriva = conDeriva(t.todos);
    ui.panelDeriva.hidden = !deriva.length;
    ui.tablaDeriva.innerHTML = derivaHtml(deriva);
    ui.tablaProblemas.innerHTML = problemasHtml(t.servidores);
    this.#pintarMeta();
  }

  #pintarMeta() {
    const estado = this.#estado;
    if (!estado) return;
    this.#ui.meta.textContent = textoMeta(estado);
    const cuenta = document.getElementById('cuenta');
    if (cuenta) cuenta.textContent = cuentaRegresiva(estado.proximaRevision);
  }
}

const ui = porId([
  'meta', 'fecha', 'estadoGeneral', 'tiles', 'tablaIncidentes',
  'infoMonitoreo', 'infoTiempos', 'tablaServidores', 'tablaProblemas',
  'panelDeriva', 'tablaDeriva',
]);
new PanelResumen(ui, new ClienteMonitor()).iniciar();
