// Cambios de estado: se muestran en la consola y quedan en
// logs/eventos.log.

const fs = require('fs');
const path = require('path');
const { Config } = require('../config/config');

function registrarEvento(texto) {
  const ruta = Config.obtener().rutas.eventos;
  const linea = `${new Date().toISOString()}  ${texto}\n`;
  process.stdout.write(linea);
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  fs.appendFileSync(ruta, linea);
}

module.exports = { registrarEvento };
