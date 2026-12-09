// Punto de entrada de "Pantallas": carga, filtra, pinta y
// maneja el diálogo de detalle (renombrar / olvidar).
import { AlmacenLocal } from '../comun/almacen-local.js';
import { ClienteMonitor } from '../comun/cliente-monitor.js';
import { Config } from '../comun/config.js';
import { porId } from '../comun/dom.js';
import { cap, esc } from '../comun/formato.js';
import {
  FiltroPantallas,
  prepararRespuesta,
  servidoresConocidos,
  tiposConocidos,
} from './datos.js';
import { horaCompleta, reloj } from './formato-pantallas.js';
import { detalleHtml, subtituloHtml } from './vista-detalle.js';
import {
  avisosInstalacion,
  incidentesHtml,
  kpisHtml,
  snippetTxt,
  tablaHtml,
} from './vistas.js';

const AVISO_VERSION = '⚠ El monitor corre una versión anterior:'
  + ' reinícialo para ver audio y llamadas a APIs';
const CONFIRMAR_OLVIDO = '¿Olvidar esta pantalla? Si sigue abierta,'
  + ' volverá a aparecer en su próximo reporte.';

function opcionesHtml(valores, actual, todos, etiqueta) {
  return `<option value="">${todos}</option>` + valores.map((v) => {
    const sel = v === actual ? 'selected' : '';
    return `<option value="${esc(v)}" ${sel}>${esc(etiqueta(v))}</option>`;
  }).join('');
}

class PanelPantallas {
  #ui;
  #cliente;
  #almacen;
  #config = Config.obtener();
  #datos = null;
  #abierta = null;

  constructor(ui, cliente, almacen) {
    this.#ui = ui;
    this.#cliente = cliente;
    this.#almacen = almacen;
  }

  iniciar() {
    this.#conectarEventos();
    this.#cargar();
    const cada = this.#config.tiempos.recargaPantallasMs;
    setInterval(() => this.#cargar(), cada);
  }

  async #cargar() {
    let respuesta;
    try {
      respuesta = await this.#cliente.obtener(this.#config.api.pantallas);
    } catch {
      this.#ui.meta.textContent = '⚠ No se pudo conectar con el monitor';
      return;
    }
    const { datos, viejo } = prepararRespuesta(respuesta);
    this.#datos = datos;
    reloj.ahora = datos.ahora;
    try {
      this.#pintar();
      if (viejo) this.#ui.meta.textContent = AVISO_VERSION;
    } catch (e) {
      console.error('Error dibujando la pestaña Pantallas:', e);
      this.#ui.meta.textContent = `⚠ Error al mostrar los datos: ${e.message}`;
    }
  }

  #pintar() {
    const ui = this.#ui;
    const d = this.#datos;
    this.#pintarFiltros();
    ui.kpis.innerHTML = kpisHtml(d.pantallas);
    ui.cardIncidentes.hidden = !d.incidentes.length;
    ui.incidentes.innerHTML = incidentesHtml(d.incidentes);
    this.#pintarTabla();
    this.#pintarInstalacion();
    this.#pintarDetalle();
    ui.meta.textContent = `Actualizado ${horaCompleta(d.ahora)}`;
  }

  #pintarFiltros() {
    const { pantallas } = this.#datos;
    const claves = this.#config.claves;
    const tipos = tiposConocidos(pantallas);
    this.#llenar(this.#ui.filtroServidor, servidoresConocidos(pantallas),
      claves.pantServidor, 'Todos los servidores', cap);
    this.#llenar(this.#ui.filtroTipo, [...tipos.keys()].sort(),
      claves.pantTipo, 'Todos los tipos', (v) => tipos.get(v));
  }

  #llenar(select, valores, clave, todos, etiqueta) {
    const actual = select.value || this.#almacen.leer(clave) || '';
    select.innerHTML = opcionesHtml(valores, actual, todos, etiqueta);
  }

  #pintarTabla() {
    const ui = this.#ui;
    const filtro = new FiltroPantallas({
      servidor: ui.filtroServidor.value,
      tipo: ui.filtroTipo.value,
      texto: ui.buscar.value,
      soloProblemas: ui.soloProblemas.checked,
      verCerradas: ui.verCerradas.checked,
    });
    const { pantallas } = this.#datos;
    const lista = pantallas.filter((p) => filtro.acepta(p));
    ui.filas.innerHTML = tablaHtml(lista, pantallas.length > 0);
  }

  #pintarInstalacion() {
    const avisos = avisosInstalacion(this.#datos);
    this.#ui.snippet.textContent = snippetTxt(this.#datos);
    this.#ui.notaPuerto.hidden = !avisos.length;
    this.#ui.notaPuerto.innerHTML = avisos.join('<br>');
  }

  #pantallaAbierta() {
    return this.#datos?.pantallas.find((x) => x.id === this.#abierta);
  }

  #pintarDetalle() {
    const p = this.#pantallaAbierta();
    if (!p) return;
    const ui = this.#ui;
    ui.dTitulo.textContent = p.nombre;
    ui.dSub.innerHTML = subtituloHtml(p);
    if (document.activeElement !== ui.dAlias) ui.dAlias.value = p.alias;
    ui.dCuerpo.innerHTML = detalleHtml(p);
    ui.dOlvidar.hidden = p.demo;
    ui.dGuardar.hidden = p.demo;
    ui.dAlias.disabled = p.demo;
  }

  #abrirDetalle(evento) {
    const fila = evento.target.closest('tr[data-id]');
    if (!fila) return;
    this.#abierta = fila.dataset.id;
    this.#ui.dAlias.value = this.#pantallaAbierta()?.alias || '';
    this.#pintarDetalle();
    this.#ui.dlg.showModal();
  }

  async #enviar(ruta, cuerpo) {
    const r = await this.#cliente.pedir(ruta, 'POST', cuerpo);
    if (r.ok) return;
    const error = (await r.json().catch(() => ({}))).error;
    throw new Error(error || `Error ${r.status}`);
  }

  // Ejecuta una acción del diálogo, lo cierra y recarga.
  async #accion(ruta, cuerpo) {
    try {
      await this.#enviar(ruta, cuerpo);
      this.#ui.dlg.close();
      await this.#cargar();
    } catch (e) {
      alert(e.message);
    }
  }

  #guardarNombre() {
    const api = this.#config.api;
    return this.#accion(api.pantallasAlias,
      { id: this.#abierta, alias: this.#ui.dAlias.value });
  }

  #olvidar() {
    if (!confirm(CONFIRMAR_OLVIDO)) return;
    this.#accion(this.#config.api.pantallasOlvidar, { id: this.#abierta });
  }

  #conectarEventos() {
    const ui = this.#ui;
    const claves = this.#config.claves;
    const tabla = () => this.#pintarTabla();
    const recordar = (select, clave) => select.addEventListener(
      'change',
      () => {
        this.#almacen.guardar(clave, select.value);
        tabla();
      },
    );
    ui.filas.addEventListener('click', (e) => this.#abrirDetalle(e));
    ui.dCerrar.addEventListener('click', () => ui.dlg.close());
    ui.dlg.addEventListener('close', () => { this.#abierta = null; });
    ui.dGuardar.addEventListener('click', () => this.#guardarNombre());
    ui.dOlvidar.addEventListener('click', () => this.#olvidar());
    recordar(ui.filtroServidor, claves.pantServidor);
    recordar(ui.filtroTipo, claves.pantTipo);
    ui.buscar.addEventListener('input', tabla);
    ui.soloProblemas.addEventListener('change', tabla);
    ui.verCerradas.addEventListener('change', tabla);
  }
}

const ui = porId([
  'meta', 'kpis', 'cardIncidentes', 'incidentes', 'filtroServidor',
  'filtroTipo', 'buscar', 'soloProblemas', 'verCerradas', 'filas',
  'snippet', 'notaPuerto', 'dlg', 'dTitulo', 'dSub', 'dAlias', 'dCuerpo',
  'dOlvidar', 'dCerrar', 'dGuardar',
]);
new PanelPantallas(ui, new ClienteMonitor(), new AlmacenLocal()).iniciar();
