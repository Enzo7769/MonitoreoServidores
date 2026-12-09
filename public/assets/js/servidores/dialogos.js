// Diálogos de mantención y de confirmación para eliminar.
// Devuelven promesas para que las acciones esperen la respuesta.
import { cap } from '../comun/formato.js';

// Abre un <dialog method="dialog"> y resuelve con su returnValue.
function abrir(dialogo) {
  return new Promise((resolver) => {
    dialogo.returnValue = '';
    dialogo.addEventListener('close',
      () => resolver(dialogo.returnValue), { once: true });
    dialogo.showModal();
  });
}

export class Dialogos {
  #ui;

  constructor(ui) {
    this.#ui = ui;
  }

  // { minutos, motivo } o null si se canceló.
  async pedirMantencion(nombre) {
    const ui = this.#ui;
    ui.mantTitulo.textContent = `Poner ${cap(nombre)} en mantención`;
    ui.mantMotivo.value = '';
    if (await abrir(ui.dlgMantencion) !== 'aplicar') return null;
    const elegido = ui.dlgMantencion
      .querySelector('input[name="minutos"]:checked');
    return {
      minutos: Number(elegido.value),
      motivo: ui.mantMotivo.value.trim(),
    };
  }

  async confirmarEliminar(nombre, host) {
    const ui = this.#ui;
    ui.confTitulo.textContent = `¿Eliminar ${cap(nombre)}?`;
    ui.confTexto.textContent = `${host} dejará de monitorearse y`
      + ' desaparecerá de todas las pestañas.';
    return await abrir(ui.confirmar) === 'eliminar';
  }
}
