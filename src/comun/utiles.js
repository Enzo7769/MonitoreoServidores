// Utilidades generales sin dependencias del monitor.

function leerJson(texto) {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Ejecuta las tareas (funciones async) con a lo más `limite` a la vez.
async function enParalelo(tareas, limite) {
  let i = 0;
  const trabajador = async () => {
    while (i < tareas.length) await tareas[i++]();
  };
  const cuantos = Math.min(limite, tareas.length);
  await Promise.all(Array.from({ length: cuantos }, trabajador));
}

const capitalizar = (s) => s.charAt(0).toUpperCase() + s.slice(1);

module.exports = { leerJson, esperar, enParalelo, capitalizar };
