// Punto de entrada de "Servidores": agregar, listar y acciones.
import { porId } from '../comun/dom.js';
import { esc } from '../comun/formato.js';
import {
  ACCIONES,
  cantidadTxt,
  mensajeAgregado,
  mensajeDemo,
} from './acciones.js';
import { ApiServidores } from './api-servidores.js';
import { Dialogos } from './dialogos.js';
import { normalizarHost, ordenarServidores } from './dominio.js';
import { filaMensaje, listaHtml, vistaPreviaHtml } from './vistas.js';

const TITULO_DEMO = 'Un servidor simulado con fallas, para ver cómo se'
  + ' muestran los errores. No se guarda en MongoDB.';

class Mensajes {
  #el;

  constructor(elemento) {
    this.#el = elemento;
  }

  mostrar(clase, html) {
    this.#el.className = `mensaje ${clase}`;
    this.#el.innerHTML = html;
  }

  error(err) {
    this.mostrar('error', `✗ ${esc(err.message)}`);
  }
}

class PanelServidores {
  #ui;
  #api;
  #mensajes;
  #dialogos;
  #demoActivo = false;

  constructor({ ui, api, mensajes, dialogos }) {
    this.#ui = ui;
    this.#api = api;
    this.#mensajes = mensajes;
    this.#dialogos = dialogos;
  }

  iniciar() {
    this.#ui.btnDemo.title = TITULO_DEMO;
    this.#conectarEventos();
    this.cargarLista();
  }

  async cargarLista() {
    const ui = this.#ui;
    try {
      const { servidores, demo } = await this.#api.listar();
      this.#demoActivo = demo;
      ui.btnDemo.textContent = demo
        ? 'Quitar servidor de demostración'
        : 'Mostrar servidor de demostración';
      const reales = servidores.filter((s) => !s.demo).length;
      ui.cantidad.textContent = cantidadTxt(reales, demo);
      ui.lista.innerHTML = listaHtml(ordenarServidores(servidores));
    } catch (e) {
      ui.lista.innerHTML = filaMensaje('--error', esc(e.message));
    }
  }

  #tipoElegido() {
    return this.#ui.formAgregar
      .querySelector('input[name="tipo"]:checked').value;
  }

  #pintarVistaPrevia() {
    const host = normalizarHost(this.#ui.host.value);
    const vista = this.#ui.vistaPrevia;
    if (!host) {
      vista.textContent = '';
      return;
    }
    vista.innerHTML = vistaPreviaHtml(host, this.#tipoElegido());
  }

  async #agregar(evento) {
    evento.preventDefault();
    const ui = this.#ui;
    const host = normalizarHost(ui.host.value);
    if (!host) return;
    ui.btnAgregar.disabled = true;
    this.#mensajes.mostrar('cargando', `Detectando las APIs de`
      + ` <b>${esc(host)}</b>… puede tardar unos 15 segundos.`);
    try {
      const { servidor, aviso } =
        await this.#api.agregar(host, this.#tipoElegido());
      this.#mensajes.mostrar(aviso ? 'aviso' : 'ok',
        mensajeAgregado(servidor, aviso));
      ui.host.value = '';
      this.#pintarVistaPrevia();
      this.cargarLista();
    } catch (err) {
      this.#mensajes.error(err);
    }
    ui.btnAgregar.disabled = false;
  }

  async cambiarDemo(activo) {
    const boton = this.#ui.btnDemo;
    boton.disabled = true;
    try {
      await this.#api.cambiarDemo(activo);
      this.#mensajes.mostrar('ok', mensajeDemo(activo));
    } catch (err) {
      this.#mensajes.error(err);
    }
    boton.disabled = false;
    await this.cargarLista();
  }

  // Busca la acción del botón pulsado y la ejecuta. Si la acción
  // devuelve false (cancelada), no se recarga la lista.
  async #alHacerClic(evento) {
    for (const accion of ACCIONES) {
      const boton = evento.target.closest(accion.selector);
      if (!boton) continue;
      const contexto = {
        api: this.#api,
        mensajes: this.#mensajes,
        dialogos: this.#dialogos,
        cambiarDemo: (activo) => this.cambiarDemo(activo),
      };
      let recargar = true;
      try {
        recargar = (await accion.ejecutar(boton, contexto)) !== false;
      } catch (err) {
        this.#mensajes.error(err);
      }
      if (recargar) await this.cargarLista();
      return;
    }
  }

  #conectarEventos() {
    const ui = this.#ui;
    const vista = () => this.#pintarVistaPrevia();
    ui.host.addEventListener('input', vista);
    ui.formAgregar.querySelectorAll('input[name="tipo"]')
      .forEach((r) => r.addEventListener('change', vista));
    ui.formAgregar.addEventListener('submit', (e) => this.#agregar(e));
    ui.btnDemo.addEventListener('click',
      () => this.cambiarDemo(!this.#demoActivo));
    ui.lista.addEventListener('click', (e) => this.#alHacerClic(e));
  }
}

const ui = porId([
  'formAgregar', 'host', 'btnAgregar', 'vistaPrevia', 'mensaje',
  'cantidad', 'btnDemo', 'lista', 'dlgMantencion', 'mantTitulo',
  'mantMotivo', 'confirmar', 'confTitulo', 'confTexto',
]);
new PanelServidores({
  ui,
  api: new ApiServidores(),
  mensajes: new Mensajes(ui.mensaje),
  dialogos: new Dialogos(ui),
}).iniciar();
