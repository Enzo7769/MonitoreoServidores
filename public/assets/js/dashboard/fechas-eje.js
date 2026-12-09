// Fechas de los ejes: con 24 h basta la hora; con más días,
// el día (y la hora si cabe).
import { fechaCorta, fechaHora, hora } from '../comun/formato.js';

export function fechaEje(ts, horas, conHora = true) {
  if (horas <= 24) return hora(ts);
  return conHora ? fechaHora(ts) : fechaCorta(ts);
}
