// Acceso al dashboard: si credenciales.json tiene
// "dashboard": { "usuario": "...", "clave": "..." }, se pide login.

const { Config } = require('../config/config');

const PIDE_LOGIN = {
  'WWW-Authenticate': 'Basic realm="Monitor de APIs", charset="UTF-8"',
};

function autorizado(req) {
  const acceso = Config.obtener().credenciales.dashboard;
  if (!acceso?.usuario) return true;
  const [tipo, valor] = (req.headers.authorization || '').split(' ');
  if (tipo !== 'Basic' || !valor) return false;
  const texto = Buffer.from(valor, 'base64').toString();
  return texto === `${acceso.usuario}:${acceso.clave}`;
}

function pedirLogin(res) {
  res.writeHead(401, PIDE_LOGIN);
  res.end('Requiere usuario y clave');
}

module.exports = { autorizado, pedirLogin };
