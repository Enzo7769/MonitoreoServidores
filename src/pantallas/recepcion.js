// Cómo se incorpora cada parte de un mensaje de rum.js (o de un agente)
// al estado de la pantalla.
//
// ctx: { ubicarSocket(host, puerto), anotar(p, t, tipo, detalle) }

const { LIMITES, TIPOS_AUDIO, CLAVE_VALIDA } = require('./opciones');
const { texto, entero, destinoDe } = require('./formato');
const { HORA, ultimaHora } = require('./conteos');

const ANIO_MS = 365 * 86400e3;
const DIEZ_MIN = 10 * 60e3;

// Nombre legible del destino: el que conoce el monitor o "host:puerto".
function nombreDestino(destino, url, ctx) {
  const ubicado = destino && ctx.ubicarSocket(destino.host, destino.puerto);
  if (ubicado?.nombre) return ubicado.nombre;
  return destino ? `${destino.host}:${destino.puerto}` : url;
}

function leerIds(ids) {
  const r = {};
  if (!ids || typeof ids !== 'object') return r;
  for (const [k, v] of Object.entries(ids).slice(0, 8)) {
    if (CLAVE_VALIDA.test(k) && texto(v, 80)) r[k] = texto(v, 80);
  }
  return r;
}

function leerSockets(lista, previos, ahora, ctx) {
  return lista.slice(0, 10).map((s) => {
    const url = texto(s?.u, 200);
    const destino = destinoDe(url);
    const previo = previos.find((x) => x.url === url);
    return {
      url,
      host: destino?.host || '',
      puerto: destino?.puerto || null,
      nombre: nombreDestino(destino, url, ctx),
      ok: s?.ok === true,
      desde: ahora - (entero(s?.h, ANIO_MS) ?? 0),
      caidas: entero(s?.c, 1e6) ?? previo?.caidas ?? 0,
      error: texto(s?.e, 200),
    };
  });
}

function nuevaLlamada(clave, metodo, url, ctx) {
  const destino = destinoDe(url);
  let ruta = url;
  try {
    ruta = new URL(url).pathname;
  } catch {
    // no es una URL completa: se muestra tal cual
  }
  return {
    clave,
    metodo,
    url,
    ruta,
    host: destino?.host || '',
    puerto: destino?.puerto || null,
    nombre: nombreDestino(destino, url, ctx),
    historial: [],
  };
}

const ultimaActividad = (l) => Math.max(l.ultimoOk || 0, l.ultimoFallo || 0);

// ll: [{ m, u, ok, f, e }] = llamadas de cada endpoint desde el envío
// anterior.
function registrarLlamadas(p, ll, ahora, ctx) {
  p.llamadas = p.llamadas || [];
  for (const x of ll.slice(0, 15)) {
    const url = texto(x?.u, 200);
    const ok = entero(x?.ok, 1e5) || 0;
    const f = entero(x?.f, 1e5) || 0;
    if (!url || (!ok && !f)) continue;
    const metodo = texto(x?.m, 10).toUpperCase() || 'GET';
    const clave = `${metodo} ${url}`;
    let l = p.llamadas.find((y) => y.clave === clave);
    if (!l) {
      l = nuevaLlamada(clave, metodo, url, ctx);
      p.llamadas.push(l);
    }
    l.historial = [...ultimaHora(l.historial, ahora), [ahora, ok, f]];
    if (ok) l.ultimoOk = ahora;
    if (f) {
      const nuevo = !l.ultimoFallo || ahora - l.ultimoFallo > DIEZ_MIN;
      l.ultimoFallo = ahora;
      l.error = texto(x?.e, 120) || 'sin respuesta';
      if (nuevo) {
        ctx.anotar(p, ahora, 'llamada-falla',
          `${metodo} ${l.nombre} ${l.ruta}: ${l.error}`);
      }
    }
  }
  p.llamadas = p.llamadas
    .sort((a, b) => ultimaActividad(b) - ultimaActividad(a))
    .slice(0, LIMITES.llamadas);
}

// au: [{ t: 'voz'|'sonido'|'video', ok, f, e, src, voz }] = desde el
// envío anterior.
function registrarAudio(p, au, ahora, ctx) {
  p.audio = p.audio || [];
  for (const x of au.slice(0, 5)) {
    const tipo = TIPOS_AUDIO[x?.t] ? x.t : null;
    const ok = entero(x?.ok, 1e4) || 0;
    const f = entero(x?.f, 1e4) || 0;
    if (!tipo || (!ok && !f)) continue;
    let a = p.audio.find((y) => y.tipo === tipo);
    if (!a) {
      a = { tipo, historial: [] };
      p.audio.push(a);
    }
    a.historial = [...ultimaHora(a.historial, ahora), [ahora, ok, f]];
    if (texto(x?.src, 200)) a.src = texto(x.src, 200);
    if (texto(x?.voz, 100)) a.voz = texto(x.voz, 100);
    if (ok) a.ultimoOk = ahora;
    if (f) {
      const error = texto(x?.e, 120) || 'no se pudo reproducir';
      const avisar = !a.ultimoFallo || a.error !== error
        || ahora - a.ultimoFallo > DIEZ_MIN;
      if (avisar) {
        ctx.anotar(p, ahora, 'audio-falla', `${TIPOS_AUDIO[tipo]}: ${error}`);
      }
      a.ultimoFallo = ahora;
      a.error = error;
    }
  }
}

// e: { m, src, l, n, nv?, h? }. nv = nivel que le puso la propia app
// ('error' | 'warning'; lo mandan los agentes que leen el log de una
// app). h = hace cuántos ms ocurrió (al releer un log).
function registrarError(p, e, ahora, ctx) {
  const msg = texto(e.m, 300) || 'Error sin mensaje';
  const src = texto(e.src, 200);
  const linea = entero(e.l, 1e7);
  const n = Math.max(1, entero(e.n, 1e4) || 1);
  const nivel = e.nv === 'error' || e.nv === 'warning' ? e.nv : null;
  const t = ahora - Math.min(entero(e.h, HORA) || 0, HORA);
  const clave = `${msg}|${src}|${linea}`;
  let err = p.errores.find((x) => x.clave === clave);
  if (!err) {
    err = { clave, msg, src, linea, nivel, n: 0, primera: t, historial: [] };
    p.errores.push(err);
    ctx.anotar(p, t, 'error', msg);
  }
  err.n += n;
  err.ultima = Math.max(err.ultima || 0, t);
  err.historial = [...ultimaHora(err.historial, ahora), [t, n]];
  p.errores = p.errores
    .sort((a, b) => b.ultima - a.ultima)
    .slice(0, LIMITES.errores);
  p.ocurrencias = [...ultimaHora(p.ocurrencias, ahora), [t, n]];
}

// co: [{ n, ok, h, e, u? }] = partes de un equipo que no son WebSockets
// (la app, el servicio de impresora…). u = URL del destino cuando el
// componente es la conexión a una API ("Red → …").
function leerComponentes(lista, ahora) {
  return lista.slice(0, 12).map((c) => {
    const url = texto(c?.u, 200);
    const destino = url ? destinoDe(url) : null;
    return {
      nombre: texto(c?.n, 120) || 'Componente',
      ok: c?.ok === true,
      desde: ahora - (entero(c?.h, ANIO_MS) ?? 0),
      error: texto(c?.e, 200),
      ...(destino ? { host: destino.host, puerto: destino.puerto } : {}),
    };
  });
}

// Reemplaza los componentes y anota los que cambiaron de estado.
function registrarComponentes(p, co, ahora, ctx) {
  const antes = new Map((p.componentes || []).map((c) => [c.nombre, c.ok]));
  p.componentes = leerComponentes(co, ahora);
  for (const c of p.componentes) {
    if (!antes.has(c.nombre) || antes.get(c.nombre) === c.ok) continue;
    const error = c.error ? ` (${c.error})` : '';
    const detalle = c.ok
      ? `${c.nombre} responde de nuevo`
      : `${c.nombre} no responde${error}`;
    ctx.anotar(p, ahora, c.ok ? 'socket-ok' : 'socket-caido', detalle);
  }
}

// tk: { hoy, h, f } = tickets impresos hoy, hace cuánto el último y
// fallidas desde el envío anterior.
function registrarTickets(p, tk, ahora, ctx) {
  const t = p.tickets || { historialFallidas: [] };
  t.hoy = entero(tk.hoy, 1e6) ?? t.hoy ?? 0;
  // h = null: todavía no se imprime ningún ticket (entero(null) daría 0
  // = "recién").
  const h = tk.h == null ? null : entero(tk.h, 30 * 86400e3);
  if (h != null) t.ultimo = ahora - h;
  const f = entero(tk.f, 1e4) || 0;
  t.historialFallidas = [
    ...ultimaHora(t.historialFallidas, ahora),
    ...(f ? [[ahora, f]] : []),
  ];
  if (f) {
    const cuantas = f === 1 ? 'impresión fallida' : 'impresiones fallidas';
    ctx.anotar(p, ahora, 'llamada-falla', `${f} ${cuantas}`);
  }
  p.tickets = t;
}

module.exports = {
  leerIds,
  leerSockets,
  registrarLlamadas,
  registrarAudio,
  registrarError,
  registrarComponentes,
  registrarTickets,
};
