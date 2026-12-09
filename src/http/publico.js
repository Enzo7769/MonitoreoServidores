// Rutas públicas de las pantallas: sin login, las llaman los navegadores
// de las sucursales (ver pantallas/pantallas.js).

const fs = require('fs');
const { Config } = require('../config/config');
const { leerTexto } = require('./respuestas');

const config = Config.obtener();
const LIMITE_BEACON = 8 * 1024;
const CORS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
});

// Detrás de un proxy la IP real viene en x-forwarded-for.
function ipDe(req) {
  const reenviada = config.valores.rum?.detrasDeProxy
    ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
    : '';
  return (reenviada || req.socket.remoteAddress || '')
    .replace(/^::ffff:/, '');
}

function crearPublico(pantallas) {
  async function beacon(req, res) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS);
      return res.end();
    }
    if (req.method !== 'POST') {
      res.writeHead(405, CORS);
      return res.end();
    }
    const cuerpo = await leerTexto(req, LIMITE_BEACON);
    res.writeHead(pantallas.recibir(cuerpo, { ip: ipDe(req) }), CORS);
    return res.end();
  }

  function rum(req, res) {
    res.writeHead(200, {
      ...CORS,
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    });
    fs.createReadStream(config.rutas.rum).pipe(res);
  }

  const RUTAS = { '/api/beacon': beacon, '/rum.js': rum };

  // true si la ruta era pública y ya se respondió.
  return async function atenderPublico(req, res, url) {
    const atender = RUTAS[url.pathname];
    if (!atender) return false;
    await atender(req, res);
    return true;
  };
}

module.exports = { crearPublico, CORS };
