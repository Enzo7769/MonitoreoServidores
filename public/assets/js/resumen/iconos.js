// Íconos de trazo simple; heredan el color del texto.
const svg = (contenido) => '<svg viewBox="0 0 24 24" fill="none"'
  + ` stroke="currentColor" stroke-width="2">${contenido}</svg>`;

const punto = (cx, cy) =>
  `<circle cx="${cx}" cy="${cy}" r=".6" fill="currentColor"/>`;

export const ICONO = Object.freeze({
  servidor: svg(
    '<rect x="3" y="4" width="18" height="7" rx="1.5"/>'
    + '<rect x="3" y="13" width="18" height="7" rx="1.5"/>'
    + punto(7, 7.5) + punto(7, 16.5),
  ),
  aviso: svg(
    '<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4"/>'
    + punto(12, 17),
  ),
  caido: svg(
    '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
  ),
  api: svg('<path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>'),
  reloj: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  base: svg(
    '<ellipse cx="12" cy="5" rx="8" ry="3"/>'
    + '<path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5'
    + 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  ),
  grafico: svg('<path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/>'),
  candado: svg(
    '<rect x="4" y="11" width="16" height="10" rx="2"/>'
    + '<path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  ),
});
