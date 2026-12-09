// Acceso a localStorage que nunca lanza error (modo privado,
// almacenamiento bloqueado, etc.): si falla, se comporta vacío.
export class AlmacenLocal {
  leer(clave) {
    try {
      return localStorage.getItem(clave);
    } catch {
      return null;
    }
  }

  guardar(clave, valor) {
    try {
      localStorage.setItem(clave, valor);
    } catch {
      // Sin almacenamiento: la preferencia dura solo esta visita.
    }
  }
}
