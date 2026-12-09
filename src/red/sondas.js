// Funciones de bajo nivel para probar un puerto: TCP y HTTP(S).

const http = require('http');
const https = require('https');
const net = require('net');

const LARGO_CUERPO = 4000; // lo que se guarda de cada respuesta

function probarTcp(host, port, timeoutMs) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const sock = net.connect({ host, port });
    const fin = (ok, codigo) => {
      sock.destroy();
      resolve({ ok, codigo, ms: Date.now() - t0 });
    };
    // El timeout del socket solo corre en la fase de conexión.
    sock.setTimeout(timeoutMs, () => fin(false, 'ETIMEDOUT'));
    sock.once('connect', () => fin(true));
    sock.once('error', (e) => fin(false, e.code || e.message));
  });
}

function cabecerasDe(cuerpo, headers) {
  const cabeceras = { 'User-Agent': 'MonitorAPIs/1.0', ...headers };
  if (cuerpo) {
    cabeceras['Content-Type'] = 'application/json';
    cabeceras['Content-Length'] = Buffer.byteLength(cuerpo);
  }
  return cabeceras;
}

function pedir(proto, host, port, ruta, timeoutMs, opciones = {}) {
  const { metodo = 'GET', cuerpo, headers = {} } = opciones;
  return new Promise((resolve, reject) => {
    const mod = proto === 'https' ? https : http;
    const t0 = Date.now();
    const req = mod.request({
      host,
      port,
      path: ruta,
      method: metodo,
      rejectUnauthorized: false,
      headers: cabecerasDe(cuerpo, headers),
    }, (res) => {
      let texto = '';
      res.setEncoding('utf8');
      res.on('data', (c) => {
        if (texto.length < LARGO_CUERPO) texto += c;
      });
      res.on('end', () => {
        clearTimeout(limite);
        resolve({
          codigo: res.statusCode,
          cuerpo: texto,
          headers: res.headers,
          ms: Date.now() - t0,
        });
      });
    });
    // Para el diagnóstico: distinguir "no conectó" (firewall o apagado)
    // de "conectó y no respondió" (API colgada).
    let conectado = false;
    req.on('socket', (s) => {
      if (!s.connecting) conectado = true;
      else s.once('connect', () => { conectado = true; });
    });
    const limite = setTimeout(() => req.destroy(Object.assign(
      new Error('timeout'),
      { code: 'ETIMEDOUT', fase: conectado ? 'respuesta' : 'conexion' },
    )), timeoutMs);
    req.on('error', (e) => {
      clearTimeout(limite);
      reject(e);
    });
    req.end(cuerpo);
  });
}

// Errores que indican "hablaste HTTPS a un servidor HTTP" (o al revés).
const ERRORES_TLS = new Set([
  'EPROTO',
  'ERR_SSL_WRONG_VERSION_NUMBER',
  'ERR_SSL_PACKET_LENGTH_TOO_LONG',
  'ECONNRESET',
]);
const esErrorTls = (e) => ERRORES_TLS.has(e.code) || /ssl|tls/i.test(e.message);

// Prueba primero el protocolo preferido y, si falla por TLS, el otro.
async function pedirAuto(preferido, host, port, ruta, timeoutMs, opciones) {
  const orden = preferido === 'http' ? ['http', 'https'] : ['https', 'http'];
  const intentar = async (proto) => ({
    proto,
    ...(await pedir(proto, host, port, ruta, timeoutMs, opciones)),
  });
  try {
    return await intentar(orden[0]);
  } catch (e) {
    if (!esErrorTls(e)) throw e;
    return intentar(orden[1]);
  }
}

module.exports = { probarTcp, pedirAuto };
