// Escanea los puertos del catálogo en cada servidor y guarda en
// servidores.json cuáles están abiertos. Esos pasan a ser los
// "esperados": si después se cierran, el monitor los marca como caídos.
//
// También detecta el APIGatewayFila (o el proxy) y qué servicios
// publica; esos servicios se revisan a través de él.
//
// Uso:
//   npm run descubrir                  -> todos los servidores
//   node src/descubrir.js torax fresia -> solo esos (por nombre o host)
//
// También se puede hacer desde la pestaña "Servidores" del monitor.

const { Config } = require('./config/config');
const { enParalelo } = require('./comun/utiles');
const {
  TIPOS, tipoDe, descubrirServidor,
} = require('./servidores/descubrimiento');

const ANCHO = 14;
const noResuelve = (e) =>
  (e.code === 'ENOTFOUND' ? 'no resuelve DNS' : e.message);

async function descubrir(srv) {
  let r;
  try {
    const { puertoGateway } = TIPOS[tipoDe(srv)];
    r = await descubrirServidor(srv.host, { puertoGateway });
  } catch (e) {
    console.log(`✗ ${srv.nombre.padEnd(ANCHO)} ${noResuelve(e)}`
      + ` (${srv.host}) — se deja como estaba`);
    return;
  }
  srv.puertos = r.puertos;
  if (r.gateway) srv.gateway = r.gateway;
  else delete srv.gateway;

  const marca = r.puertos.length ? '✓' : '✗';
  const lista = r.puertos.join(', ') || '(ninguno accesible)';
  console.log(`${marca} ${srv.nombre.padEnd(ANCHO)}`
    + ` ${r.puertos.length} puertos: ${lista}`);
  if (r.gateway) {
    console.log(`  ${''.padEnd(ANCHO)} gateway en :${r.gateway.puerto}`
      + ` con ${r.gateway.servicios.length} servicios`);
  }
}

async function main() {
  const config = Config.obtener();
  const archivo = config.leerArchivo();
  const filtro = process.argv.slice(2);
  const objetivo = archivo.servidores.filter((s) => filtro.length === 0
    || filtro.includes(s.nombre) || filtro.includes(s.host));

  await enParalelo(objetivo.map((srv) => () => descubrir(srv)), 4);

  config.guardar(archivo);
  console.log('\nGuardado en servidores.json');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
