// Pantallas de demostración (servidor "demo"; no se guardan).

const MIN = 60e3;
const HORA = 3600e3;

function crearSocket(ahora) {
  return (puerto, nombre, ok, haceMs) => ({
    url: `https://demo.dts.lat:${puerto}`,
    host: 'demo.dts.lat',
    puerto,
    nombre,
    ok,
    desde: ahora - haceMs,
    caidas: ok ? 0 : 1,
    error: ok ? '' : 'websocket error',
  });
}

function crearBase(ahora) {
  return (id, tipo, ids, ip, extra) => ({
    id: `demo-${id}`,
    demo: true,
    tipo,
    ids,
    ip,
    servidor: 'demo',
    alias: '',
    nombre: '',
    pagina: `https://demo.dts.lat/${tipo}/`,
    ua: 'Chrome 131 (demo)',
    primeraVez: ahora - 9 * 86400e3,
    ultimoLatido: ahora - 20e3,
    abiertaDesde: ahora - 5 * HORA,
    cargas: 3,
    carga: { totalMs: 1800, ttfbMs: 120, domMs: 900 },
    memoriaMB: 140,
    bloqueoMaxMs: 40,
    errores: [],
    ocurrencias: [],
    cerrado: null,
    eventos: [{
      t: ahora - 5 * HORA,
      tipo: 'carga',
      detalle: 'Página cargada en 1.800 ms',
    }],
    ...extra,
  });
}

const SABINA = 'Microsoft Sabina - Spanish (Mexico)';
const HELENA = 'Microsoft Helena - Spanish (Spain) (es-ES)';
const AUDIOS = 'https://demo.dts.lat/audios/';
const ERROR_UAC = 'TypeError: Cannot read properties of undefined'
  + " (reading 'nombreTramite')";
const SIN_AUTOPLAY = 'el navegador bloqueó el sonido automático';

function demoPantallas(ahora) {
  const ws = crearSocket(ahora);
  const base = crearBase(ahora);
  const barra = (ok, hace) => ws(3029, 'wssAlimentaBarra :3029', ok, hace);
  const numero = (ok, hace) => ws(3002, 'WSNumeroAtencion :3002', ok, hace);
  const video = (ok, hace) => ws(3085, 'WebSocketVideo :3085', ok, hace);
  const encolador =
    (ok, hace) => ws(3027, 'WSEncolador :3027', ok, hace);
  return [
    base('visor-centro', 'visor', { idVisor: '12', idSector: '3' },
      '200.1.1.10', {
        alias: 'Visor sala de espera',
        voces: [`${SABINA} (es-MX)`, HELENA],
        audio: [
          {
            tipo: 'sonido',
            historial: [[ahora - 4 * MIN, 6, 0]],
            ultimoOk: ahora - 4 * MIN,
            src: AUDIOS,
          },
          {
            tipo: 'voz',
            historial: [[ahora - 4 * MIN, 6, 0]],
            ultimoOk: ahora - 4 * MIN,
            voz: SABINA,
          },
        ],
        sockets: [
          barra(true, 5 * HORA), numero(true, 5 * HORA), video(true, 5 * HORA),
        ],
      }),
    base('visor-box', 'visor', { idVisor: '14', idSector: '5' },
      '200.1.1.10', {
        sockets: [
          barra(true, 5 * HORA), numero(false, 7 * MIN), video(true, 5 * HORA),
        ],
        eventos: [{
          t: ahora - 7 * MIN,
          tipo: 'socket-caido',
          detalle: 'WSNumeroAtencion :3002 desconectado (transport close)',
        }],
      }),
    base('uac-modulo4', 'uac', { idEjecutivo: '88', modulo: '4' },
      '200.1.1.10', {
        sockets: [encolador(true, 2 * HORA), numero(true, 2 * HORA)],
        memoriaMB: 410,
        bloqueoMaxMs: 2600,
        errores: [{
          msg: ERROR_UAC,
          src: 'https://demo.dts.lat/uac/js/index.js',
          linea: 512,
          n: 37,
          primera: ahora - 40 * MIN,
          ultima: ahora - MIN,
        }],
        ocurrencias: [
          [ahora - 10 * MIN, 15], [ahora - 4 * MIN, 12], [ahora - MIN, 10],
        ],
      }),
    base('totem-1', 'totem', { idTotem: '2' }, '200.7.7.20', {
      ultimoLatido: ahora - 11 * MIN,
      sockets: [encolador(true, 3 * HORA)],
    }),
    base('visor-lebu', 'visor', { idVisor: '30', idSector: '1' },
      '190.5.5.5', {
        ultimoLatido: ahora - 6 * MIN,
        sockets: [numero(true, HORA)],
      }),
    base('visor-lebu-2', 'visor', { idVisor: '31', idSector: '2' },
      '190.5.5.5', {
        ultimoLatido: ahora - 6 * MIN,
        sockets: [numero(true, HORA)],
      }),
    base('visor-mudo', 'visor', { idVisor: '22', idSector: '4' },
      '200.3.3.3', {
        alias: 'Visor box dental',
        sockets: [barra(true, 2 * HORA), video(true, 2 * HORA)],
        voces: [HELENA, 'Google español (es-ES) [por internet]'],
        audio: [{
          tipo: 'sonido',
          historial: [[ahora - 9 * MIN, 0, 1]],
          ultimoFallo: ahora - 9 * MIN,
          error: SIN_AUTOPLAY,
          src: AUDIOS,
        }],
        eventos: [{
          t: ahora - 9 * MIN,
          tipo: 'audio-falla',
          detalle: `Sonido: ${SIN_AUTOPLAY}`,
        }],
      }),
    base('visor-cerrado', 'visor', { idVisor: '40', idSector: '1' },
      '200.9.9.9', {
        ultimoLatido: ahora - 90 * MIN,
        cerrado: ahora - 90 * MIN,
        sockets: [],
      }),
  ];
}

module.exports = { demoPantallas };
