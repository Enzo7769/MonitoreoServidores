// Pestaña "Servidores" (ver servidores/administrador.js).

const { leerCuerpo, responder } = require('../respuestas');

// "METODO /ruta" -> operación del administrador.
const OPERACIONES = {
  'GET /api/servidores': (adm) => adm.lista(),
  'POST /api/servidores/demo': (adm, cuerpo) => adm.demo(cuerpo),
  'POST /api/servidores': (adm, cuerpo) => adm.agregar(cuerpo),
  'POST /api/servidores/mongo': (adm, cuerpo) => adm.mongo(cuerpo),
  'POST /api/servidores/redetectar': (adm, cuerpo) => adm.redetectar(cuerpo),
  'POST /api/servidores/mantencion': (adm, cuerpo) => adm.mantencion(cuerpo),
  'POST /api/servidores/vigilar': (adm, cuerpo) => adm.vigilar(cuerpo),
  'DELETE /api/servidores': (adm, cuerpo, url) =>
    adm.eliminar(url.searchParams.get('nombre')),
};

function rutasServidores(s) {
  async function administrar(req, res, url) {
    const operacion = OPERACIONES[`${req.method} ${url.pathname}`];
    if (!operacion) {
      return responder(res, 405, { error: 'Operación no permitida' });
    }
    const cuerpo = req.method === 'POST' ? await leerCuerpo(req) : {};
    const { codigo, datos } = await operacion(s.administrador, cuerpo, url);
    return responder(res, codigo, datos);
  }
  return [{ ruta: '/api/servidores', prefijo: true, atender: administrar }];
}

module.exports = { rutasServidores };
