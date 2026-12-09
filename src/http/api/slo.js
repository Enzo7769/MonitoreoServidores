// Pestaña "SLO": objetivo, presupuesto de error y burn rate por API
// (?mes=2026-11; sin mes = el actual).

const { aCsv } = require('../../slo/informe');
const { responder, enviarJson, enviarCsv } = require('../respuestas');

const SIN_MONGO =
  'Sin conexión a MongoDB: no hay historial para calcular el SLO.';

function rutasSlo(s) {
  async function datosDe(res, url) {
    const mes = url.searchParams.get('mes');
    if (mes && !/^\d{4}-\d{2}$/.test(mes)) {
      responder(res, 400, { error: 'mes debe ser AAAA-MM' });
      return null;
    }
    const datos = await s.slo.paraMostrar(mes);
    if (!datos) responder(res, 503, { error: SIN_MONGO });
    return datos;
  }

  return [
    {
      ruta: '/api/slo',
      atender: async (req, res, url) => {
        const datos = await datosDe(res, url);
        if (!datos) return;
        enviarJson(res, {
          ...datos,
          ...s.slo.objetivos(),
          mesActual: s.slo.mesActual(),
        });
      },
    },
    {
      ruta: '/api/slo.csv',
      atender: async (req, res, url) => {
        const datos = await datosDe(res, url);
        if (!datos) return;
        enviarCsv(res, `sla-${datos.ventana.mes}.csv`, aCsv(datos));
      },
    },
  ];
}

module.exports = { rutasSlo };
