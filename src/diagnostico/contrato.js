// La API respondió con el contrato de health (dts-health/1) diciendo
// que está "caido" o "degradado": el diagnóstico sale de lo que ella
// misma reporta.

const { donde, rutaTecnica, primeraRegla } = require('./comun');

const lista = (deps) =>
  deps.map(([n, d]) => `${n} (${d.detalle || d.estado})`).join(', ');

const mongoCaido = {
  aplica: (c) => c.mongo && c.mongo.estado === 'caido',
  crear: ({ ctx, mongo }) => ({
    tipo: 'MONGO',
    titulo: 'Base de datos no disponible',
    causa: `${ctx.nombre} informa que no tiene conexión con MongoDB`
      + ` (${mongo.detalle}). La API responde, pero no puede leer ni`
      + ' guardar datos.',
    sugerencia: 'Revisa que MongoDB esté arriba ("systemctl status mongod"'
      + ' o su contenedor) y la cadena de conexión del .env de la API;'
      + ' luego reinicia la API si no se reconecta sola.',
  }),
};

const mongoConectando = {
  aplica: (c) => c.mongo && c.mongo.estado === 'degradado',
  crear: ({ ctx, mongo }) => ({
    tipo: 'MONGO_CONECTANDO',
    titulo: 'Reconectando a MongoDB',
    causa: `${ctx.nombre} está intentando conectarse a MongoDB`
      + ` (${mongo.detalle}): acaba de arrancar o perdió la conexión hace`
      + ' poco.',
    sugerencia: 'Si dura más de un par de minutos, revisa MongoDB y la red'
      + ' entre la API y la base.',
  }),
};

const dependenciaCaida = {
  aplica: (c) => c.caidas.length > 0,
  crear: ({ ctx, caidas }) => ({
    tipo: 'DEPENDENCIA',
    titulo: `Dependencia caída: ${caidas.map(([n]) => n).join(', ')}`,
    causa: `${ctx.nombre} informa que no puede usar: ${lista(caidas)}.`,
    sugerencia: `Revisa esos servicios; ${ctx.nombre} depende de ellos.`,
  }),
};

const degradado = {
  aplica: () => true,
  crear: ({ ctx, degradadas }) => ({
    tipo: 'DEGRADADO',
    titulo: 'Funcionando con problemas',
    causa: `${ctx.nombre} responde, pero informa problemas en:`
      + ` ${lista(degradadas) || 'sus dependencias'}.`,
    sugerencia: `Revisa los logs de ${ctx.nombre}.`,
  }),
};

const REGLAS = [mongoCaido, mongoConectando, dependenciaCaida, degradado];

function deContrato(datos, codigo, ctx) {
  const deps = Object.entries(datos.dependencias || {});
  const detalleDeps = deps.map(([n, d]) => {
    const detalle = d.detalle ? ` (${d.detalle})` : '';
    return ` · ${n}: ${d.estado}${detalle}`;
  }).join('');
  const tecnico = `GET ${donde(ctx)}${rutaTecnica(ctx, '/health/detalle')}`
    + ` → HTTP ${codigo} · estado "${datos.estado}"${detalleDeps}`;
  const caso = {
    ctx,
    mongo: datos.dependencias?.mongo,
    caidas: deps.filter(([, d]) => d.estado === 'caido'),
    degradadas: deps.filter(([, d]) => d.estado === 'degradado'),
  };
  const { tipo, ...resto } = primeraRegla(REGLAS, caso);
  return { tipo, tecnico, ...resto };
}

module.exports = { deContrato };
