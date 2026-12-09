// Punto de entrada de "Test de APIs": carga el estado, filtra
// y permite probar una API o un servidor completo al momento.
import { AlmacenLocal } from '../comun/almacen-local.js';
import { ClienteMonitor } from '../comun/cliente-monitor.js';
import { Config } from '../comun/config.js';
import { porId } from '../comun/dom.js';
import { cap, hace } from '../comun/formato.js';
import {
  apisDe,
  FiltroApis,
  indicadores,
  resultadoPrueba,
  versionesPorServicio,
} from './dominio.js';
import {
  kpisHtml,
  opcionesServidorHtml,
  tablaHtml,
  versionesHtml,
} from './vistas.js';

class PanelTestApis {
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
    const cada = this.#config.tiempos.recargaTestApisMs;
    setInterval(() => this.#cargar(), cada);
  }

  async #cargar() {
    try {
      this.#datos = await this.#cliente.estado();
      this.#pintar();
    } catch {
      this.#ui.meta.textContent = '⚠ No se pudo conectar con el monitor';
    }
  }

  #pintar() {
    const ui = this.#ui;
    const { servidores, actualizado } = this.#datos;
    const clave = this.#config.claves.testServidor;
    const actual = ui.filtroServidor.value || this.#almacen.leer(clave) || '';
    ui.filtroServidor.innerHTML = opcionesServidorHtml(servidores, actual);
    ui.kpis.innerHTML = kpisHtml(indicadores(servidores));
    this.#pintarTabla();
    ui.versiones.innerHTML = versionesHtml(versionesPorServicio(servidores));
    ui.meta.textContent = actualizado
      ? `Última revisión ${hace(actualizado)}`
      : 'Primera revisión en curso…';
  }

  #pintarTabla() {
    const ui = this.#ui;
    const filtro = new FiltroApis({
      servidor: ui.filtroServidor.value,
      texto: ui.buscar.value,
      soloProblemas: ui.soloProblemas.checked,
      soloSinContrato: ui.soloSinContrato.checked,
    });
    ui.filas.innerHTML = tablaHtml(this.#datos.servidores, filtro, apisDe);
  }

  async #probar(servidor, id, boton) {
    const original = boton.textContent;
    boton.disabled = true;
    boton.textContent = 'Probando…';
    try {
      const res = await this.#pedirPrueba(servidor, id);
      const apis = res.apis.map(resultadoPrueba);
      const titulo = id
        ? `${apis[0].api} ${apis[0].donde} — ${cap(servidor)}`
        : `${cap(servidor)}: ${apis.length} APIs`;
      this.#mostrarResultado(titulo, `Probado ahora en ${res.ms} ms`,
        JSON.stringify(id ? apis[0] : apis, null, 2));
      await this.#cargar();
    } catch (e) {
      this.#mostrarResultado('No se pudo probar', '', e.message);
    }
    boton.disabled = false;
    boton.textContent = original;
  }

  async #pedirPrueba(servidor, id) {
    const ruta = this.#config.api.testApisProbar;
    const r = await this.#cliente.pedir(ruta, 'POST', { servidor, id });
    const res = await r.json();
    if (!r.ok) throw new Error(res.error || `Error ${r.status}`);
    return res;
  }

  #mostrarResultado(titulo, subtitulo, texto) {
    const ui = this.#ui;
    ui.resTitulo.textContent = titulo;
    ui.resSub.textContent = subtitulo;
    ui.resJson.textContent = texto;
    ui.dlgResultado.showModal();
  }

  #alHacerClic(evento) {
    const una = evento.target.closest('[data-probar]');
    if (una) {
      this.#probar(una.dataset.probar, una.dataset.id, una);
      return;
    }
    const todo = evento.target.closest('[data-probar-servidor]');
    if (todo) this.#probar(todo.dataset.probarServidor, null, todo);
  }

  #conectarEventos() {
    const ui = this.#ui;
    const clave = this.#config.claves.testServidor;
    const tabla = () => this.#pintarTabla();
    ui.filas.addEventListener('click', (e) => this.#alHacerClic(e));
    ui.resCerrar.addEventListener('click', () => ui.dlgResultado.close());
    ui.filtroServidor.addEventListener('change', () => {
      this.#almacen.guardar(clave, ui.filtroServidor.value);
      tabla();
    });
    ui.buscar.addEventListener('input', tabla);
    ui.soloProblemas.addEventListener('change', tabla);
    ui.soloSinContrato.addEventListener('change', tabla);
  }
}

const ui = porId([
  'meta', 'kpis', 'filtroServidor', 'buscar', 'soloProblemas',
  'soloSinContrato', 'filas', 'versiones', 'dlgResultado', 'resTitulo',
  'resSub', 'resJson', 'resCerrar',
]);
new PanelTestApis(ui, new ClienteMonitor(), new AlmacenLocal()).iniciar();
