// Falla de red: no se obtuvo respuesta HTTP.
// Cada regla dice cuándo aplica y qué diagnóstico arma; la última
// (sin clasificar) aplica siempre.

const { seg, donde, revisarProceso, primeraRegla } = require('./comun');

const ERRORES_TLS =
  /^(CERT_|ERR_TLS|ERR_SSL|EPROTO|DEPTH_ZERO|SELF_SIGNED|UNABLE_TO_|ERR_SSL)/;

const wsDetenido = {
  aplica: (codigo, e, ctx) => codigo === 'ECONNREFUSED' && ctx.ws,
  crear: (codigo, e, ctx) => ({
    tipo: 'PUERTO_CERRADO',
    titulo: 'WebSocket detenido',
    causa: `Nada está escuchando en el puerto ${ctx.puerto}: el proceso`
      + ` Python de ${ctx.nombre} no está corriendo (se detuvo o se cayó).`,
    sugerencia: `${revisarProceso(ctx)} Revisa también su archivo`
      + ' *Error.txt o la carpeta logs/.',
  }),
};

const puertoCerrado = {
  aplica: (codigo) => codigo === 'ECONNREFUSED',
  crear: (codigo, e, ctx) => ({
    tipo: 'PUERTO_CERRADO',
    titulo: 'Puerto cerrado: API detenida',
    causa: `Nada está escuchando en el puerto ${ctx.puerto}: el proceso de`
      + ` ${ctx.nombre} está detenido o se cayó al arrancar (error en el`
      + ' código, en el .env o puerto ocupado).',
    sugerencia: revisarProceso(ctx),
  }),
};

const colgada = {
  aplica: (codigo, e) => codigo === 'ETIMEDOUT' && e.fase === 'respuesta',
  crear: (codigo, e, ctx) => ({
    tipo: 'TIMEOUT_RESPUESTA',
    titulo: 'API colgada (no responde)',
    causa: `${ctx.nombre} aceptó la conexión pero no respondió en`
      + ` ${seg(ctx.timeoutMs)}: está bloqueada, sobrecargada o esperando`
      + ' una consulta lenta (por ejemplo a MongoDB).',
    sugerencia: 'Revisa CPU y memoria del proceso ("pm2 monit") y sus'
      + ' logs; si sigue igual, reiníciala. Verifica que MongoDB responda.',
  }),
};

const sinConectar = {
  aplica: (codigo) => codigo === 'ETIMEDOUT',
  crear: (codigo, e, ctx) => {
    const puerto = ctx.viaGateway ? ctx.puertoGateway : ctx.puerto;
    return {
      tipo: 'TIMEOUT_CONEXION',
      titulo: 'Sin respuesta al conectar',
      causa: `El servidor no aceptó la conexión al puerto ${puerto} en`
        + ` ${seg(ctx.timeoutMs)}: un firewall bloquea el puerto, o el`
        + ' servidor está apagado o saturado.',
      sugerencia: `Verifica que ${ctx.host} esté encendido y que el`
        + ' firewall (GCP / ufw) permita ese puerto.',
    };
  },
};

const cortada = {
  aplica: (codigo) => codigo === 'ECONNRESET' || codigo === 'EPIPE'
    || /socket hang up/i.test(codigo),
  crear: (codigo, e, ctx) => ({
    tipo: 'CONEXION_CORTADA',
    titulo: 'Conexión cortada',
    causa: `${ctx.nombre} cerró la conexión sin responder: el proceso se`
      + ' reinició o se cayó durante la petición, o falló la negociación'
      + ' SSL.',
    sugerencia: 'Revisa en "pm2 status" si tiene reinicios (columna ↺) y'
      + ' sus logs a esa hora.',
  }),
};

const dns = {
  aplica: (codigo) => codigo === 'ENOTFOUND' || codigo === 'EAI_AGAIN',
  crear: (codigo, e, ctx) => ({
    tipo: 'DNS',
    titulo: 'El dominio no resuelve (DNS)',
    causa: `${ctx.host} no se encuentra en el DNS: el dominio cambió,`
      + ' expiró o hay un problema temporal de DNS.',
    sugerencia: `Prueba "nslookup ${ctx.host}" y revisa el registro DNS`
      + ' del dominio.',
  }),
};

const inalcanzable = {
  aplica: (codigo) => codigo === 'EHOSTUNREACH' || codigo === 'ENETUNREACH',
  crear: (codigo, e, ctx) => ({
    tipo: 'INALCANZABLE',
    titulo: 'Servidor inalcanzable',
    causa: `No hay ruta de red hasta ${ctx.host}: el servidor está apagado`
      + ' o hay un problema de red.',
    sugerencia: 'Verifica en la consola de GCP que la máquina esté'
      + ' encendida.',
  }),
};

const ssl = {
  aplica: (codigo) => ERRORES_TLS.test(codigo),
  crear: (codigo, e, ctx) => ({
    tipo: 'SSL',
    titulo: 'Error de SSL / certificado',
    causa: `No se pudo establecer HTTPS con ${ctx.nombre}: certificado`
      + ' vencido o inválido, o la API tiene mal configurado SSL (carpeta'
      + ' cert/).',
    sugerencia: 'Revisa los certificados de la API y su fecha de'
      + ' vencimiento.',
  }),
};

const sinClasificar = {
  aplica: () => true,
  crear: (codigo, e, ctx) => ({
    titulo: `Error de red (${codigo})`,
    causa: `Falla de red no clasificada al conectar con ${ctx.nombre}.`,
    sugerencia: `Revisa los logs de la API y la conectividad con`
      + ` ${ctx.host}.`,
  }),
};

const REGLAS = [
  wsDetenido, puertoCerrado, colgada, sinConectar, cortada, dns,
  inalcanzable, ssl, sinClasificar,
];

function deRed(e, ctx) {
  const codigo = e.code || e.codigo || e.message || 'desconocido';
  const metodo = ctx.ws ? 'TCP' : 'GET';
  const ruta = ctx.ruta && !ctx.ws ? ctx.ruta : '';
  const fase = e.fase ? ` (${e.fase})` : '';
  const tecnico = `${metodo} ${donde(ctx)}${ruta} → ${codigo}${fase}`;
  return {
    tipo: codigo,
    tecnico,
    ...primeraRegla(REGLAS, codigo, e, ctx),
  };
}

module.exports = { deRed };
