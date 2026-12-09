// Punto de entrada de "Estado en vivo". Solo arma las piezas
// y conecta eventos; cada responsabilidad vive en su módulo.
import { AlmacenLocal } from '../comun/almacen-local.js';
import { ClienteMonitor } from '../comun/cliente-monitor.js';
import { Config } from '../comun/config.js';
import { AjustadorGrilla } from './ajustador-grilla.js';
import {
  compararServidores,
  conNivel,
  contarNiveles,
} from './dominio.js';
import { FiltroServidores } from './filtro.js';
import { esperaHastaProxima, Planificador } from './planificador.js';
import { ServidoresAbiertos } from './servidores-abiertos.js';
import { textoMeta } from './vista-meta.js';
import { resumenHtml } from './vista-resumen.js';
import { tarjetaServidorHtml } from './vista-servidor.js';

const SIN_RESULTADOS =
  '<p class="vacio">Nada que mostrar con este filtro. 🎉</p>';

class PanelEstadoVivo {
  #ui;
  #cliente;
  #abiertos;
  #almacen;
  #grilla;
  #planificador;
  #config;
  #datos = null;

  constructor({ ui, cliente, abiertos, almacen, grilla, planificador }) {
    this.#ui = ui;
    this.#cliente = cliente;
    this.#abiertos = abiertos;
    this.#almacen = almacen;
    this.#grilla = grilla;
    this.#planificador = planificador;
    this.#config = Config.obtener();
  }

  iniciar() {
    this.#restaurarPreferencias();
    this.#conectarEventos();
    this.cargar();
    setInterval(() => this.#pintarMeta(), this.#config.tiempos.refrescoMetaMs);
  }

  async cargar() {
    this.#planificador.cancelar();
    try {
      this.#datos = await this.#cliente.estado();
      this.#pintar();
    } catch {
      this.#ui.meta.textContent = '⚠ No se pudo conectar con el monitor';
    }
    const espera = esperaHastaProxima(this.#datos);
    this.#planificador.programar(() => this.cargar(), espera);
  }

  async #revisarAhora() {
    const boton = this.#ui.revisar;
    boton.disabled = true;
    boton.textContent = 'Revisando…';
    try {
      this.#datos = await this.#cliente.revisar();
      this.#pintar();
    } catch {
      // El próximo ciclo de cargar() vuelve a intentarlo.
    }
    boton.disabled = false;
    boton.textContent = 'Revisar ahora';
  }

  #pintar() {
    if (!this.#datos) return;
    const servidores = conNivel(this.#datos.servidores);
    this.#ui.resumen.innerHTML = resumenHtml(contarNiveles(servidores));
    servidores.sort(compararServidores);
    const html = this.#tarjetasHtml(servidores);
    this.#ui.grilla.innerHTML = html || SIN_RESULTADOS;
    this.#grilla.ajustar();
    this.#pintarMeta();
  }

  #tarjetasHtml(servidores) {
    const filtro = new FiltroServidores(
      this.#ui.buscar.value,
      this.#ui.soloProblemas.checked,
    );
    return servidores.map((s) => {
      const apis = filtro.aplicar(s);
      if (!apis) return '';
      return tarjetaServidorHtml(s, apis, this.#abiertos.estaAbierto(s.nombre));
    }).join('');
  }

  #pintarMeta() {
    if (this.#datos) this.#ui.meta.textContent = textoMeta(this.#datos);
  }

  #alternarTarjeta(evento) {
    // En pantalla llena toda la tarjeta es clicable; abierta, su encabezado.
    const objetivo = evento.target;
    const tarjeta = this.#grilla.pantallaLlena
      ? objetivo.closest('.srv')
      : objetivo.closest('.srv-head')?.parentElement;
    if (!tarjeta) return;
    const nombre = tarjeta.dataset.srv;
    const abierto = this.#abiertos.alternar(nombre);
    this.#pintar();
    if (abierto) this.#mostrarTarjeta(nombre);
  }

  #mostrarTarjeta(nombre) {
    const selector = `.srv[data-srv="${CSS.escape(nombre)}"]`;
    this.#ui.grilla.querySelector(selector)
      ?.scrollIntoView({ block: 'nearest' });
  }

  #contraerTodo() {
    this.#abiertos.cerrarTodos();
    this.#pintar();
  }

  #restaurarPreferencias() {
    const clave = this.#config.claves.soloProblemas;
    this.#ui.soloProblemas.checked = this.#almacen.leer(clave) === '1';
  }

  #guardarSoloProblemas() {
    const clave = this.#config.claves.soloProblemas;
    const valor = this.#ui.soloProblemas.checked ? '1' : '';
    this.#almacen.guardar(clave, valor);
    this.#pintar();
  }

  #alPresionarTecla(evento) {
    if (evento.key === 'Escape' && this.#abiertos.hayAbiertos) {
      this.#contraerTodo();
    }
  }

  #conectarEventos() {
    const ui = this.#ui;
    const pintar = () => this.#pintar();
    ui.grilla.addEventListener('click', (e) => this.#alternarTarjeta(e));
    ui.contraer.addEventListener('click', () => this.#contraerTodo());
    ui.buscar.addEventListener('input', pintar);
    ui.soloProblemas.addEventListener(
      'change',
      () => this.#guardarSoloProblemas(),
    );
    ui.revisar.addEventListener('click', () => this.#revisarAhora());
    addEventListener('keydown', (e) => this.#alPresionarTecla(e));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.cargar();
    });
    this.#ajustarAlRedimensionar();
  }

  #ajustarAlRedimensionar() {
    let pendiente;
    const espera = this.#config.tiempos.redimensionMs;
    addEventListener('resize', () => {
      clearTimeout(pendiente);
      pendiente = setTimeout(() => this.#grilla.ajustar(), espera);
    });
  }
}

function elementosUi() {
  const $ = (id) => document.getElementById(id);
  return {
    resumen: $('resumen'),
    buscar: $('buscar'),
    soloProblemas: $('soloProblemas'),
    contraer: $('contraer'),
    revisar: $('revisar'),
    meta: $('meta'),
    grilla: $('grilla'),
  };
}

function crearPanel() {
  const ui = elementosUi();
  const almacen = new AlmacenLocal();
  const abiertos = new ServidoresAbiertos(almacen);
  abiertos.abrirDesdeUrl(location.search);
  return new PanelEstadoVivo({
    ui,
    almacen,
    abiertos,
    cliente: new ClienteMonitor(),
    grilla: new AjustadorGrilla(ui.grilla, document.body, ui.contraer),
    planificador: new Planificador(),
  });
}

crearPanel().iniciar();
