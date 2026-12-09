// Lectura de peticiones y envío de respuestas.

const { leerJson } = require('../comun/utiles');

const JSON_UTF8 = { 'Content-Type': 'application/json; charset=utf-8' };
const LIMITE_CUERPO = 10000;

// Cuerpo JSON (hasta 10 KB). Si no es JSON válido, {}.
function leerCuerpo(req) {
  return new Promise((resolve, reject) => {
    let texto = '';
    req.on('data', (c) => {
      texto += c;
      if (texto.length > LIMITE_CUERPO) req.destroy();
    });
    req.on('end', () => resolve(leerJson(texto) || {}));
    req.on('error', reject);
  });
}

// Cuerpo como texto; null si pasa del límite o falla.
function leerTexto(req, limite) {
  return new Promise((resolve) => {
    let texto = '';
    req.setEncoding('utf8');
    req.on('data', (c) => {
      texto += c;
      if (texto.length > limite) {
        texto = null;
        req.destroy();
      }
    });
    req.on('end', () => resolve(texto));
    req.on('error', () => resolve(null));
    req.on('close', () => resolve(texto));
  });
}

function responder(res, codigo, datos) {
  res.writeHead(codigo, JSON_UTF8);
  res.end(JSON.stringify(datos));
}

const enviarJson = (res, datos) => responder(res, 200, datos);

function enviarCsv(res, archivo, csv) {
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${archivo}"`,
  });
  res.end(csv);
}

module.exports = {
  JSON_UTF8, leerCuerpo, leerTexto, responder, enviarJson, enviarCsv,
};
