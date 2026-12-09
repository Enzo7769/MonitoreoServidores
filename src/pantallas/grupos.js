// Grupos de falla de las pantallas para incidentes.js (clave -> grupo).
// Primero se buscan causas comunes (el monitor no recibe nada, una
// sucursal sin red, un puerto inalcanzable desde varias sucursales, el
// mismo audio fallando en muchas) y lo que queda se informa por
// pantalla.

const { sugerenciaAudio, describirComponente } = require('./sugerencias');

const servidorDe = (p) => p.servidor || 'pantallas';
const conDemo = (p, texto) => `${p.demo ? 'demo:' : ''}${texto}`;

class Agrupador {
  constructor(nombreDe, ubicarSocket) {
    this.nombreDe = nombreDe;
    this.ubicarSocket = ubicarSocket;
    this.grupos = new Map();
    // Pantallas ya incluidas en un grupo común ("problema:id").
    this.agrupadas = new Set();
  }

  agregar(clave, servidor, demo, g) {
    this.grupos.set(`${servidor}|${clave}`, {
      servidor, persistir: !demo, ...g,
    });
  }

  nombres(miembros) {
    return miembros.map(({ p }) => this.nombreDe(p));
  }

  // Si casi ninguna pantalla reporta a la vez, lo más probable es que no
  // lleguen al monitor. Devuelve true si se armó ese grupo.
  sinReportesGlobal(vivas) {
    const reales = vivas.filter(({ p }) => !p.demo);
    const sinLatido = reales.filter(({ est }) => est.problema === 'latido');
    if (reales.length < 4 || sinLatido.length / reales.length < 0.8) {
      return false;
    }
    this.agregar('pantallas:todas', 'pantallas', false, {
      alcance: 'red',
      nivel: 'error',
      titulo: `No llegan reportes de ${sinLatido.length} pantallas`,
      tipo: 'Pantallas sin reportar',
      causa: `${sinLatido.length} de ${reales.length} pantallas dejaron de`
        + ' reportar al mismo tiempo, en distintas sucursales. Lo más'
        + ' probable es que el problema sea del monitor o de su puerto'
        + ' público, no de las pantallas.',
      sugerencia: 'Revisa que el puerto público del monitor (rum.puerto)'
        + ' esté abierto y que el monitor tenga red.',
      apis: this.nombres(sinLatido),
    });
    return true;
  }

  // Sin latido: si se cayeron todas las pantallas de una misma red, es
  // la red de la sucursal.
  sinReportesPorRed(vivas, global) {
    const porRed = new Map();
    for (const e of vivas) {
      const red = conDemo(e.p, e.p.ip || '?');
      if (!porRed.has(red)) porRed.set(red, []);
      porRed.get(red).push(e);
    }
    for (const [red, miembros] of porRed) {
      const caidas = miembros.filter(({ p, est }) =>
        est.problema === 'latido' && !(global && !p.demo));
      if (!caidas.length) continue;
      if (caidas.length >= 2 && caidas.length === miembros.length) {
        this.#sucursalSinRed(red.replace(/^demo:/, ''), caidas);
      } else {
        caidas.forEach((e) => this.#pantallaSinReportes(e));
      }
    }
  }

  #sucursalSinRed(ip, caidas) {
    const { p } = caidas[0];
    this.agregar(`red:${ip}`, servidorDe(p), p.demo, {
      alcance: 'red',
      nivel: 'error',
      titulo: `Sucursal sin conexión: ${caidas.length} pantallas`
        + ` (red ${ip})`,
      tipo: 'Pantallas sin reportar',
      causa: `Las ${caidas.length} pantallas que reportan desde la red ${ip}`
        + ' dejaron de hacerlo. Cuando caen todas las de un mismo lugar, el'
        + ' problema suele ser el internet de la sucursal, no cada equipo.',
      sugerencia: 'Verifica la conexión a internet de la sucursal (router,'
        + ' proveedor).',
      apis: this.nombres(caidas),
    });
  }

  #pantallaSinReportes({ p, est }) {
    this.porPantalla(p, 'latido', {
      nivel: 'error', tipo: 'Pantalla sin reportar', est,
    });
  }

  // Un WebSocket o una API inalcanzable desde varias sucursales, aunque
  // el servidor responda: firewall, proxy, certificado o CORS de ese
  // puerto (no es cada pantalla).
  destinosComunes(vivas) {
    const porDestino = new Map();
    const conProblema = vivas.filter(({ est }) =>
      est.problema === 'socket' || est.problema === 'api');
    for (const e of conProblema) {
      for (const s of e.est.destinos) {
        const ruta = e.est.problema === 'api' ? s.ruta : '';
        const clave = `${e.est.problema}:`
          + `${conDemo(e.p, `${s.host}:${s.puerto}`)}${ruta}`;
        if (!porDestino.has(clave)) {
          porDestino.set(clave, { s, problema: e.est.problema, miembros: [] });
        }
        porDestino.get(clave).miembros.push(e);
      }
    }
    for (const [clave, comun] of porDestino) this.#destinoComun(clave, comun);
  }

  #destinoComun(clave, { s, problema, miembros }) {
    const redes = new Set(miembros.map(({ p }) => p.ip));
    if (redes.size < 3) return;
    const ws = problema === 'socket';
    const destino = ws ? s.nombre : `${s.nombre} ${s.ruta}`;
    const n = miembros.length;
    const { p } = miembros[0];
    this.agregar(clave, servidorDe(p), p.demo, {
      alcance: 'red',
      nivel: 'error',
      titulo: ws
        ? `${n} pantallas sin conexión con ${destino}`
        : `${n} pantallas no logran llamar a ${destino}`,
      tipo: ws
        ? 'WebSocket inalcanzable desde las sucursales'
        : 'API inalcanzable desde las sucursales',
      causa: `Pantallas de ${redes.size} sucursales distintas no logran`
        + ` ${ws ? 'conectarse a' : 'llamar a'} ${destino}`
        + `${ws ? '' : ` (${s.error})`}. Cuando pasa en varias sucursales a`
        + ' la vez, suele ser el firewall, el certificado SSL'
        + `${ws ? ' o un proxy' : ', CORS'} de ese puerto, no cada pantalla.`,
      sugerencia: `Prueba abrir ${s.url} desde un navegador de una sucursal`
        + ` y revisa el firewall y el certificado del puerto ${s.puerto}.`,
      apis: this.nombres(miembros),
    });
    miembros.forEach((m) => this.agrupadas.add(`${problema}:${m.p.id}`));
  }

  // El mismo audio fallando igual en 3 o más sucursales: el archivo o el
  // servidor, no cada visor.
  audioComun(vivas) {
    const porAudio = new Map();
    for (const e of vivas.filter(({ est }) => est.problema === 'audio')) {
      const a = e.est.audio;
      const clave = `audio:${conDemo(e.p, `${a.tipo}:${a.src}:${a.error}`)}`;
      if (!porAudio.has(clave)) porAudio.set(clave, []);
      porAudio.get(clave).push(e);
    }
    for (const [clave, miembros] of porAudio) {
      this.#audioComun(clave, miembros);
    }
  }

  #audioComun(clave, miembros) {
    const redes = new Set(miembros.map(({ p }) => p.ip));
    if (redes.size < 3) return;
    const { p, est } = miembros[0];
    const a = est.audio;
    const voz = a.tipo === 'voz';
    const que = voz ? 'la voz' : `el audio${a.src ? ` de ${a.src}` : ''}`;
    this.agregar(clave, servidorDe(p), p.demo, {
      alcance: 'red',
      nivel: 'error',
      titulo: `${miembros.length} visores sin ${voz ? 'voz' : 'sonido'}`
        + ` (${a.error})`,
      tipo: 'Audio que falla en varias sucursales',
      causa: `Visores de ${redes.size} sucursales distintas no logran`
        + ` reproducir ${que} por el mismo motivo: ${a.error}. Cuando pasa`
        + ' en varias sucursales a la vez, el problema suele estar en el'
        + ' servidor o en el archivo, no en cada equipo.',
      sugerencia: sugerenciaAudio(a),
      apis: this.nombres(miembros),
    });
    miembros.forEach((m) => this.agrupadas.add(`audio:${m.p.id}`));
  }

  // Grupo de una sola pantalla.
  porPantalla(p, sufijo, { nivel, tipo, est }) {
    this.agregar(`pantalla:${p.id}:${sufijo}`, servidorDe(p), p.demo, {
      alcance: 'pantalla',
      nivel,
      titulo: this.nombreDe(p),
      tipo,
      causa: est.causa,
      sugerencia: est.sugerencia,
      apis: [this.nombreDe(p)],
    });
  }

  individuales(vivas) {
    for (const { p, est } of vivas) {
      const regla = INDIVIDUALES[est.problema];
      if (!regla || regla.siAgrupada?.(this, p)) continue;
      this.porPantalla(p, est.problema, {
        nivel: regla.nivel(est),
        tipo: regla.tipo(est, this),
        est,
      });
    }
  }
}

const yaAgrupada = (problema) => (agrupador, p) =>
  agrupador.agrupadas.has(`${problema}:${p.id}`);

// Por problema de la pantalla: nivel y tipo del incidente individual.
// siAgrupada: no se informa si ya está en un grupo común.
const INDIVIDUALES = {
  componente: {
    nivel: () => 'error',
    tipo: (est, ag) => est.componentes
      .map((c) => describirComponente(c, ag.ubicarSocket).detalle)
      .join(' · '),
  },
  impresion: {
    nivel: (est) => est.nivel,
    tipo: () => 'Impresiones fallidas',
  },
  'impresion-parcial': {
    nivel: (est) => est.nivel,
    tipo: () => 'Impresiones fallidas',
  },
  'sin-tickets': {
    nivel: (est) => est.nivel,
    tipo: () => 'Tótem sin imprimir tickets',
  },
  'error-app': {
    nivel: () => 'error',
    tipo: (est) => `Error repetido: ${est.errorApp.msg.split(':')[0]}`,
  },
  audio: {
    nivel: () => 'error',
    tipo: (est) => est.detalle,
    siAgrupada: yaAgrupada('audio'),
  },
  'audio-parcial': {
    nivel: () => 'aviso',
    tipo: (est) => (est.audio.tipo === 'video'
      ? 'Video que no se reproduce'
      : 'Audio con fallas'),
  },
  socket: {
    nivel: () => 'error',
    tipo: (est) => `Sin conexión con ${est.destinos
      .map((s) => s.nombre).join(', ')}`,
    siAgrupada: yaAgrupada('socket'),
  },
  api: {
    nivel: () => 'error',
    tipo: (est) => `No logra llamar a ${est.destinos[0].nombre}`
      + ` ${est.destinos[0].ruta}`,
    siAgrupada: yaAgrupada('api'),
  },
  'api-parcial': {
    nivel: () => 'aviso',
    tipo: () => 'Llamadas a APIs con fallas',
  },
  errores: {
    nivel: () => 'aviso',
    tipo: (est) => (est.deApp
      ? 'Errores de la aplicación'
      : 'Errores de JavaScript'),
  },
};

// evaluadas: [{ p, est }] de todas las pantallas.
function gruposDe(evaluadas, nombreDe, ubicarSocket) {
  const vivas = evaluadas
    .filter(({ est }) => !['cerrada', 'inactiva'].includes(est.nivel));
  const agrupador = new Agrupador(nombreDe, ubicarSocket);
  const global = agrupador.sinReportesGlobal(vivas);
  agrupador.sinReportesPorRed(vivas, global);
  agrupador.destinosComunes(vivas);
  agrupador.audioComun(vivas);
  agrupador.individuales(vivas);
  return agrupador.grupos;
}

module.exports = { gruposDe };
