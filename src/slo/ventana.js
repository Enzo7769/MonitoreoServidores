// Ventana del SLO: el mes calendario en la zona horaria del monitor.

const HORA = 3600e3;

// Diferencia (ms) entre la hora local de "zona" y UTC en el instante t.
function desfaseZona(t, zona) {
  const formato = new Intl.DateTimeFormat('en-US', {
    timeZone: zona,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const p = Object.fromEntries(
    formato.formatToParts(new Date(t)).map((x) => [x.type, x.value]),
  );
  const comoUtc = Date.UTC(
    +p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second,
  );
  return comoUtc - Math.floor(t / 1000) * 1000;
}

// Instante UTC de la medianoche local del día 1 de (año, mes) en "zona".
function inicioMesLocal(anio, mes, zona) {
  const aprox = Date.UTC(anio, mes - 1, 1);
  const t = aprox - desfaseZona(aprox, zona);
  // Segunda pasada por si cambia el horario de verano ese día.
  return aprox - desfaseZona(t, zona);
}

function mesActual(zona, ahora) {
  const texto = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona, year: 'numeric', month: '2-digit',
  }).format(new Date(ahora));
  return texto.split('-').map(Number);
}

// "2026-11" -> { mes, desde, hasta, etiqueta }. Sin mes: el actual.
function ventanaMes(mesTexto, zona, ahora = Date.now()) {
  const [anio, mes] = /^\d{4}-\d{2}$/.test(mesTexto || '')
    ? mesTexto.split('-').map(Number)
    : mesActual(zona, ahora);
  const desde = inicioMesLocal(anio, mes, zona);
  const hasta = mes === 12
    ? inicioMesLocal(anio + 1, 1, zona)
    : inicioMesLocal(anio, mes + 1, zona);
  const etiqueta = new Date(desde + 12 * HORA).toLocaleDateString('es-CL', {
    timeZone: zona, month: 'long', year: 'numeric',
  });
  return {
    mes: `${anio}-${String(mes).padStart(2, '0')}`,
    desde,
    hasta,
    etiqueta,
  };
}

module.exports = { ventanaMes };
