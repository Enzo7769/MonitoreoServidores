// Texto de estado del monitor: última revisión y próximas.
import { cuentaRegresiva, hace } from '../comun/formato.js';

function proximaTxt(datos) {
  if (!datos.proximaRevision) return '';
  return ` · próxima en ${cuentaRegresiva(datos.proximaRevision)}`;
}

function seguimientoTxt(datos) {
  const seg = datos.seguimiento;
  if (!seg?.activo || !seg.proxima) return '';
  const cada = Math.round(seg.cadaSegundos);
  return ` · ⟳ caídas: se revisan cada ${cada} s`
    + ` (${cuentaRegresiva(seg.proxima)})`;
}

function mongoTxt(datos) {
  return datos.mongo === false ? ' · ⚠ sin conexión a MongoDB' : '';
}

export function textoMeta(datos) {
  if (!datos.actualizado || datos.revisando) return 'Revisión en curso…';
  return `Última revisión ${hace(datos.actualizado)}`
    + proximaTxt(datos) + seguimientoTxt(datos) + mongoTxt(datos);
}
