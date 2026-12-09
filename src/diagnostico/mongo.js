// Ping directo a MongoDB (solo si el servidor lo tiene activado).
// Los fallos de red usan los mismos tipos que una API (PUERTO_CERRADO,
// TIMEOUT_CONEXION, …) para que un servidor entero caído siga contando
// como un solo incidente.

const { seg, primeraRegla } = require('./comun');

const CODIGOS_RED = [
  'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH',
  'ENETUNREACH', 'ECONNRESET',
];

const noAcepta = {
  aplica: (codigo) => codigo === 'ECONNREFUSED',
  crear: (codigo, error, ctx, lugar) => ({
    tipo: 'PUERTO_CERRADO',
    titulo: 'MongoDB no acepta conexiones',
    causa: `Nada escucha en ${lugar}, o MongoDB solo acepta conexiones`
      + ' locales (127.0.0.1).',
    sugerencia: `En ${ctx.host} revisa "systemctl status mongod". Si bindIp`
      + ' es 127.0.0.1, este monitor no puede llegar desde afuera.',
  }),
};

const noResponde = {
  aplica: (codigo) => codigo === 'ETIMEDOUT',
  crear: (codigo, error, ctx, lugar) => ({
    tipo: 'TIMEOUT_CONEXION',
    titulo: 'MongoDB no responde',
    causa: `No hubo respuesta de ${lugar} en ${seg(ctx.timeoutMs)}: un`
      + ' firewall bloquea el puerto, o el servidor está apagado.',
    sugerencia: 'Confirma que MongoDB esté arriba y que el puerto'
      + ` ${ctx.puerto} esté abierto hacia el monitor.`,
  }),
};

const dns = {
  aplica: (codigo) => codigo === 'ENOTFOUND' || codigo === 'EAI_AGAIN',
  crear: (codigo, error, ctx) => ({
    tipo: 'DNS',
    titulo: 'El dominio de MongoDB no resuelve',
    causa: `${ctx.host} no se encuentra en el DNS.`,
    sugerencia: 'Revisa el host configurado para el monitoreo de MongoDB.',
  }),
};

const inalcanzable = {
  aplica: (codigo) => codigo === 'EHOSTUNREACH' || codigo === 'ENETUNREACH',
  crear: (codigo, error, ctx) => ({
    tipo: 'INALCANZABLE',
    titulo: 'MongoDB inalcanzable',
    causa: `No hay ruta de red hasta ${ctx.host}.`,
    sugerencia: 'Verifica que la máquina esté encendida y con red.',
  }),
};

const sinPing = {
  aplica: () => true,
  crear: (codigo, error, ctx, lugar) => ({
    tipo: 'MONGO_SONDA',
    titulo: 'MongoDB no respondió al ping',
    causa: `El ping a ${lugar} falló: ${error.message || codigo}.`,
    sugerencia: `Revisa el servicio mongod y que el puerto ${ctx.puerto}`
      + ' sea el correcto.',
  }),
};

const REGLAS = [noAcepta, noResponde, dns, inalcanzable, sinPing];

function deMongo(error, ctx) {
  const texto = `${error.code || ''} ${error.message || ''}`
    + ` ${error.cause?.code || ''}`;
  const codigo = CODIGOS_RED.find((c) => texto.includes(c))
    || error.code || 'error';
  const lugar = `${ctx.host}:${ctx.puerto}`;
  const tecnico = `mongodb://${lugar} ping → ${codigo}`;
  const { tipo, ...resto } =
    primeraRegla(REGLAS, codigo, error, ctx, lugar);
  return { tipo, tecnico, ...resto };
}

module.exports = { deMongo };
