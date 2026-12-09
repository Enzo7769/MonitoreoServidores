// Acciones de los botones de la lista de servidores. Cada una
// declara a qué botón responde (selector) y qué hace; para sumar
// un botón nuevo se agrega a ACCIONES sin tocar las demás.
import { cap, esc } from '../comun/formato.js';
import { describir, textoDuracion } from './dominio.js';

const negrita = (nombre) => `<b>${esc(cap(nombre))}</b>`;
const avisoExtra = (aviso) => (aviso ? `<br>⚠ ${esc(aviso)}` : '');

function ocupar(boton, texto) {
  boton.disabled = true;
  boton.textContent = texto;
}

// cambiarDemo ya recarga la lista: devuelve false para no repetirlo.
const quitarDemo = {
  selector: '[data-quitar-demo]',
  async ejecutar(boton, ctx) {
    await ctx.cambiarDemo(false);
    return false;
  },
};

const mongo = {
  selector: '[data-mongo]',
  async ejecutar(boton, { api, mensajes }) {
    const activo = boton.dataset.activo !== '1';
    ocupar(boton, activo ? 'Revisando…' : 'Apagando…');
    const { servidor: s } =
      await api.cambiarMongo(boton.dataset.mongo, activo);
    if (!activo) {
      mensajes.mostrar('ok',
        `✓ MongoDB de ${negrita(s.nombre)} quedó apagado.`);
      return;
    }
    const fallas = s.caidas ? ' Hay fallas: míralas en Estado en vivo.' : '';
    mensajes.mostrar(s.caidas ? 'aviso' : 'ok', `✓ MongoDB de`
      + ` ${negrita(s.nombre)} quedó activo en :${s.mongo.puerto}.${fallas}`);
  },
};

const vigilar = {
  selector: '[data-vigilar]',
  async ejecutar(boton, { api, mensajes }) {
    ocupar(boton, 'Revisando…');
    const faltantes = JSON.parse(boton.dataset.faltantes);
    const { servidor: s } =
      await api.vigilar(boton.dataset.vigilar, faltantes);
    const base = `✓ Ahora se vigilan en ${negrita(s.nombre)}`;
    if (!s.caidas) {
      mensajes.mostrar('ok', `${base} y responden bien.`);
      return;
    }
    const verbo = s.caidas === 1 ? 'responde' : 'responden';
    mensajes.mostrar('aviso', `${base}. ⚠ ${s.caidas} no ${verbo}:`
      + ' revisa en Estado en vivo por qué.');
  },
};

const finMantencion = {
  selector: '[data-fin-mantencion]',
  async ejecutar(boton, { api, mensajes }) {
    const nombre = boton.dataset.finMantencion;
    await api.mantencion(nombre, 0);
    mensajes.mostrar('ok', `✓ Terminó la mantención de ${negrita(nombre)};`
      + ' ya se revisó de nuevo.');
  },
};

const mantencion = {
  selector: '[data-mantencion]',
  async ejecutar(boton, { api, mensajes, dialogos }) {
    const nombre = boton.dataset.mantencion;
    const eleccion = await dialogos.pedirMantencion(nombre);
    if (!eleccion) return false; // cancelado: no recargar
    await api.mantencion(nombre, eleccion.minutos, eleccion.motivo);
    mensajes.mostrar('ok', `✓ ${negrita(nombre)} en mantención por`
      + ` ${textoDuracion(eleccion.minutos)}.`);
  },
};

const redetectar = {
  selector: '[data-redetectar]',
  async ejecutar(boton, { api, mensajes }) {
    ocupar(boton, 'Detectando…');
    const { servidor: s, aviso } =
      await api.redetectar(boton.dataset.redetectar);
    mensajes.mostrar(aviso ? 'aviso' : 'ok', `✓ ${negrita(s.nombre)}`
      + ` re-detectado: ${describir(s)}.${avisoExtra(aviso)}`);
  },
};

const eliminar = {
  selector: '[data-eliminar]',
  async ejecutar(boton, { api, mensajes, dialogos }) {
    const nombre = boton.dataset.eliminar;
    const ok = await dialogos.confirmarEliminar(nombre, boton.dataset.host);
    if (!ok) return false;
    await api.eliminar(nombre);
    mensajes.mostrar('ok', `✓ ${negrita(nombre)} eliminado del monitoreo.`);
  },
};

export const ACCIONES = [
  quitarDemo, mongo, vigilar, finMantencion, mantencion, redetectar,
  eliminar,
];

export function mensajeAgregado(s, aviso) {
  return `✓ ${negrita(s.nombre)} agregado: ${describir(s)}.`
    + ` ${s.ok}/${s.total} APIs responden.${avisoExtra(aviso)}`;
}

export function mensajeDemo(activo) {
  if (!activo) return '✓ Servidor de demostración quitado.';
  return '✓ Servidor de demostración activado. Míralo en Estado en vivo'
    + ' y en Resumen: tiene APIs caídas, lentas y con error de MongoDB.';
}

export const cantidadTxt = (reales, demo) =>
  `(${reales}${demo ? ' + demo' : ''})`;
