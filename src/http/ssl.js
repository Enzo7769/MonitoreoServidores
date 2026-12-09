// Certificado y clave privada del dashboard (servidores.json → "ssl").

const fs = require('fs');
const path = require('path');
const { Config } = require('../config/config');

const MSG_INCOMPLETO =
  'SSL: en servidores.json faltan "ssl.certificado" o "ssl.clave".';
const MSG_LECTURA =
  'SSL: no se pudo leer el certificado o la clave privada.';

// Ruta del archivo: absoluta se usa tal cual; relativa, desde la raíz
// del monitor.
function rutaConfig(valor) {
  const { raiz } = Config.obtener().rutas;
  return path.isAbsolute(valor) ? valor : path.join(raiz, valor);
}

// null: "ssl.activo" no es true y el panel sigue en HTTP. Si está activo
// pero falta algo, el monitor no arranca.
function opcionesSsl() {
  const { ssl } = Config.obtener().valores;
  if (!ssl || ssl.activo !== true) return null;
  if (!ssl.certificado || !ssl.clave) {
    console.error(MSG_INCOMPLETO);
    process.exit(1);
  }
  try {
    const opciones = {
      cert: fs.readFileSync(rutaConfig(ssl.certificado)),
      key: fs.readFileSync(rutaConfig(ssl.clave)),
    };
    if (ssl.ca) opciones.ca = fs.readFileSync(rutaConfig(ssl.ca));
    if (ssl.frase) opciones.passphrase = String(ssl.frase);
    return opciones;
  } catch (e) {
    console.error(`${MSG_LECTURA} ${e.message}`);
    process.exit(1);
  }
  return null;
}

module.exports = { opcionesSsl };
