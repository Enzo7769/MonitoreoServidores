// Resumen diario por servidor y API, y su CSV para Excel.

const {
  noCuenta,
  nuevoAcum,
  sumar,
  disponibilidad,
  msPromedio,
  separarClave,
} = require('./acumulador');
const { capitalizar } = require('../comun/utiles');

// "YYYY-MM-DD" de un instante en la zona horaria indicada.
function fechaLocal(t, zona) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(t));
}

function acumularDia(ciclosTodos, fecha, zona) {
  const apis = new Map();
  for (const ciclo of ciclosTodos) {
    if (fechaLocal(ciclo.t, zona) !== fecha) continue;
    for (const [clave, [nivel, ms, tipoError]] of Object.entries(ciclo.d)) {
      if (noCuenta(nivel)) continue;
      if (!apis.has(clave)) {
        apis.set(clave, {
          ...nuevoAcum(), incidentes: 0, enFalla: false, ultimoError: null,
        });
      }
      const a = apis.get(clave);
      const falla = nivel === 'e';
      sumar(a, falla, nivel === 'a', ms);
      if (tipoError) a.ultimoError = tipoError;
      if (falla && !a.enFalla) a.incidentes++;
      a.enFalla = falla;
    }
  }
  return apis;
}

// Una fila por servidor + API para el día `fecha` (YYYY-MM-DD, hora
// local de `zona`). Los ciclos deben cubrir ese día (se filtran aquí).
function resumenDiario(ciclosTodos, fecha, zona, intervaloSeg, nombreApi) {
  const apis = acumularDia(ciclosTodos, fecha, zona);
  return [...apis.entries()]
    .map(([clave, a]) => {
      const [srv, id] = separarClave(clave);
      return {
        fecha,
        servidor: capitalizar(srv),
        api: nombreApi(srv, id),
        revisiones: a.checks,
        ok: a.checks - a.fallas - a.avisos,
        avisos: a.avisos,
        fallas: a.fallas,
        disponibilidad: disponibilidad(a),
        msPromedio: msPromedio(a),
        msMaximo: a.nMs ? a.maxMs : null,
        incidentes: a.incidentes,
        minutosCaida: Math.round((a.fallas * intervaloSeg) / 60),
        ultimoError: a.ultimoError,
      };
    })
    .sort((x, y) =>
      x.servidor.localeCompare(y.servidor) || x.api.localeCompare(y.api));
}

const COLUMNAS = [
  ['fecha', 'Fecha'],
  ['servidor', 'Servidor'],
  ['api', 'API'],
  ['revisiones', 'Revisiones'],
  ['ok', 'OK'],
  ['avisos', 'Avisos'],
  ['fallas', 'Fallas'],
  ['disponibilidad', 'Disponibilidad %'],
  ['msPromedio', 'Resp. promedio ms'],
  ['msMaximo', 'Resp. maxima ms'],
  ['incidentes', 'Incidentes'],
  ['minutosCaida', 'Minutos caida (aprox.)'],
  ['ultimoError', 'Ultimo error del dia'],
];

function celda(v) {
  if (v == null) return '';
  if (typeof v === 'number') {
    const texto = Number.isInteger(v) ? v : v.toFixed(2);
    return String(texto).replace('.', ',');
  }
  const s = String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// CSV para Excel en español: separador ";", coma decimal y BOM UTF-8.
function aCsv(filas) {
  const lineas = [
    COLUMNAS.map(([, t]) => t).join(';'),
    ...filas.map((f) => COLUMNAS.map(([k]) => celda(f[k])).join(';')),
  ];
  return `﻿${lineas.join('\r\n')}\r\n`;
}

module.exports = { fechaLocal, resumenDiario, aCsv };
