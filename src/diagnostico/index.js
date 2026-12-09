// Traduce una falla técnica (código de red, HTTP, respuesta del gateway)
// a { tipo, titulo, causa, sugerencia, tecnico }, para mostrar en las
// páginas qué pasó, por qué suele pasar y qué revisar.

const { deRed } = require('./red');
const { deHttp } = require('./http');
const { deMongo } = require('./mongo');
const { deContrato } = require('./contrato');
const avisos = require('./avisos');

module.exports = { deRed, deHttp, deMongo, deContrato, ...avisos };
