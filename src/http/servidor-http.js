// Servidores HTTP(S): el del dashboard y, opcional, el puerto público
// que solo expone /rum.js y /api/beacon a las sucursales.

const http = require('http');
const https = require('https');
const { autorizado, pedirLogin } = require('./acceso');
const { enviarPagina, enviarEstatico } = require('./estaticos');
const { opcionesSsl } = require('./ssl');
const { crearPublico, CORS } = require('./publico');
const { JSON_UTF8 } = require('./respuestas');
const { rutasEstado } = require('./api/estado');
const { rutasServidores } = require('./api/servidores');
const { rutasSlo } = require('./api/slo');
const { rutasPantallas } = require('./api/pantallas');

const urlDe = (req) => new URL(req.url, 'http://localhost');

function coincide(r, req, url) {
  const ruta = r.prefijo
    ? url.pathname.startsWith(r.ruta)
    : url.pathname === r.ruta;
  return ruta && (!r.metodo || r.metodo === req.method);
}

class ServidorHttp {
  // servicios: lo que usan las rutas (ver api/*.js).
  constructor(servicios) {
    this.ssl = opcionesSsl();
    this.protocolo = this.ssl ? 'https' : 'http';
    this.atenderPublico = crearPublico(servicios.pantallas);
    this.rutas = [
      ...rutasEstado(servicios),
      ...rutasServidores(servicios),
      ...rutasSlo(servicios),
      ...rutasPantallas(servicios),
    ];
  }

  #crear(atender) {
    const modulo = this.ssl ? https : http;
    return modulo.createServer(...(this.ssl ? [this.ssl] : []), atender);
  }

  async #atenderDashboard(req, res) {
    try {
      const url = urlDe(req);
      if (await this.atenderPublico(req, res, url)) return;
      if (!autorizado(req)) return pedirLogin(res);
      const ruta = this.rutas.find((r) => coincide(r, req, url));
      if (ruta) return await ruta.atender(req, res, url);
      if (enviarPagina(res, url.pathname)) return;
      if (enviarEstatico(res, url.pathname)) return;
      res.writeHead(404);
      res.end('No encontrado');
    } catch (e) {
      console.error('Error atendiendo', req.url, e);
      res.writeHead(500, JSON_UTF8);
      res.end(JSON.stringify({ error: e.message }));
    }
  }

  async #atenderRum(req, res) {
    try {
      if (await this.atenderPublico(req, res, urlDe(req))) return;
      res.writeHead(404, CORS);
      res.end();
    } catch (e) {
      console.error('Error atendiendo pantalla', req.url, e.message);
      if (!res.headersSent) res.writeHead(500, CORS);
      res.end();
    }
  }

  escucharDashboard(puerto, alEscuchar) {
    this.#crear((req, res) => this.#atenderDashboard(req, res))
      .listen(puerto, alEscuchar);
  }

  escucharRum(puerto, alEscuchar) {
    this.#crear((req, res) => this.#atenderRum(req, res))
      .listen(puerto, alEscuchar);
  }
}

module.exports = { ServidorHttp };
