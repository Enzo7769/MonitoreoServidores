// Pestaña "Pantallas" y "Test de APIs".

const { Config } = require('../../config/config');
const { enParalelo } = require('../../comun/utiles');
const {
  servidoresActivos, buscarActivo,
} = require('../../servidores/dominio');
const { leerCuerpo, responder, enviarJson } = require('../respuestas');

const config = Config.obtener();
const esDePantallas = (i) => i.alcance === 'pantalla' || i.alcance === 'red';

function rutasPantallas(s) {
  // Lo que reportan los navegadores de visores, UAC y tótems.
  function lista(req, res) {
    const rum = config.valores.rum || {};
    return enviarJson(res, {
      ahora: Date.now(),
      pantallas: s.pantallas.lista(),
      incidentes: s.incidentes.lista().filter(esDePantallas),
      servidores: servidoresActivos().map((x) => x.nombre),
      opciones: s.pantallas.opciones(),
      puertoPublico: s.puertoRum || null,
      urlPublica: rum.urlPublica || null,
      conToken: !!rum.token,
    });
  }

  // Cambia algo de una pantalla y recalcula sus incidentes.
  const conPantalla = (cambiar) => async (req, res) => {
    const cuerpo = await leerCuerpo(req);
    if (!(await cambiar(cuerpo))) {
      return responder(res, 404, { error: 'Pantalla no encontrada' });
    }
    await s.evaluarIncidentes();
    return responder(res, 200, { ok: true });
  };

  // Probar ahora una API ({ servidor, id }) o un servidor completo
  // ({ servidor }).
  async function probar(req, res) {
    const { servidor: nombre, id } = await leerCuerpo(req);
    const srv = buscarActivo(nombre);
    if (!srv) return responder(res, 404, { error: 'Servidor no encontrado' });
    const items = s.items.de(srv).filter((it) => !id || it.id === id);
    if (!items.length) {
      const error = 'API no encontrada en ese servidor';
      return responder(res, 404, { error });
    }
    const t0 = Date.now();
    await enParalelo(items.map((it) => async () =>
      s.estado.guardar(it.clave, it.etiqueta, await it.revisar(), srv)), 20);
    await s.evaluarIncidentes();
    const apis = s.vista.servidor(nombre).apis
      .filter((a) => !id || a.id === id);
    const ms = Date.now() - t0;
    return responder(res, 200, { servidor: nombre, ms, apis });
  }

  return [
    { ruta: '/api/test-apis/probar', metodo: 'POST', atender: probar },
    { ruta: '/api/pantallas', metodo: 'GET', atender: lista },
    {
      ruta: '/api/pantallas/alias',
      metodo: 'POST',
      atender: conPantalla(
        ({ id, alias }) => s.pantallas.renombrar(id, alias),
      ),
    },
    {
      ruta: '/api/pantallas/olvidar',
      metodo: 'POST',
      atender: conPantalla(({ id }) => s.pantallas.olvidar(id)),
    },
  ];
}

module.exports = { rutasPantallas };
