// Ayudas mínimas para el DOM, compartidas por todas las páginas.

// { id: elemento } para cada id de la lista.
export function porId(ids) {
  return Object.fromEntries(
    ids.map((id) => [id, document.getElementById(id)]),
  );
}

// Lee una variable CSS del :root (p. ej. '--falla').
export function variableCss(nombre) {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(nombre)
    .trim();
}

// Celdas <th> a partir de [texto, clase?].
export function encabezados(columnas) {
  const th = ([txt, clase]) => {
    const attr = clase ? ` class="${clase}"` : '';
    return `<th${attr}>${txt}</th>`;
  };
  return `<thead><tr>${columnas.map(th).join('')}</tr></thead>`;
}
