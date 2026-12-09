// Monitoreo desde los navegadores (RUM): visores, UAC y tótems reportan
// al monitor.
//
// Cada front carga public/rum.js, que manda a POST /api/beacon:
//   'hola'    al cargar la página (tiempos de carga)
//   'latido'  cada 60 s (estado de cada WebSocket, memoria, bloqueos)
//   'socket'  cuando un WebSocket se conecta o se corta
//   'error'   errores de JavaScript y console.error (agrupados)
//   'llamada' cuando una llamada a una API falla (a lo más 1 cada 10 s
//             por endpoint)
//   'audio'   cuando falla la voz, un sonido o un video (a lo más 1
//             cada 10 s por tipo)
//   'adios'   al cerrar la página
// Todos los mensajes traen el estado de los WebSockets y las llamadas a
// APIs desde el envío anterior.
//
// Esta clase guarda el último estado de cada pantalla (en memoria y en
// MongoDB, colección "pantallas"), los eventos (colección
// "pantallas_eventos", con TTL) y arma los grupos de falla que se
// entregan a incidentes.js.

const {
  LIMITES, TIPOS_MENSAJE, ID_VALIDO, POR_DEFECTO,
} = require('./opciones');
const { texto, entero, nombreTipo, destinoDe } = require('./formato');
const recepcion = require('./recepcion');
const { evaluar } = require('./evaluacion');
const { gruposDe } = require('./grupos');
const { vistaPantalla } = require('./vista');
const { demoPantallas } = require('./demo-pantallas');

const MIN = 60e3;
const ANIO_MS = 365 * 86400e3;

const nuevaPantalla = (id, ahora) => ({
  id,
  primeraVez: ahora,
  alias: '',
  eventos: [],
  errores: [],
  ocurrencias: [],
  sockets: [],
  llamadas: [],
  componentes: [],
});

class Pantallas {
  // opciones(): config "rum" de servidores.json + zona y demo.
  // ubicarSocket(host, puerto) -> { servidor, nombre, nivel } | null
  //   (estado del WebSocket visto desde el monitor)
  // ubicarHost(host) -> nombre del servidor | null
  constructor({ almacen, opciones, ubicarSocket, ubicarHost }) {
    this.almacen = almacen;
    this.opcionesBase = opciones;
    this.ubicarSocket = ubicarSocket;
    this.ubicarHost = ubicarHost;
    this.mapa = new Map(); // id -> pantalla
    this.sucias = new Set(); // ids con cambios sin guardar en MongoDB
    this.eventosPendientes = [];
    this.cupos = new Map(); // ip|id -> { minuto, n }
    this.arranque = Date.now();
    // Lo que necesitan recepcion.js y evaluacion.js.
    this.ctx = {
      ubicarSocket: (host, puerto) => this.ubicarSocket(host, puerto),
      anotar: (p, t, tipo, detalle) => this.anotar(p, t, tipo, detalle),
      arranque: this.arranque,
    };
  }

  opciones() {
    const base = this.opcionesBase();
    return {
      ...POR_DEFECTO, ...(base.rum || {}), zona: base.zona, demo: base.demo,
    };
  }

  async cargar() {
    for (const p of await this.almacen.leerPantallas().catch(() => [])) {
      if (!this.mapa.has(p.id)) this.mapa.set(p.id, p);
    }
  }

  // ---- Recepción ----------------------------------------------------

  cupoAgotado(clave, limite, ahora) {
    const minuto = Math.floor(ahora / MIN);
    const c = this.cupos.get(clave);
    if (!c || c.minuto !== minuto) {
      this.cupos.set(clave, { minuto, n: 1 });
      return false;
    }
    c.n += 1;
    return c.n > limite;
  }

  // Valida el mensaje. Devuelve { mensaje } o { codigo } HTTP de rechazo.
  #validar(cuerpo, ip, ahora) {
    if (!cuerpo || cuerpo.length > LIMITES.cuerpo) return { codigo: 413 };
    if (this.cupoAgotado(`ip:${ip}`, LIMITES.cupoIpMinuto, ahora)) {
      return { codigo: 429 };
    }
    let m;
    try {
      m = JSON.parse(cuerpo);
    } catch {
      return { codigo: 400 };
    }
    const valido = m && typeof m === 'object' && TIPOS_MENSAJE.has(m.k)
      && ID_VALIDO.test(String(m.id || ''));
    if (!valido) return { codigo: 400 };
    const { token } = this.opciones();
    if (token && m.token !== token) return { codigo: 403 };
    const cupo = LIMITES.cupoPantallaMinuto;
    if (this.cupoAgotado(`id:${m.id}`, cupo, ahora)) return { codigo: 429 };
    return { mensaje: m };
  }

  // Devuelve el código HTTP de la respuesta (204 si se aceptó).
  recibir(cuerpo, { ip, ahora = Date.now() }) {
    const { mensaje: m, codigo } = this.#validar(cuerpo, ip, ahora);
    if (codigo) return codigo;

    let p = this.mapa.get(m.id);
    if (!p) {
      if (this.mapa.size >= LIMITES.pantallas) return 507;
      p = nuevaPantalla(m.id, ahora);
      this.mapa.set(m.id, p);
      this.anotar(p, ahora, 'nueva', 'Primera vez que reporta');
    }
    this.#actualizar(p, m, ip, ahora);
    ACCIONES[m.k]?.(this, p, m, ahora);
    this.sucias.add(p.id);
    return 204;
  }

  // Lo que viene en todos los mensajes.
  #actualizar(p, m, ip, ahora) {
    p.tipo = texto(m.tipo, 20).toLowerCase() || 'front';
    p.nombre = texto(m.nombre, 80);
    p.ids = recepcion.leerIds(m.ids);
    p.pagina = texto(m.pagina, 200);
    p.ip = texto(ip, 60);
    p.ua = texto(m.ua, 160) || p.ua || '';
    p.ultimoLatido = ahora;
    if (m.k !== 'adios') p.cerrado = null;
    if (Array.isArray(m.s)) {
      p.sockets = recepcion.leerSockets(m.s, p.sockets, ahora, this.ctx);
    }
    if (Array.isArray(m.ll)) {
      recepcion.registrarLlamadas(p, m.ll, ahora, this.ctx);
    }
    if (Array.isArray(m.au)) {
      recepcion.registrarAudio(p, m.au, ahora, this.ctx);
    }
    if (m.tk && typeof m.tk === 'object') {
      recepcion.registrarTickets(p, m.tk, ahora, this.ctx);
    }
    if (Array.isArray(m.co)) {
      recepcion.registrarComponentes(p, m.co, ahora, this.ctx);
    }
    if (Array.isArray(m.vs) && m.vs.length) {
      p.voces = m.vs.slice(0, 20).map((v) => texto(v, 100)).filter(Boolean);
    }
    if (m.mem != null) p.memoriaMB = entero(m.mem, 1e6);
    if (m.lag != null) p.bloqueoMaxMs = entero(m.lag, 3600e3);
    if (m.abierta != null) {
      p.abiertaDesde = ahora - (entero(m.abierta, ANIO_MS) || 0);
    }
    p.servidor = this.servidorDe(p);
  }

  anotar(p, t, tipo, detalle) {
    p.eventos = [...(p.eventos || []), { t, tipo, detalle }]
      .slice(-LIMITES.eventos);
    if (this.eventosPendientes.length < LIMITES.eventosPendientes) {
      this.eventosPendientes.push({
        t, pantalla: p.id, servidor: p.servidor || null, tipo, detalle,
      });
    }
  }

  servidorDe(p) {
    for (const s of [...(p.sockets || []), ...(p.llamadas || [])]) {
      const srv = s.host && this.ubicarHost(s.host);
      if (srv) return srv;
    }
    const pagina = destinoDe(p.pagina);
    return (pagina && this.ubicarHost(pagina.host)) || null;
  }

  // ---- Estado -------------------------------------------------------

  nombreDe(p) {
    if (p.alias) return p.alias;
    if (p.nombre) return p.nombre;
    const ids = Object.entries(p.ids || {}).filter(([k]) => !/^ip/i.test(k));
    const sufijo = ids.length
      ? ids.map(([, v]) => v).join(' · ')
      : p.id.slice(0, 6);
    return `${nombreTipo(p.tipo)} ${sufijo}`;
  }

  evaluar(p, ahora, op) {
    return evaluar(p, ahora, op, this.ctx);
  }

  todas(ahora) {
    const op = this.opciones();
    const reales = [...this.mapa.values()];
    const lista = op.demo ? [...reales, ...demoPantallas(ahora)] : reales;
    return { op, lista };
  }

  // Para la pestaña "Pantallas".
  lista(ahora = Date.now()) {
    const { op, lista } = this.todas(ahora);
    return lista.map((p) => vistaPantalla(p, this.evaluar(p, ahora, op), {
      nombre: this.nombreDe(p), op, ahora,
    }));
  }

  // Grupos de falla para incidentes.js (clave -> grupo).
  grupos(ahora = Date.now()) {
    const { op, lista } = this.todas(ahora);
    const evaluadas =
      lista.map((p) => ({ p, est: this.evaluar(p, ahora, op) }));
    return gruposDe(evaluadas, (p) => this.nombreDe(p), this.ctx.ubicarSocket);
  }

  // ---- Administración y guardado ------------------------------------

  renombrar(id, alias) {
    const p = this.mapa.get(id);
    if (!p) return false;
    p.alias = texto(alias, 80);
    this.sucias.add(id);
    return true;
  }

  async olvidar(id) {
    if (!this.mapa.delete(id)) return false;
    this.sucias.delete(id);
    await this.almacen.borrarPantallas([id]).catch(() => {});
    return true;
  }

  #olvidarViejas(ahora, op) {
    const limite = op.olvidarDias * 86400e3;
    const viejas = [...this.mapa.values()]
      .filter((p) => ahora - p.ultimoLatido > limite)
      .map((p) => p.id);
    viejas.forEach((id) => {
      this.mapa.delete(id);
      this.sucias.delete(id);
    });
    const minuto = Math.floor(ahora / MIN);
    for (const [clave, c] of this.cupos) {
      if (c.minuto < minuto) this.cupos.delete(clave);
    }
    return viejas;
  }

  // Cada 30 s: guarda en MongoDB lo que cambió y borra las pantallas
  // abandonadas.
  async guardar(ahora = Date.now()) {
    const op = this.opciones();
    const viejas = this.#olvidarViejas(ahora, op);
    if (!this.almacen.conectado()) return;
    if (viejas.length) {
      await this.almacen.borrarPantallas(viejas).catch(() => {});
    }
    const docs = [...this.sucias].map((id) => this.mapa.get(id))
      .filter(Boolean);
    const eventos = this.eventosPendientes;
    this.sucias.clear();
    this.eventosPendientes = [];
    try {
      await this.almacen.guardarPantallas(
        docs, eventos, op.retencionEventosDias,
      );
    } catch (e) {
      docs.forEach((p) => this.sucias.add(p.id));
      this.eventosPendientes = [...eventos, ...this.eventosPendientes]
        .slice(-LIMITES.eventosPendientes);
      throw e;
    }
  }
}

// Según el tipo de mensaje (m.k), lo que se hace además de actualizar.
const ACCIONES = {
  hola(pantallas, p, m, ahora) {
    p.carga = {
      totalMs: entero(m.carga?.total, 600e3),
      ttfbMs: entero(m.carga?.ttfb, 600e3),
      domMs: entero(m.carga?.dom, 600e3),
    };
    p.cargas = (p.cargas || 0) + 1;
    const ms = p.carga.totalMs;
    const enMs = ms != null ? ` en ${ms.toLocaleString('es-CL')} ms` : '';
    const detalle = p.tipo === 'totem'
      ? 'Agente o aplicación iniciada'
      : `Página cargada${enMs}`;
    pantallas.anotar(p, ahora, 'carga', detalle);
  },
  socket(pantallas, p, m, ahora) {
    const s = p.sockets.find((x) => x.url === texto(m.cambio?.u, 200));
    if (!s) return;
    const error = s.error ? ` (${s.error})` : '';
    const detalle = s.ok
      ? `${s.nombre} conectado`
      : `${s.nombre} desconectado${error}`;
    pantallas.anotar(p, ahora, s.ok ? 'socket-ok' : 'socket-caido', detalle);
  },
  error(pantallas, p, m, ahora) {
    recepcion.registrarError(p, m.e || {}, ahora, pantallas.ctx);
  },
  adios(pantallas, p, m, ahora) {
    p.cerrado = ahora;
    const detalle =
      p.tipo === 'totem' ? 'Aplicación cerrada' : 'Página cerrada';
    pantallas.anotar(p, ahora, 'cierre', detalle);
  },
};

module.exports = { Pantallas };
