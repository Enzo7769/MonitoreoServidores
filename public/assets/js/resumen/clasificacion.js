// Reglas de negocio del resumen. Sin DOM ni HTML.
import { hora, plural, promedio } from '../comun/formato.js';

const NO_CUENTAN = ['sinacceso', 'pendiente'];
const ORDEN = { error: 0, aviso: 1, mantencion: 2, ok: 3 };

// Primera regla que aplica gana (se extiende sumando reglas).
const REGLAS = [
  {
    aplica: (s) => s.mantencion,
    nivel: 'mantencion',
    texto: (s) => `🔧 Mantención hasta ${hora(s.mantencion.hasta)}`,
  },
  { aplica: (s, n) => n.caido, nivel: 'error', texto: () => 'Caído' },
  {
    aplica: (s, n) => n.caidas > 0,
    nivel: 'error',
    texto: (s, n) => plural(n.caidas, 'API caída', 'APIs caídas'),
  },
  {
    aplica: (s, n) => n.avisos > 0,
    nivel: 'aviso',
    texto: (s, n) => `${n.avisos} con aviso`,
  },
  { aplica: () => true, nivel: 'ok', texto: () => 'Operativo' },
];

// Clasifica un servidor según sus APIs vigiladas
// (sin acceso y pendientes no cuentan).
export function clasificar(srv) {
  const apis = srv.apis.filter((a) => !NO_CUENTAN.includes(a.nivel));
  const contar = (nivel) => apis.filter((a) => a.nivel === nivel).length;
  const n = {
    total: apis.length,
    ok: contar('ok'),
    avisos: contar('aviso'),
    caidas: contar('error'),
  };
  n.caido = !n.total || n.caidas === n.total;
  const regla = REGLAS.find((r) => r.aplica(srv, n));
  const tiempos = apis.map((a) => a.ms).filter((v) => v != null);
  return {
    ...srv,
    ...n,
    nivel: regla.nivel,
    texto: regla.texto(srv, n),
    caido: !srv.mantencion && n.caido,
    msPromedio: promedio(tiempos),
  };
}

// Los servidores en mantención se muestran, pero no cuentan.
export function totales(todos) {
  const servidores = todos.filter((s) => s.nivel !== 'mantencion');
  const cuantos = (f) => servidores.filter(f).length;
  const suma = (campo) => servidores.reduce((n, s) => n + s[campo], 0);
  return {
    todos,
    servidores,
    total: servidores.length,
    enMantencion: todos.length - servidores.length,
    caidos: cuantos((s) => s.caido),
    conProblemas: cuantos((s) => !s.caido && s.nivel !== 'ok'),
    operativos: cuantos((s) => s.nivel === 'ok'),
    apisTotal: suma('total'),
    apisCaidas: suma('caidas'),
    apisLentas: suma('avisos'),
  };
}

export function estadoGeneral(t) {
  if (t.caidos || t.apisCaidas) {
    return { nivel: 'error', texto: 'Hay servicios caídos' };
  }
  if (t.conProblemas) {
    return { nivel: 'aviso', texto: 'Hay servicios con avisos' };
  }
  return { nivel: 'ok', texto: 'Todos los servicios operativos' };
}

// Primero los caídos, luego con problemas, luego alfabético.
export function compararServidores(a, b) {
  return (b.caido - a.caido)
    || ORDEN[a.nivel] - ORDEN[b.nivel]
    || a.nombre.localeCompare(b.nombre);
}

function apisConServidor(servidores, filtro) {
  return servidores.flatMap((sv) => sv.apis
    .filter(filtro)
    .map((a) => ({ ...a, servidor: sv.nombre })));
}

export function apisMedidas(servidores) {
  const medida = (a) => a.ms != null && a.nivel !== 'sinacceso';
  return apisConServidor(servidores, medida);
}

export function apisConProblema(servidores) {
  const grave = (a) => a.nivel === 'error' || a.nivel === 'aviso';
  const peso = (a) => (a.nivel === 'error' ? 0 : 1);
  return apisConServidor(servidores, grave)
    .sort((a, b) => peso(a) - peso(b)
      || a.servidor.localeCompare(b.servidor));
}

export function sslMasProximo(todos) {
  return todos
    .filter((sv) => sv.ssl?.dias != null)
    .sort((a, b) => a.ssl.dias - b.ssl.dias)[0];
}
