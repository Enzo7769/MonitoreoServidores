// Páginas HTML y archivos de public/assets/{css,js}.

const fs = require('fs');
const path = require('path');
const { Config } = require('../config/config');

const CARPETA = Config.obtener().rutas.publica;
const RUTA_ESTATICA = /^\/assets\/(css|js)\//;
const TIPOS = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
};

// Ruta de la URL -> página de public/.
const PAGINAS = {
  '/pantallas': 'pantallas.html',
  '/servidores': 'servidores.html',
  '/test-apis': 'test-apis.html',
  '/slo': 'slo.html',
  '/dashboard': 'dashboard.html',
  '/resumen': 'resumen.html',
  '/': 'index.html',
  '/index.html': 'index.html',
};

// true si la ruta era una página y ya se respondió.
function enviarPagina(res, pathname) {
  const archivo = PAGINAS[pathname];
  if (!archivo) return false;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  fs.createReadStream(path.join(CARPETA, archivo)).pipe(res);
  return true;
}

// true si la ruta era un archivo estático y ya se respondió.
function enviarEstatico(res, pathname) {
  if (!RUTA_ESTATICA.test(pathname)) return false;
  const ruta = path.normalize(path.join(CARPETA, pathname));
  const tipo = TIPOS[path.extname(ruta)];
  const dentro = ruta.startsWith(CARPETA + path.sep);
  if (!tipo || !dentro || !fs.existsSync(ruta)) return false;
  res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'no-cache' });
  fs.createReadStream(ruta).pipe(res);
  return true;
}

module.exports = { enviarPagina, enviarEstatico };
