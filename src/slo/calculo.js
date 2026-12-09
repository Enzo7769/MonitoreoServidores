// SLO y presupuesto de error ("error budget"), al estilo del libro de
// SRE de Google.
//
// - SLO: objetivo de disponibilidad por API (ej. 99,5 %) en una ventana
//   (mes calendario).
// - Presupuesto de error: la caída permitida por ese objetivo. Con
//   99,5 % en un mes de 30 días son 3 h 36 min. Cada falla lo gasta.
// - Burn rate: a qué velocidad se gasta. 1 = justo se agota al final de
//   la ventana; 14,4 = se agotaría en ~2 días. Se mide en ventanas de
//   1 h, 6 h y 3 días.
//
// Las revisiones guardadas en MongoDB son muestras cada ~15 min. Cada
// muestra "pesa" el tiempo hasta la siguiente (con tope de 2
// intervalos, para no inventar datos si el monitor estuvo apagado).
// "s" (sin acceso) y "m" (mantención) no cuentan: no son ni tiempo
// bueno ni malo.

const HORA = 3600e3;
const DIA = 24 * HORA;

// Umbrales de burn rate (adaptados de las alertas multiventana de Google
// a muestras de 15 min).
const UMBRALES = Object.freeze({
  critica: {
    ventana: 1 * HORA,
    burn: 14.4,
    texto: 'Se gasta muy rápido: a este ritmo se agota en ~2 días',
  },
  alta: {
    ventana: 6 * HORA,
    burn: 6,
    texto: 'Se gasta rápido: a este ritmo se agota en ~5 días',
  },
  lenta: {
    ventana: 3 * DIA,
    burn: 1,
    texto: 'A este ritmo se agota antes de que termine el mes',
  },
});

const noCuenta = (nivel) => nivel === 's' || nivel === 'm';
const servidorDe = (k) => k.slice(0, k.indexOf('|'));

const nuevo = () => ({ observado: 0, malo: 0 });
function acumular(a, dur, malo) {
  a.observado += dur;
  if (malo) a.malo += dur;
}
const fraccionMala = (a) => (a.observado ? a.malo / a.observado : 0);

// Revisiones en que fallaron a la vez la mayoría de los servidores (60 %
// o más, al menos 3) y una parte importante de todas las APIs (20 % o
// más): que máquinas distintas caigan juntas es casi imposible, así que
// lo probable es que fallara la red del propio monitor. No se cobran al
// presupuesto de ninguna API (quedan como "sin datos").
function falloDelMonitor(c) {
  const vigentes = Object.entries(c.d).filter(([, [n]]) => !noCuenta(n));
  const malas = vigentes.filter(([, [n]]) => n === 'e');
  const totales = new Set(vigentes.map(([k]) => servidorDe(k))).size;
  const conFalla = new Set(malas.map(([k]) => servidorDe(k))).size;
  const excluir = vigentes.length >= 10 && conFalla >= 3
    && conFalla / totales >= 0.6 && malas.length / vigentes.length >= 0.2;
  if (!excluir) return null;
  return {
    t: c.t,
    caidas: malas.length,
    total: vigentes.length,
    servidores: conFalla,
    deServidores: totales,
  };
}

function separarCiclos(ciclos, ventana) {
  const excluidos = [];
  const dentro = ciclos.filter((c) => {
    if (c.t < ventana.desde || c.t >= ventana.hasta) return false;
    const excluido = falloDelMonitor(c);
    if (excluido) excluidos.push(excluido);
    return !excluido;
  });
  return { dentro, excluidos };
}

const nuevaApi = () => ({
  total: nuevo(),
  h1: nuevo(),
  h6: nuevo(),
  d3: nuevo(),
  dias: new Map(),
  ultimoMalo: false,
});

function acumularMuestra(a, { dur, malo, edad, dia }) {
  acumular(a.total, dur, malo);
  if (edad <= UMBRALES.critica.ventana) acumular(a.h1, dur, malo);
  if (edad <= UMBRALES.alta.ventana) acumular(a.h6, dur, malo);
  if (edad <= UMBRALES.lenta.ventana) acumular(a.d3, dur, malo);
  if (!a.dias.has(dia)) a.dias.set(dia, nuevo());
  acumular(a.dias.get(dia), dur, malo);
  a.ultimoMalo = malo;
}

// clave "servidor|id" -> tiempos observados y malos.
function acumularApis(dentro, ventana, finMedicion, intervaloMs) {
  const apis = new Map();
  const tope = 2 * intervaloMs;
  dentro.forEach((c, i) => {
    const siguiente = i + 1 < dentro.length
      ? dentro[i + 1].t
      : Math.min(finMedicion, c.t + intervaloMs);
    const dur = Math.max(0, Math.min(siguiente - c.t, tope));
    if (!dur) return;
    const dia = Math.floor((c.t - ventana.desde) / DIA);
    const edad = finMedicion - c.t;
    for (const [clave, [nivel]] of Object.entries(c.d)) {
      if (noCuenta(nivel)) continue;
      if (!apis.has(clave)) apis.set(clave, nuevaApi());
      acumularMuestra(apis.get(clave), {
        dur, malo: nivel === 'e', edad, dia,
      });
    }
  });
  return apis;
}

function alertaDe({ consumidoMs, permitidoMs, burnRate, a, proyeccionPct }) {
  if (consumidoMs >= permitidoMs && permitidoMs > 0) return 'agotado';
  if (burnRate.h1 >= UMBRALES.critica.burn && a.ultimoMalo) {
    return 'critica';
  }
  if (burnRate.h6 >= UMBRALES.alta.burn && burnRate.h1 >= 1) return 'alta';
  const proyectaPasarse = proyeccionPct != null && proyeccionPct > 100;
  if (burnRate.d3 >= UMBRALES.lenta.burn && proyectaPasarse) return 'lenta';
  return null;
}

function estadoDe(alerta) {
  if (alerta === 'agotado') return 'agotado';
  return alerta ? 'riesgo' : 'ok';
}

function filaApi(clave, a, { duracionVentana, objetivoDe, nombreDe }) {
  const corte = clave.indexOf('|');
  const servidor = clave.slice(0, corte);
  const id = clave.slice(corte + 1);
  const objetivo = objetivoDe(servidor, id);
  const permitidoFraccion = 1 - objetivo / 100;
  const permitidoMs = permitidoFraccion * duracionVentana;
  const consumidoMs = a.total.malo;
  const burn = (acc) =>
    (permitidoFraccion > 0 ? fraccionMala(acc) / permitidoFraccion : 0);
  const burnRate = { h1: burn(a.h1), h6: burn(a.h6), d3: burn(a.d3) };
  const consumidoPct = permitidoMs ? (consumidoMs / permitidoMs) * 100 : 0;
  // Proyección a fin de mes al ritmo de lo que va (con al menos 1 día).
  const proyeccionPct = a.total.observado >= DIA
    ? (fraccionMala(a.total) * duracionVentana / permitidoMs) * 100
    : null;
  const alerta =
    alertaDe({ consumidoMs, permitidoMs, burnRate, a, proyeccionPct });
  return {
    servidor,
    id,
    nombre: nombreDe(servidor, id),
    objetivo,
    disponibilidad: a.total.observado
      ? (1 - fraccionMala(a.total)) * 100
      : null,
    permitidoMs,
    consumidoMs,
    restanteMs: permitidoMs - consumidoMs,
    consumidoPct,
    proyeccionPct,
    burnRate,
    alerta,
    estado: estadoDe(alerta),
    observadoMs: a.total.observado,
    diario: [...a.dias].sort((x, y) => x[0] - y[0])
      .map(([dia, d]) => ({ dia, maloMs: d.malo, observadoMs: d.observado })),
  };
}

// Resumen por servidor (tiempo ponderado de todas sus APIs).
function resumenServidores(filas) {
  const porServidor = new Map();
  for (const f of filas) {
    if (!porServidor.has(f.servidor)) {
      porServidor.set(f.servidor, {
        servidor: f.servidor,
        observadoMs: 0,
        maloMs: 0,
        apis: 0,
        enRiesgo: 0,
        agotadas: 0,
      });
    }
    const s = porServidor.get(f.servidor);
    s.observadoMs += f.observadoMs;
    s.maloMs += f.consumidoMs;
    s.apis++;
    if (f.estado === 'riesgo') s.enRiesgo++;
    if (f.estado === 'agotado') s.agotadas++;
  }
  return [...porServidor.values()].map((s) => ({
    ...s,
    disponibilidad: s.observadoMs
      ? (1 - s.maloMs / s.observadoMs) * 100
      : null,
  }));
}

const ORDEN_ESTADO = { agotado: 0, riesgo: 1, ok: 2 };
const porGravedad = (a, b) => ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado]
  || b.consumidoPct - a.consumidoPct
  || a.servidor.localeCompare(b.servidor);

const umbralesPublicos = () => Object.fromEntries(
  Object.entries(UMBRALES).map(([k, u]) => [k, {
    burn: u.burn, ventanaHoras: u.ventana / HORA, texto: u.texto,
  }]),
);

// ciclos: [{ t, d: { "servidor|id": [nivel, ms, tipo?] } }] ordenados.
// opciones: { ventana: {desde, hasta}, ahora, intervaloMs,
//   objetivoDe(srv, id), nombreDe(srv, id) }
function calcular(ciclos, opciones) {
  const { ventana, ahora = Date.now(), intervaloMs } = opciones;
  const finMedicion = Math.min(ahora, ventana.hasta);
  const duracionVentana = ventana.hasta - ventana.desde;
  const transcurrido = Math.max(0, finMedicion - ventana.desde);
  const { dentro, excluidos } = separarCiclos(ciclos, ventana);
  const apis = acumularApis(dentro, ventana, finMedicion, intervaloMs);
  const filas = [...apis].map(([clave, a]) =>
    filaApi(clave, a, { ...opciones, duracionVentana }));
  const medido = dentro.length ? finMedicion - dentro[0].t : 0;

  return {
    ventana: {
      ...ventana,
      transcurridoPct: (transcurrido / duracionVentana) * 100,
      quedanMs: Math.max(0, ventana.hasta - finMedicion),
    },
    datosDesde: dentro[0]?.t ?? null,
    ciclosExcluidos: excluidos,
    coberturaPct: transcurrido
      ? Math.min(100, (medido / transcurrido) * 100)
      : 0,
    umbrales: umbralesPublicos(),
    apis: filas.sort(porGravedad),
    servidores: resumenServidores(filas),
  };
}

module.exports = { calcular, UMBRALES };
