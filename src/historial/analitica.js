// Cálculos para el dashboard a partir de los ciclos guardados en MongoDB.
// Cada ciclo: { t, d: { "servidor|id": [nivel, ms, tipoError?] } }

const {
  noCuenta,
  nuevoAcum,
  sumar,
  disponibilidad,
  msPromedio,
  separarClave,
} = require('./acumulador');

const HORA = 3600e3;

// Tamaño de cada barra del mapa de calor según el periodo.
function tamanoBucket(horas) {
  if (horas <= 24) return HORA;
  if (horas <= 168) return 6 * HORA;
  return 24 * HORA;
}

// Acumula los ciclos: total, por grupo (servidor o API), por API y los
// incidentes (tramos seguidos con falla de una misma API).
class Acumulado {
  constructor({ servidor, nombreApi, desde, bucketMs, nBuckets }) {
    Object.assign(this, { servidor, nombreApi, desde, bucketMs, nBuckets });
    this.total = nuevoAcum();
    this.grupos = new Map();
    this.apis = new Map();
    this.incidentes = [];
    this.serie = [];
  }

  agregarCiclo(ciclo) {
    const enCiclo = nuevoAcum();
    const indice = Math.floor((ciclo.t - this.desde) / this.bucketMs);
    const bucket = Math.min(this.nBuckets - 1, indice);
    for (const [clave, [nivel, ms, tipoError]] of Object.entries(ciclo.d)) {
      const [srv, id] = separarClave(clave);
      if (this.servidor && srv !== this.servidor) continue;
      if (noCuenta(nivel)) continue;
      const medida = { falla: nivel === 'e', aviso: nivel === 'a', ms };
      this.#sumar(this.total, medida);
      this.#sumar(enCiclo, medida);
      this.#sumarGrupo(srv, id, bucket, medida);
      this.#sumarApi(clave, srv, id, ciclo.t, medida, tipoError);
    }
    if (enCiclo.checks) {
      this.serie.push({
        t: ciclo.t,
        disponibilidad: disponibilidad(enCiclo),
        ms: msPromedio(enCiclo),
      });
    }
  }

  #sumar(acum, { falla, aviso, ms }) {
    sumar(acum, falla, aviso, ms);
  }

  #sumarGrupo(srv, id, bucket, medida) {
    const clave = this.servidor ? id : srv;
    if (!this.grupos.has(clave)) {
      this.grupos.set(clave, {
        ...nuevoAcum(),
        etiqueta: this.servidor ? this.nombreApi(srv, id) : srv,
        celdas: Array.from({ length: this.nBuckets }, nuevoAcum),
      });
    }
    const g = this.grupos.get(clave);
    this.#sumar(g, medida);
    this.#sumar(g.celdas[bucket], medida);
  }

  #sumarApi(clave, srv, id, t, medida, tipoError) {
    if (!this.apis.has(clave)) {
      this.apis.set(clave, { ...nuevoAcum(), srv, id, abierto: null });
    }
    const api = this.apis.get(clave);
    this.#sumar(api, medida);
    if (medida.falla && !api.abierto) {
      api.abierto = {
        inicio: t,
        fin: null,
        servidor: srv,
        api: this.nombreApi(srv, id),
        tipo: tipoError || null,
      };
      this.incidentes.push(api.abierto);
    } else if (!medida.falla && api.abierto) {
      api.abierto.fin = t;
      api.abierto = null;
    }
  }
}

const porDisponibilidad = (a, b) =>
  a.disponibilidad - b.disponibilidad || a.etiqueta.localeCompare(b.etiqueta);

function gruposDe(acumulado) {
  return [...acumulado.grupos.entries()]
    .map(([clave, g]) => ({
      clave,
      etiqueta: g.etiqueta,
      disponibilidad: disponibilidad(g),
      msPromedio: msPromedio(g),
      fallas: g.fallas,
      checks: g.checks,
      celdas: g.celdas.map((c) =>
        (c.checks ? { fallas: c.fallas, checks: c.checks } : null)),
    }))
    .sort(porDisponibilidad);
}

function topApisDe(acumulado, nombreApi) {
  return [...acumulado.apis.values()]
    .filter((a) => a.fallas > 0 || a.avisos > 0)
    .map((a) => ({
      servidor: a.srv,
      api: nombreApi(a.srv, a.id),
      fallas: a.fallas,
      avisos: a.avisos,
      disponibilidad: disponibilidad(a),
      msPromedio: msPromedio(a),
    }))
    .sort((a, b) => b.fallas - a.fallas || b.avisos - a.avisos)
    .slice(0, 10);
}

function incidentesDe(acumulado, ahora) {
  return acumulado.incidentes
    .map((i) => ({
      ...i,
      duracionMs: (i.fin ?? ahora) - i.inicio,
      activo: i.fin == null,
    }))
    .sort((a, b) => b.inicio - a.inicio)
    .slice(0, 50);
}

// horas: periodo hacia atrás. servidor: si viene, se agrupa por API de
// ese servidor.
function calcular(ciclosTodos, { horas, servidor }, nombreApi) {
  const ahora = Date.now();
  const desde = ahora - horas * HORA;
  const ciclos = ciclosTodos.filter((c) => c.t >= desde);
  const bucketMs = tamanoBucket(horas);
  const nBuckets = Math.ceil((horas * HORA) / bucketMs);

  const acumulado =
    new Acumulado({ servidor, nombreApi, desde, bucketMs, nBuckets });
  ciclos.forEach((c) => acumulado.agregarCiclo(c));

  return {
    horas,
    servidor: servidor || null,
    ciclos: ciclos.length,
    primerDato: ciclos[0]?.t ?? null,
    bucketMs,
    inicioBuckets: desde,
    kpis: {
      disponibilidad: disponibilidad(acumulado.total),
      msPromedio: msPromedio(acumulado.total),
      incidentes: acumulado.incidentes.length,
      revisiones: acumulado.total.checks,
    },
    serie: acumulado.serie,
    grupos: gruposDe(acumulado),
    topApis: topApisDe(acumulado, nombreApi),
    incidentes: incidentesDe(acumulado, ahora),
  };
}

module.exports = { calcular };
