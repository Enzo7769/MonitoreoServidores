// Qué revisar según la falla. Cada regla dice cuándo aplica y qué
// texto da; para un caso nuevo se agrega una regla a la lista.

// ---- Audio ----------------------------------------------------------

const REGLAS_AUDIO = [
  {
    aplica: (e) => /bloqueó el sonido|no permite hablar/.test(e),
    texto: () => 'El navegador no deja sonar sin que alguien toque la'
      + ' pantalla: abre el visor con el acceso directo de kiosco (Chrome'
      + ' con --autoplay-policy=no-user-gesture-required) o haz un clic en'
      + ' la pantalla.',
  },
  {
    aplica: (e, a) => /no avisó que terminó|por internet/.test(e)
      || / \[por internet\]/.test(a.voz || ''),
    texto: () => 'La voz usada funciona por internet y puede colgarse:'
      + ' instala en el equipo la voz Microsoft Sabina (Español México) y'
      + ' recarga el visor.',
  },
  {
    aplica: (e) => /archivo|red al bajar|no empezó/.test(e),
    texto: (a) => `Revisa que ${a.src || 'el archivo de audio'} responda`
      + ' desde la sucursal (servidor web y red). Si el visor quedó pegado'
      + ' en un número, recárgalo (F5).',
  },
  {
    aplica: (e) => /parlantes|salida de audio/.test(e),
    texto: () => 'Revisa los parlantes del equipo y que Windows tenga una'
      + ' salida de audio activa.',
  },
  {
    aplica: (e) => /no hay voz|no está disponible|sintetizador/.test(e),
    texto: () => 'Instala en el equipo la voz Microsoft Sabina (Español'
      + ' México) y recarga el visor.',
  },
  {
    aplica: () => true,
    texto: () => 'Abre la consola del navegador (F12) en esa pantalla para'
      + ' ver el detalle y recarga el visor.',
  },
];

function sugerenciaAudio(a) {
  const e = a.error || '';
  return REGLAS_AUDIO.find((r) => r.aplica(e, a)).texto(a);
}

// ---- Componentes de un equipo ---------------------------------------
// La app, el servicio de impresión, la impresora de Windows o la
// conexión a una API.

const noResponde = (c, sugerencia) =>
  ({ detalle: `${c.nombre} no responde`, causaExtra: '', sugerencia });

function causaRed(enServidor, puerto) {
  if (enServidor?.nivel === 'ok') {
    return ' Desde el monitor, en el servidor, esa API responde: el'
      + ' problema es la red entre este equipo y el servidor (o un'
      + ` firewall que no deja pasar el puerto ${puerto}).`;
  }
  if (enServidor?.nivel === 'error') {
    return ' El monitor también la ve caída en el servidor'
      + ` ${enServidor.servidor}.`;
  }
  return '';
}

const SUGERENCIAS_IMPRESORA = [
  [/papel/, 'Cambia el rollo de papel de la impresora.'],
  [/tapa/, 'Cierra bien la tapa de la impresora.'],
  [/atascad/, 'Revisa la impresora (papel atascado o apagada) y, si sigue'
    + ' igual, vacía la cola de impresión de Windows.'],
  [/instalada/, 'Revisa en Windows (Configuración > Impresoras) que la'
    + ' impresora esté instalada con el nombre del config.json del'
    + ' tótem.'],
];
const SUGERENCIA_IMPRESORA = 'Revisa que la impresora esté encendida, con'
  + ' el cable conectado y sin luces de error.';

const REGLAS_COMPONENTE = [
  {
    aplica: (c) => /^Red /.test(c.nombre),
    describir: (c, ubicarSocket) => {
      const enServidor = c.host ? ubicarSocket(c.host, c.puerto) : null;
      const apis =
        c.nombre.replace(/^Red → /, '').replace(/\s*\(.*\)$/, '');
      return {
        detalle: `Sin conexión con ${apis} (${c.host}:${c.puerto})`,
        causaExtra: causaRed(enServidor, c.puerto),
        sugerencia: 'Revisa la red del equipo y que el firewall del'
          + ` servidor permita el puerto ${c.puerto} desde la sucursal.`
          + ' Mientras no llegue, el tótem no puede mostrar trámites ni'
          + ' entregar tickets.',
      };
    },
  },
  {
    aplica: (c) => /^Impresora /.test(c.nombre),
    describir: (c) => {
      const e = c.error || '';
      const regla = SUGERENCIAS_IMPRESORA.find(([re]) => re.test(e));
      return {
        detalle: `${c.nombre}: ${e || 'con problemas'}`,
        causaExtra: '',
        sugerencia: regla ? regla[1] : SUGERENCIA_IMPRESORA,
      };
    },
  },
  {
    aplica: (c) => /^Tickets por enviar/.test(c.nombre),
    describir: (c) => ({
      detalle: `Sin conexión con el servidor: ${c.error}`,
      causaExtra: ' El tótem sigue entregando tickets (los emite el proxy'
        + ' local), pero el servidor no los conoce todavía: no aparecen en'
        + ' las UAC hasta que se envíen.',
      sugerencia: 'Revisa la red de la sucursal hacia el servidor. Los'
        + ' tickets pendientes se envían solos con el próximo ticket que'
        + ' se saque cuando vuelva la conexión.',
    }),
  },
  {
    aplica: (c) => /^Proxy local/.test(c.nombre),
    describir: (c) => noResponde(c, 'La UDT no puede pedir trámites ni'
      + ' sacar tickets sin el proxy: revisa en el equipo que proxyfila'
      + ' esté corriendo (puerto 3023).'),
  },
  {
    aplica: (c) => /^Lector de c[oó]digo/.test(c.nombre),
    describir: (c) => noResponde(c, 'Revisa en el equipo el servicio del'
      + ' lector de código de barras y que el lector esté conectado.'),
  },
  {
    aplica: (c) => /^Configuraci[oó]n/.test(c.nombre),
    describir: () => ({
      detalle: 'Tótem sin configurar',
      causaExtra: '',
      sugerencia: 'En el equipo, ejecuta el asistente de monitorApp'
        + ' (python main.py --setup); hasta entonces la aplicación no se'
        + ' abre.',
    }),
  },
  {
    aplica: (c) => /impresi[oó]n/i.test(c.nombre),
    describir: (c) => noResponde(c, 'Revisa en el equipo que el servicio'
      + ' de impresión esté corriendo (puerto 3005).'),
  },
  {
    aplica: (c) => /colgada/.test(c.error || ''),
    describir: (c) => ({
      detalle: `${c.nombre} colgada (no responde)`,
      causaExtra: '',
      sugerencia: 'La ventana de la aplicación está congelada: ciérrala y'
        + ' ábrela de nuevo (monitorApp la reabre sola si se cierra).',
    }),
  },
  {
    aplica: (c) => /dej[oó] de intentar/.test(c.error || ''),
    describir: (c) => ({
      detalle: `${c.nombre} no logra abrir`,
      causaExtra: '',
      sugerencia: 'monitorApp intentó abrirla varias veces sin éxito:'
        + ' revisa en el equipo la ruta de la aplicación (processes.json)'
        + ' y su log, y reinicia monitorApp.',
    }),
  },
  {
    aplica: () => true,
    describir: (c) => noResponde(c, 'Revisa en el equipo que la'
      + ' aplicación esté abierta; si se cerró, ábrela de nuevo.'),
  },
];

// { detalle, causaExtra, sugerencia } según qué parte del equipo falla.
function describirComponente(c, ubicarSocket) {
  return REGLAS_COMPONENTE.find((r) => r.aplica(c))
    .describir(c, ubicarSocket);
}

module.exports = { sugerenciaAudio, describirComponente };
