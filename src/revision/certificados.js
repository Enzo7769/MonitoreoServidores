// Revisión de certificados SSL: fecha de vencimiento y validez para el
// dominio. Cada API tiene su propia carpeta cert/, así que se revisa
// cada puerto por separado: basta con que una API tenga un certificado
// viejo para que esa API deje de funcionar.

const tls = require('tls');
const net = require('net');

const DIA = 86400e3;
const NO_HABLA_TLS = /wrong version|EPROTO|packet length/i;

function datosCertificado(s) {
  const c = s.getPeerCertificate();
  if (!c || !c.valid_to) return { error: 'SIN_CERTIFICADO' };
  return {
    venceEl: Date.parse(c.valid_to),
    emisor: c.issuer?.O || c.issuer?.CN || '',
    sujeto: c.subject?.CN || '',
    huella: c.fingerprint256,
    valido: s.authorized,
    errorValidez: s.authorized ? null : String(s.authorizationError || ''),
  };
}

// Lee el certificado que presenta host:puerto. Si el puerto no habla
// TLS, devuelve { sinTls: true }.
function leerCertificado(host, puerto, timeoutMs = 5000) {
  return new Promise((resolve) => {
    // SNI solo admite nombres de dominio, no IPs.
    const sni = net.isIP(host) ? {} : { servername: host };
    const s = tls.connect({
      host, port: puerto, ...sni, rejectUnauthorized: false,
    });
    const fin = (r) => {
      clearTimeout(limite);
      s.destroy();
      resolve(r);
    };
    const limite = setTimeout(() => fin({ error: 'ETIMEDOUT' }), timeoutMs);
    s.once('secureConnect', () => fin(datosCertificado(s)));
    s.once('error', (e) => fin(NO_HABLA_TLS.test(e.message + e.code)
      ? { sinTls: true }
      : { error: e.code || e.message }));
  });
}

const PROBLEMAS_VALIDEZ = {
  CERT_HAS_EXPIRED: 'el certificado está vencido',
  ERR_TLS_CERT_ALTNAME_INVALID:
    'el certificado no corresponde a este dominio',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'es un certificado autofirmado',
  SELF_SIGNED_CERT_IN_CHAIN: 'la cadena tiene un certificado autofirmado',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE:
    'falta el certificado intermedio (cadena incompleta)',
  UNABLE_TO_GET_ISSUER_CERT_LOCALLY:
    'falta el certificado intermedio (cadena incompleta)',
};
const textoValidez = (codigo) => PROBLEMAS_VALIDEZ[codigo] || codigo;

async function leerPuertos(host, puertos, timeoutMs, ahora) {
  const lecturas = [];
  for (const puerto of puertos) {
    const r = await leerCertificado(host, puerto, timeoutMs);
    if (r.sinTls || r.error) continue;
    const dias = Math.floor((r.venceEl - ahora) / DIA);
    lecturas.push({ puerto, ...r, dias });
  }
  return lecturas;
}

function nivelDe(vencidos, porVencer, invalidos) {
  if (vencidos.length) return 'error';
  if (porVencer.length || invalidos.length) return 'aviso';
  return 'ok';
}

const resumenPuerto = (l) => ({
  puerto: l.puerto,
  venceEl: l.venceEl,
  dias: l.dias,
  valido: l.valido,
  problema: l.errorValidez ? textoValidez(l.errorValidez) : null,
  emisor: l.emisor,
});

// Revisa todos los puertos TLS de un servidor y resume: el que vence
// primero y los inválidos.
async function revisarServidor(host, puertos, { timeoutMs, avisoDias }) {
  const ahora = Date.now();
  const lecturas = await leerPuertos(host, puertos, timeoutMs, ahora);
  if (!lecturas.length) return { revisado: ahora, puertos: [] };

  const masProximo =
    lecturas.reduce((a, b) => (b.venceEl < a.venceEl ? b : a));
  const invalidos = lecturas
    .filter((l) => !l.valido && l.errorValidez !== 'CERT_HAS_EXPIRED');
  const vencidos = lecturas.filter((l) => l.dias < 0);
  const porVencer =
    lecturas.filter((l) => l.dias >= 0 && l.dias <= avisoDias);

  return {
    revisado: ahora,
    nivel: nivelDe(vencidos, porVencer, invalidos),
    venceEl: masProximo.venceEl,
    dias: masProximo.dias,
    emisor: masProximo.emisor,
    puertos: lecturas.map(resumenPuerto),
    vencidos: vencidos.map((l) => l.puerto),
    porVencer: porVencer.map((l) => l.puerto),
    invalidos: invalidos.map((l) => ({
      puerto: l.puerto, problema: textoValidez(l.errorValidez),
    })),
    distintos: new Set(lecturas.map((l) => l.huella)).size,
  };
}

const listaPuertos = (ps) => ps.map((p) => `:${p}`).join(', ');
const apisDe = (ps) => ps.map((p) => `:${p}`);

function incidenteVencido(host, c) {
  return {
    nivel: 'error',
    titulo: 'Certificado SSL vencido',
    tipo: 'SSL vencido',
    causa: `El certificado de ${host} está vencido en`
      + ` ${listaPuertos(c.vencidos)}: los navegadores y los fronts`
      + ' rechazan la conexión.',
    sugerencia: 'Renueva el certificado (carpeta cert/ de cada API) y'
      + ' reinicia las APIs afectadas.',
    apis: apisDe(c.vencidos),
  };
}

function incidentePorVencer(host, c) {
  const dias = `${c.dias} ${c.dias === 1 ? 'día' : 'días'}`;
  const fecha = new Date(c.venceEl).toLocaleDateString('es-CL');
  return {
    nivel: 'aviso',
    titulo: `Certificado SSL vence en ${dias}`,
    tipo: 'SSL por vencer',
    causa: `El certificado de ${host} vence el ${fecha}`
      + ` (${listaPuertos(c.porVencer)}). Al vencer, esas APIs dejan de`
      + ' responder por HTTPS.',
    sugerencia: 'Renueva el certificado antes de esa fecha y cópialo a la'
      + ' carpeta cert/ de cada API.',
    apis: apisDe(c.porVencer),
  };
}

function incidenteInvalido(host, c) {
  const problemas =
    c.invalidos.map((i) => `:${i.puerto} ${i.problema}`).join('; ');
  return {
    nivel: 'aviso',
    titulo: 'Certificado SSL con problemas',
    tipo: 'SSL inválido',
    causa: `En ${host}: ${problemas}.`,
    sugerencia: 'Revisa que cada API use el certificado del dominio con su'
      + ' cadena completa.',
    apis: c.invalidos.map((i) => `:${i.puerto}`),
  };
}

// Incidente (o null) a partir del resumen de certificados de un servidor.
function incidenteSsl(srvNombre, host, c) {
  if (!c || c.nivel === 'ok' || !c.nivel) return null;
  if (c.vencidos.length) return incidenteVencido(host, c);
  if (c.porVencer.length) return incidentePorVencer(host, c);
  return incidenteInvalido(host, c);
}

module.exports = { leerCertificado, revisarServidor, incidenteSsl };
