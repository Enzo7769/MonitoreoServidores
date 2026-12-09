// Estado actual, revisión manual, analítica y resumen diario.

const { Config } = require('../../config/config');
const { calcular } = require('../../historial/analitica');
const { nombreApi } = require('../../servidores/dominio');
const { enviarJson, enviarCsv } = require('../respuestas');

const config = Config.obtener();
const MAX_HORAS = 24 * 90;

const horasDe = (url) =>
  Math.min(Math.max(Number(url.searchParams.get('horas')) || 24, 1), MAX_HORAS);

// Incidentes agrupados (colección "incidentes", con hora exacta). Los de
// pantallas tienen su propia pestaña: aquí solo cuentan los de las APIs.
async function incidentesGuardados(almacen, horas, servidor) {
  const lista = await almacen
    .leerIncidentes(Date.now() - horas * 3600e3, { servidor })
    .catch(() => null);
  return lista
    ?.filter((i) => i.alcance !== 'pantalla' && i.alcance !== 'red') ?? null;
}

const filaIncidente = (i) => ({
  inicio: i.inicio,
  fin: i.fin,
  servidor: i.servidor,
  api: i.titulo,
  tipo: i.tipo,
  alcance: i.alcance,
  apis: i.apis,
  nivel: i.nivel,
  activo: i.estado === 'activo',
  duracionMs: (i.fin ?? Date.now()) - i.inicio,
});

function rutasEstado(s) {
  async function analitica(req, res, url) {
    const horas = horasDe(url);
    const filtro = url.searchParams.get('servidor') || null;
    const ciclos = await s.historial.ciclosDe(horas);
    const datos = calcular(ciclos, { horas, servidor: filtro }, nombreApi);
    // Si todavía no hay ninguno guardado, se mantienen los calculados
    // desde las revisiones de cada 15 min.
    const guardados = await incidentesGuardados(s.almacen, horas, filtro);
    if (guardados && (guardados.length || !datos.incidentes.length)) {
      datos.incidentes = guardados.map(filaIncidente);
      datos.kpis.incidentes =
        guardados.filter((i) => i.nivel === 'error').length;
    }
    return enviarJson(res, {
      ...datos,
      ahora: s.vista.resumenActual(filtro),
      servidores: config.valores.servidores.map((x) => x.nombre),
      intervaloSegundos: config.valores.intervaloSegundos,
      proximaRevision: s.ciclo.proximaRevision,
      mongo: s.almacen.conectado(),
    });
  }

  async function resumenCsv(req, res, url) {
    const fecha = url.searchParams.get('fecha') || s.historial.hoy();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      res.writeHead(400);
      return res.end('fecha debe ser YYYY-MM-DD');
    }
    const csv = await s.historial.csvDe(fecha);
    return enviarCsv(res, `resumen-${fecha}.csv`, csv);
  }

  return [
    {
      ruta: '/api/estado',
      atender: (req, res) => enviarJson(res, s.vista.construir()),
    },
    {
      ruta: '/api/revisar',
      metodo: 'POST',
      atender: async (req, res) => {
        await s.ciclo.revisarTodo();
        s.seguimiento.programar();
        return enviarJson(res, s.vista.construir());
      },
    },
    { ruta: '/api/analitica', atender: analitica },
    { ruta: '/api/resumen.csv', atender: resumenCsv },
  ];
}

module.exports = { rutasEstado };
