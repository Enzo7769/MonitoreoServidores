// Lo que se muestra del SLO: el incidente cuando el presupuesto está en
// riesgo y el informe SLA en CSV.

function duracionTexto(ms) {
  const min = Math.round(Math.abs(ms) / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${min % 60} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

function textoRestante(f) {
  if (f.restanteMs > 0) {
    return `Quedan ${duracionTexto(f.restanteMs)} de`
      + ` ${duracionTexto(f.permitidoMs)} de caída permitida.`;
  }
  return `Se pasó por ${duracionTexto(-f.restanteMs)}.`;
}

// Por tipo de alerta: [título, causa].
const TEXTOS = {
  agotado: (f, restante) => [
    'SLO incumplido: presupuesto agotado',
    `${f.nombre} ya gastó todo su presupuesto de error del mes (objetivo`
      + ` ${f.objetivo} %). ${restante}`,
  ],
  critica: (f, restante) => [
    'SLO en riesgo: consumo muy rápido',
    `${f.nombre} está gastando su presupuesto de error`
      + ` ${f.burnRate.h1.toFixed(1)} veces más rápido de lo sostenible`
      + ` (última hora). ${restante}`,
  ],
  alta: (f, restante) => [
    'SLO en riesgo: consumo rápido',
    `${f.nombre} gasta su presupuesto ${f.burnRate.h6.toFixed(1)} veces`
      + ` más rápido de lo sostenible (últimas 6 h). ${restante}`,
  ],
  lenta: (f, restante) => [
    'SLO en riesgo: no alcanza el mes',
    `Al ritmo de los últimos 3 días, ${f.nombre} terminaría el mes con`
      + ` ${Math.round(f.proyeccionPct)} % del presupuesto gastado.`
      + ` ${restante}`,
  ],
};

// Incidente (o null) para una API cuyo presupuesto está en riesgo o
// agotado.
function incidenteSlo(f) {
  if (!f.alerta) return null;
  const [titulo, causa] = TEXTOS[f.alerta](f, textoRestante(f));
  return {
    alcance: 'slo',
    nivel: f.alerta === 'lenta' ? 'aviso' : 'error',
    titulo: `${titulo} · ${f.nombre}`,
    tipo: titulo,
    causa,
    sugerencia: 'Revisa los incidentes de esta API en el Dashboard: el'
      + ' problema no es una caída puntual, sino que se repite.',
    apis: [f.nombre],
  };
}

const ENCABEZADO = [
  'Mes', 'Servidor', 'API', 'Objetivo %', 'Disponibilidad %', 'Cumple',
  'Caida permitida (min)', 'Caida real (min)', 'Presupuesto usado %',
  'Estado',
];
const ESTADOS = {
  ok: 'Cumpliendo', riesgo: 'En riesgo', agotado: 'Incumplido',
};

const num = (v, d = 3) => (v == null ? '' : v.toFixed(d).replace('.', ','));
const minutos = (ms) => Math.round(ms / 60000);

function cumple(f) {
  if (f.disponibilidad == null) return '';
  return f.disponibilidad >= f.objetivo ? 'Si' : 'No';
}

// Informe SLA en CSV (Excel en español: ";" y coma decimal).
function aCsv(resultado) {
  const filas = [ENCABEZADO.join(';')];
  for (const f of resultado.apis) {
    filas.push([
      resultado.ventana.mes,
      f.servidor,
      f.nombre,
      num(f.objetivo, 2),
      num(f.disponibilidad),
      cumple(f),
      minutos(f.permitidoMs),
      minutos(f.consumidoMs),
      num(f.consumidoPct, 1),
      ESTADOS[f.estado],
    ].join(';'));
  }
  return `﻿${filas.join('\r\n')}\r\n`;
}

module.exports = { incidenteSlo, duracionTexto, aCsv };
