// Diferencias entre servidores ("deriva").
// Los servidores del mismo tipo deberían tener las mismas APIs. Si casi
// todos tienen una API y a uno le falta, probablemente esa API no está
// corriendo ahí, y como descubrir.js no la encontró, el monitor ni
// siquiera la vigila. Esto lo deja a la vista.

// Una API es "esperada" si la tiene al menos el 60 % de los servidores
// del grupo. Con menos de 3 servidores no hay base para comparar.
const PROPORCION_ESPERADA = 0.6;
const MINIMO_SERVIDORES = 3;

function agruparPorTipo(servidores) {
  const grupos = new Map();
  for (const s of servidores) {
    if (!grupos.has(s.tipo)) grupos.set(s.tipo, []);
    grupos.get(s.tipo).push(s);
  }
  return grupos;
}

function contar(grupo, elementosDe) {
  const conteo = new Map();
  for (const s of grupo) {
    for (const e of elementosDe(s)) conteo.set(e, (conteo.get(e) || 0) + 1);
  }
  return conteo;
}

// Anota en `resultado` lo que le falta (o le sobra) a cada servidor del
// grupo, según los elementos que entrega elementosDe(servidor).
function comparar(resultado, grupo, elementosDe, crear) {
  const conteo = contar(grupo, elementosDe);
  const proporcion = (e) => conteo.get(e) / grupo.length;
  const esperados = [...conteo.keys()]
    .filter((e) => proporcion(e) >= PROPORCION_ESPERADA);
  for (const s of grupo) {
    const propios = new Set(elementosDe(s));
    const r = resultado.get(s.nombre) || { faltantes: [], extras: [] };
    for (const e of esperados) {
      if (!propios.has(e)) {
        r.faltantes.push(crear(e, conteo.get(e), grupo.length));
      }
    }
    for (const e of propios) {
      const unico = conteo.get(e) === 1;
      if (proporcion(e) < PROPORCION_ESPERADA && unico) {
        r.extras.push(crear(e, 1, grupo.length));
      }
    }
    resultado.set(s.nombre, r);
  }
}

// servidores: [{ nombre, tipo, puertos[], gateway? }]
// nombrePuerto(puerto) / nombreServicio(servicio): nombres legibles.
// Devuelve Map nombreServidor ->
//   { faltantes: [{ puerto | servicio, nombre, cuantos, de }], extras }
function calcularDeriva(servidores, nombrePuerto, nombreServicio) {
  const resultado = new Map();
  for (const grupo of agruparPorTipo(servidores).values()) {
    if (grupo.length < MINIMO_SERVIDORES) continue;
    comparar(resultado, grupo, (s) => s.puertos,
      (puerto, cuantos, de) =>
        ({ puerto, nombre: nombrePuerto(puerto), cuantos, de }));
    comparar(resultado, grupo, (s) => s.gateway?.servicios || [],
      (servicio, cuantos, de) =>
        ({ servicio, nombre: nombreServicio(servicio), cuantos, de }));
  }
  for (const [nombre, r] of resultado) {
    if (!r.faltantes.length && !r.extras.length) resultado.delete(nombre);
  }
  return resultado;
}

module.exports = { calcularDeriva };
