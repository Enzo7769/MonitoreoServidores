// Estado de una pantalla y, si corresponde, el problema que genera
// incidente. Las reglas se revisan en orden y manda la primera que da
// un resultado; para vigilar algo nuevo se agrega una regla a la lista.

const { LIMITES, TIPOS_AUDIO } = require('./opciones');
const { enHorario, reloj, destinoDe } = require('./formato');
const { llamadasEn, fallidasEn, erroresEn } = require('./conteos');
const { sugerenciaAudio, describirComponente } = require('./sugerencias');

const MIN = 60e3;
const QUINCE_MIN = 15 * MIN;

// Datos de una pantalla que varias reglas necesitan; se calculan una
// sola vez y solo si alguna regla los pide.
class Caso {
  #memo = new Map();

  constructor(p, ahora, op, ctx) {
    Object.assign(this, { p, ahora, op, ctx, zona: op.zona });
  }

  #una(clave, calcular) {
    if (!this.#memo.has(clave)) this.#memo.set(clave, calcular());
    return this.#memo.get(clave);
  }

  hora(ts) {
    return reloj(ts, this.zona);
  }

  get fallidas15() {
    return this.#una('fallidas15',
      () => fallidasEn(this.p, QUINCE_MIN, this.ahora));
  }

  // Un mismo WebSocket puede estar abierto dos veces (p. ej. números y
  // citas): manda el peor.
  get socketsCaidos() {
    return this.#una('caidos', () => {
      const porDestino = new Map();
      for (const s of this.p.sockets || []) {
        const clave = s.host ? `${s.host}:${s.puerto}` : s.url;
        const previo = porDestino.get(clave);
        const peor = !previo || (previo.ok && !s.ok)
          || (!previo.ok && !s.ok && s.desde < previo.desde);
        if (peor) porDestino.set(clave, s);
      }
      return [...porDestino.values()].filter((s) => !s.ok);
    });
  }

  get ventanaAudio() {
    return this.op.audioMin * MIN;
  }

  get audios() {
    return this.p.audio || [];
  }

  get ventanaLlamadas() {
    return this.op.llamadasMin * MIN;
  }

  // Endpoints con varios fallos en la ventana.
  get llamadasMalas() {
    return this.#una('malas', () => (this.p.llamadas || [])
      .map((l) => ({ l, ...llamadasEn(l, this.ventanaLlamadas, this.ahora) }))
      .filter((x) => x.f >= this.op.fallosUmbral));
  }
}

// ---- Reglas ---------------------------------------------------------

function cerrada({ p, hora }) {
  if (!(p.cerrado && p.cerrado >= p.ultimoLatido)) return null;
  return { nivel: 'cerrada', detalle: `Cerrada a las ${hora(p.cerrado)}` };
}

function inactiva({ p, ahora }) {
  if (ahora - p.ultimoLatido <= LIMITES.inactivaMs) return null;
  return { nivel: 'inactiva', detalle: 'Sin reportes hace más de 12 h' };
}

const CAUSA_LATIDO = {
  totem: (h) => `El tótem dejó de reportar a las ${h} sin que la`
    + ' aplicación avisara que se cerraba: la app se cayó o se colgó, el'
    + ' equipo se apagó o la sucursal perdió internet.',
  otra: (h) => `La pantalla dejó de reportar a las ${h} sin cerrar la`
    + ' página: el equipo se apagó, el navegador se colgó o la sucursal'
    + ' perdió internet.',
};
const SUGERENCIA_LATIDO = {
  totem: 'Revisa que el equipo esté encendido y con red, y que la'
    + ' aplicación del tótem esté abierta; si está congelada, ciérrala y'
    + ' ábrela de nuevo.',
  otra: 'Revisa que el equipo esté encendido y con red; si lo está,'
    + ' recarga la página del navegador.',
};

function sinLatido(caso, { arranque }) {
  const { p, ahora, op } = caso;
  // Recién arrancado el monitor, las pantallas aún no alcanzan a mandar
  // su latido.
  const enGracia = !p.demo && ahora - arranque < (op.sinLatidoMin + 1) * MIN;
  if (ahora - p.ultimoLatido <= op.sinLatidoMin * MIN || enGracia) {
    return null;
  }
  const h = caso.hora(p.ultimoLatido);
  if (!enHorario(ahora, op.horario, caso.zona)) {
    return {
      nivel: 'inactiva',
      detalle: `Sin reportes desde las ${h} (fuera de horario)`,
    };
  }
  const tipo = p.tipo === 'totem' ? 'totem' : 'otra';
  return {
    nivel: 'error',
    problema: 'latido',
    detalle: `Sin reportes desde las ${h}`,
    causa: CAUSA_LATIDO[tipo](h),
    sugerencia: SUGERENCIA_LATIDO[tipo],
  };
}

// Componentes del equipo (la app de un tótem, su servicio de
// impresora…) que no responden.
function componenteCaido(caso) {
  const { p, ahora, op, ctx } = caso;
  const caidos = (p.componentes || [])
    .filter((c) => !c.ok && ahora - c.desde > op.socketMin * MIN);
  if (!caidos.length) return null;
  const c = caidos[0];
  const d = describirComponente(c, ctx.ubicarSocket);
  const h = caso.hora(c.desde);
  const lista = caidos
    .map((x) => `${x.nombre}${x.error ? ` (${x.error})` : ''}`).join('; ');
  return {
    nivel: 'error',
    problema: 'componente',
    componentes: caidos,
    detalle: `${d.detalle} desde las ${h}`,
    causa: `En el equipo, ${lista}, desde las ${h}. El equipo sigue`
      + ' encendido y reportando, pero esa parte no funciona.'
      + `${d.causaExtra}`,
    sugerencia: d.sugerencia,
  };
}

// Tótem: varias impresiones fallidas seguidas → los pacientes se quedan
// sin ticket.
function impresionFallida(caso) {
  const n = caso.fallidas15;
  if (n < caso.op.fallosUmbral) return null;
  return {
    nivel: 'error',
    problema: 'impresion',
    detalle: `${n} impresiones fallidas en 15 min`,
    causa: `La aplicación intentó imprimir y falló ${n} veces en los`
      + ' últimos 15 minutos: los pacientes sacan número pero no reciben el'
      + ' ticket en papel.',
    sugerencia: 'Revisa la impresora (papel, tapa, cable) y que el'
      + ' servicio de impresión (puerto 3005) esté corriendo.',
  };
}

function socketCaido(caso) {
  const { ahora, op, ctx } = caso;
  const largos = caso.socketsCaidos
    .filter((s) => ahora - s.desde > op.socketMin * MIN);
  if (!largos.length) return null;
  const s = largos[0];
  const enServidor = s.host ? ctx.ubicarSocket(s.host, s.puerto) : null;
  const nombres = largos.map((x) => x.nombre).join(', ');
  if (enServidor?.nivel === 'error') {
    return {
      nivel: 'error',
      porServidor: true,
      detalle: `${nombres}: caído en el servidor ${enServidor.servidor}`,
    };
  }
  const h = caso.hora(s.desde);
  const error = s.error ? ` (${s.error})` : '';
  const monitorOk = enServidor
    ? 'Desde el monitor ese WebSocket responde bien, así que el problema'
      + ' está entre la sucursal y el servidor (red, proxy o firewall) o en'
      + ' el navegador.'
    : '';
  return {
    nivel: 'error',
    problema: 'socket',
    destinos: largos,
    detalle: `Sin conexión con ${nombres} desde las ${h}`,
    causa: (`La pantalla sigue abierta y reportando, pero no logra`
      + ` conectarse a ${nombres} desde las ${h}${error}. ${monitorOk}`)
      .trim(),
    sugerencia: 'Recarga la página del visor. Si no se conecta, revisa la'
      + ' red de la sucursal y que el navegador llegue al puerto del'
      + ' WebSocket.',
  };
}

// La voz o el sonido fallaron y no han vuelto a sonar → el visor llama
// sin que nadie escuche.
function audioMudo(caso) {
  const { ahora } = caso;
  const mudos = caso.audios.filter((a) => a.tipo !== 'video'
    && a.ultimoFallo && ahora - a.ultimoFallo < caso.ventanaAudio
    && !(a.ultimoOk > a.ultimoFallo));
  if (!mudos.length) return null;
  const a = mudos[0];
  const que = a.tipo === 'voz' ? 'el anuncio por voz' : 'el sonido de llamado';
  const voz = a.tipo === 'voz' && a.voz ? ` Voz usada: ${a.voz}.` : '';
  const archivo =
    a.tipo === 'sonido' && a.src ? ` Archivo en ${a.src}.` : '';
  const otros = mudos.length > 1
    ? ` También falla: ${mudos.slice(1)
      .map((x) => TIPOS_AUDIO[x.tipo].toLowerCase()).join(', ')}.`
    : '';
  return {
    nivel: 'error',
    problema: 'audio',
    audio: a,
    detalle: `${TIPOS_AUDIO[a.tipo]} no suena: ${a.error}`,
    causa: `Desde las ${caso.hora(a.ultimoFallo)} ${que} falla (${a.error})`
      + ' y no ha vuelto a sonar: los pacientes ven el número pero no lo'
      + ` escuchan.${voz}${archivo}${otros}`,
    sugerencia: sugerenciaAudio(a),
  };
}

function sugerenciaLlamada(p, sinRespuesta) {
  if (!sinRespuesta) {
    return 'Revisa el log de esa API en el servidor: está respondiendo con'
      + ' error.';
  }
  const origen = destinoDe(p.pagina)
    ? new URL(p.pagina).origin
    : 'la URL del front';
  return 'Abre la consola del navegador (F12) en esa pantalla: si dice'
    + ` "blocked by CORS policy", agrega el origen de la página (${origen})`
    + ' a los permitidos de la API.';
}

// Un endpoint que falla una y otra vez sin ninguna llamada buena deja a
// la pantalla sin funcionar.
function llamadaMuerta(caso) {
  const { p, op, ctx } = caso;
  const muertas = caso.llamadasMalas.filter((x) => x.ok === 0);
  if (!muertas.length) return null;
  const { l, f } = muertas[0];
  const enServidor = l.host ? ctx.ubicarSocket(l.host, l.puerto) : null;
  const destino = `${l.nombre} ${l.ruta}`;
  if (enServidor?.nivel === 'error') {
    return {
      nivel: 'error',
      porServidor: true,
      detalle: `${destino}: caída en el servidor ${enServidor.servidor}`,
    };
  }
  const sinRespuesta = /^sin respuesta|^sin red/.test(l.error || '');
  const porQue = sinRespuesta
    ? ' El navegador no recibió respuesta: suele ser CORS (la API no'
      + ' acepta llamadas desde la dirección de esta página), un'
      + ' certificado SSL inválido o la red de la sucursal.'
    : '';
  const monitorOk = enServidor?.nivel === 'ok'
    ? ' Desde el monitor esa API responde, así que no está caída.'
    : '';
  const otras = muertas.length > 1
    ? ` También fallan: ${muertas.slice(1)
      .map((x) => `${x.l.nombre} ${x.l.ruta}`).join(', ')}.`
    : '';
  return {
    nivel: 'error',
    problema: 'api',
    destinos: muertas.map((x) => x.l),
    detalle: `No logra llamar a ${destino} (${l.error})`,
    causa: `En los últimos ${op.llamadasMin} min, ${f} llamadas a`
      + ` ${l.metodo} ${l.url} fallaron y ninguna salió bien (${l.error}).`
      + `${porQue}${monitorOk}${otras}`,
    sugerencia: sugerenciaLlamada(p, sinRespuesta),
  };
}

const tituloError = (msg) => msg.split(':')[0];

// Un error que la propia app marca como ERROR y se repite (lo informa un
// agente que lee su log): la app falla en algo concreto una y otra vez.
function errorRepetido(caso) {
  const { p, ahora, op } = caso;
  const repetidos = (p.errores || [])
    .filter((e) => e.nivel === 'error')
    .map((e) => ({
      e,
      n: (e.historial || [])
        .filter(([t]) => ahora - t < caso.ventanaLlamadas)
        .reduce((s, [, k]) => s + k, 0),
    }))
    .filter((x) => x.n >= op.fallosUmbral)
    .sort((a, b) => b.n - a.n);
  if (!repetidos.length) return null;
  const { e, n } = repetidos[0];
  const otros = repetidos.length > 1
    ? ` También se repiten: ${repetidos.slice(1, 4)
      .map((x) => `"${tituloError(x.e.msg)}" (${x.n})`).join(', ')}.`
    : '';
  const deRed = /timeout|sin respuesta|conexi/i.test(e.msg);
  return {
    nivel: 'error',
    problema: 'error-app',
    errorApp: e,
    detalle: `Error repetido (${n} en ${op.llamadasMin} min):`
      + ` ${tituloError(e.msg)}`,
    causa: `La aplicación registró ${n} veces en los últimos`
      + ` ${op.llamadasMin} min el error "${e.msg}" (último a las`
      + ` ${caso.hora(e.ultima)}).${otros}`,
    sugerencia: deRed
      ? 'La aplicación no recibe respuesta a tiempo: revisa la red del'
        + ' equipo y que la API que usa esa función responda desde la'
        + ' sucursal.'
      : 'Revisa el log de la aplicación en el equipo para ver el detalle'
        + ' completo (stack trace).',
  };
}

// Audio que falló pero después volvió a sonar, o un video que no se
// reproduce.
function audioIntermitente(caso) {
  const { ahora, op } = caso;
  const a = caso.audios.find((x) =>
    x.ultimoFallo && ahora - x.ultimoFallo < caso.ventanaAudio);
  if (!a) return null;
  const { ok, f } = llamadasEn(a, caso.ventanaAudio, ahora);
  const video = a.tipo === 'video';
  const nombre = TIPOS_AUDIO[a.tipo];
  return {
    nivel: 'aviso',
    problema: 'audio-parcial',
    audio: a,
    detalle: video
      ? `Video no se reproduce: ${a.error}`
      : `${nombre}: ${f} de ${ok + f} fallaron (${a.error})`,
    causa: video
      ? `El video no se pudo reproducir (${a.error})`
        + `${a.src ? ` desde ${a.src}` : ''}.`
      : `En los últimos ${op.audioMin} min ${nombre.toLowerCase()} falló`
        + ` ${f} de ${ok + f} veces (${a.error}), aunque después volvió a`
        + ' sonar.',
    sugerencia: sugerenciaAudio(a),
  };
}

function impresionParcial(caso) {
  const n = caso.fallidas15;
  if (n <= 0) return null;
  const fallidas = n === 1 ? 'impresión fallida' : 'impresiones fallidas';
  const tickets = n === 1 ? 'un ticket' : `${n} tickets`;
  return {
    nivel: 'aviso',
    problema: 'impresion-parcial',
    detalle: `${n} ${fallidas} en 15 min`,
    causa: `La aplicación no pudo imprimir ${tickets} en los últimos 15`
      + ' minutos.',
    sugerencia: 'Revisa la impresora (papel, tapa, cable); si se repite'
      + ' pasará a error.',
  };
}

// Tótem sin imprimir en horario de atención (solo si rum.horario está
// configurado: de noche es normal).
function sinTickets(caso) {
  const { p, ahora, op } = caso;
  if (!p.tickets || !op.horario) return null;
  if (!enHorario(ahora, op.horario, caso.zona)) return null;
  const desde = p.tickets.ultimo || p.primeraVez;
  if (ahora - desde <= op.ticketsSinMin * MIN) return null;
  return {
    nivel: 'aviso',
    problema: 'sin-tickets',
    detalle: p.tickets.ultimo
      ? `Sin imprimir tickets desde las ${caso.hora(p.tickets.ultimo)}`
      : 'Sin tickets impresos todavía',
    causa: 'En horario de atención, el tótem lleva más de'
      + ` ${op.ticketsSinMin} min sin imprimir un ticket`
      + ` (${p.tickets.hoy || 0} hoy). Puede ser poca gente, o que los`
      + ' pacientes no logren sacar número.',
    sugerencia: 'Revisa si hay pacientes esperando sin ticket y prueba'
      + ' sacar uno en el tótem.',
  };
}

function llamadaParcial(caso) {
  const malas = caso.llamadasMalas;
  if (!malas.length) return null;
  const { l, ok, f } = malas[0];
  return {
    nivel: 'aviso',
    problema: 'api-parcial',
    detalle: `${l.nombre} ${l.ruta}: ${f} de ${ok + f} llamadas fallan`,
    causa: `En los últimos ${caso.op.llamadasMin} min fallaron ${f} de`
      + ` ${ok + f} llamadas a ${l.metodo} ${l.url} (${l.error}).`,
    sugerencia: 'La API responde a veces: revisa su log y la red de la'
      + ' sucursal.',
  };
}

function muchosErrores(caso) {
  const { p, ahora, op } = caso;
  const n = erroresEn(p, QUINCE_MIN, ahora);
  if (n < op.erroresUmbral) return null;
  // Un agente que lee el log de una app (tótem) manda el nivel: no son
  // errores de JavaScript.
  const deApp = (p.errores || []).some((e) => e.nivel);
  const cuales = deApp ? 'errores de la aplicación' : 'errores de JavaScript';
  const quien = deApp ? 'La aplicación registró' : 'La página tuvo';
  return {
    nivel: 'aviso',
    problema: 'errores',
    deApp,
    detalle: `${n} ${cuales} en 15 min`,
    causa: `${quien} ${n} ${cuales} en los últimos 15 minutos. El más`
      + ` reciente: "${p.errores[0]?.msg || '—'}".`,
    sugerencia: deApp
      ? 'Abre el detalle para ver los errores agrupados. Si se repite el'
        + ' mismo error, el equipo no está pudiendo atender esa función.'
      : 'Abre el detalle de la pantalla para ver los errores agrupados;'
        + ' suele ser un cambio reciente del front o un dato inesperado de'
        + ' una API.',
  };
}

function reconectando(caso) {
  const caidos = caso.socketsCaidos;
  if (!caidos.length) return null;
  const nombres = caidos.map((x) => x.nombre).join(', ');
  return { nivel: 'aviso', detalle: `Reconectando ${nombres}…` };
}

const conectada = () => ({ nivel: 'ok', detalle: 'Conectada' });

const REGLAS = [
  cerrada, inactiva, sinLatido, componenteCaido, impresionFallida,
  socketCaido, audioMudo, llamadaMuerta, errorRepetido, audioIntermitente,
  impresionParcial, sinTickets, llamadaParcial, muchosErrores,
  reconectando, conectada,
];

// ctx: { ubicarSocket(host, puerto), arranque }
function evaluar(p, ahora, op, ctx) {
  const caso = new Caso(p, ahora, op, ctx);
  caso.hora = caso.hora.bind(caso);
  for (const regla of REGLAS) {
    const r = regla(caso, ctx);
    if (r) return r;
  }
  return null;
}

module.exports = { evaluar };
