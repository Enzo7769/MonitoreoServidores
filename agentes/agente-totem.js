// Agente del monitor para tótems (newUDT, app Flutter de escritorio).
//
// El tótem no es una página web, así que no puede cargar rum.js. Este agente corre en el
// mismo equipo y lo observa desde afuera, SIN modificar la app:
//   - lee el log de la app (error.log) y manda al monitor cada ERROR y WARNING (RUT enmascarados)
//   - cuenta los tickets impresos (líneas "Payload JSON impresion", sin leer su contenido) y las
//     impresiones fallidas ("La impresión no fue exitosa")
//   - revisa que la app esté corriendo (newudt.exe) y detecta si se reinició
//   - revisa que el servicio de impresión responda (solo abre y cierra la conexión TCP: no imprime)
//   - revisa la impresora en Windows: sin papel, desconectada, atascada, trabajos pegados en la cola
//   - revisa si desde este equipo se llega a las APIs de su config.json (conexión TCP, sin llamarlas)
//   - manda un latido cada 60 s: si el equipo se apaga o pierde la red, el monitor lo ve
//
// Usa el mismo protocolo que rum.js (POST /api/beacon), con tipo "totem".
//
// Uso:  node agente-totem.js --monitor https://test.dts.lat:8091 [opciones]
//   --monitor URL      puerto público del monitor (rum.puerto). Obligatorio.
//   --config RUTA      config.json de la app (de ahí saca idUDT, la URL de la impresora y el servidor)
//   --log RUTA         log de la app (por defecto: Documentos\logs\error.log del usuario)
//   --proceso NOMBRE   ejecutable de la app (por defecto newudt.exe)
//   --impresora NOMBRE impresora de Windows a vigilar (por defecto "nombre-Impresora" del config.json;
//                      "ninguna" para no vigilarla)
//   --nombre TEXTO     nombre fijo en el monitor (si no, se le pone en la pestaña Pantallas)
//   --token TEXTO      solo si el monitor tiene "rum.token"
//   --latido SEG       segundos entre latidos (60)
// Sin dependencias: Node 18 o superior.

const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
if (!args.monitor) {
  console.error('Falta --monitor (ej.: --monitor https://test.dts.lat:8091)');
  process.exit(1);
}

const DESTINO = `${args.monitor.replace(/\/$/, '')}/api/beacon`;
const LOG = args.log || path.join(os.homedir(), 'Documents', 'logs', 'error.log');
const PROCESO = (args.proceso || 'newudt.exe').toLowerCase();
const LATIDO_MS = Math.max(15, Number(args.latido) || 60) * 1000;
const LEER_LOG_MS = 15000;
const RELEER_AL_INICIO_MS = 15 * 60e3; // al arrancar, se informa lo que pasó en los últimos 15 min
const inicio = Date.now();

// ---- Configuración de la app (opcional) ----
let configApp = {};
if (args.config) {
  try { configApp = JSON.parse(fs.readFileSync(args.config, 'utf8')); } catch (e) { console.error(`No se pudo leer ${args.config}: ${e.message}`); }
}
const urls = configApp['urls-api'] || {};
const impresora = (() => {
  try {
    const u = new URL(String(urls.WSImpresora || 'ws://localhost:3005/').replace(/^(?!\w+:\/\/)/, 'ws://'));
    return { host: u.hostname, puerto: Number(u.port) || 80 };
  } catch { return { host: 'localhost', puerto: 3005 }; }
})();
// La página "virtual" del tótem apunta al servidor de sus APIs: así el monitor lo agrupa bajo ese servidor.
const pagina = (() => {
  try { return `${new URL(urls['UDT-tramites']).origin}/newudt`; } catch { return 'app://newudt'; }
})();
const NOMBRE_IMPRESORA = args.impresora === 'ninguna' ? null : (args.impresora || configApp['nombre-Impresora'] || null);
// APIs que usa el tótem (sin la impresora local ni el video, que no detienen la atención),
// una vez por servidor y puerto.
const destinosApi = (() => {
  const vistos = new Map();
  for (const [clave, url] of Object.entries(urls)) {
    if (clave === 'WSImpresora' || clave === 'VideoURL') continue;
    try {
      const u = new URL(String(url));
      if (!/^https?:$/.test(u.protocol)) continue;
      const puerto = Number(u.port) || (u.protocol === 'https:' ? 443 : 80);
      const id = `${u.hostname}:${puerto}`;
      if (!vistos.has(id)) vistos.set(id, { host: u.hostname, puerto, nombres: [], url: `${u.protocol}//${id}` });
      vistos.get(id).nombres.push(clave);
    } catch {}
  }
  return [...vistos.values()];
})();

// ---- Identidad del equipo (se guarda junto al agente) ----
const RUTA_ID = path.join(__dirname, 'agente-totem.id');
let id;
try { id = fs.readFileSync(RUTA_ID, 'utf8').trim(); } catch {}
if (!/^[a-z0-9-]{8,64}$/i.test(id || '')) {
  id = crypto.randomUUID();
  try { fs.writeFileSync(RUTA_ID, id); } catch {}
}

const enmascarar = (t) => String(t).replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-?[\dkK]\b/g, '[rut]').replace(/\b\d{7,}\b/g, '[n]');

async function enviar(k, extra = {}) {
  const m = {
    v: 1, k, id, tipo: 'totem', nombre: args.nombre || '', token: args.token || '',
    ids: { ...(configApp.idUDT != null ? { idUDT: String(configApp.idUDT) } : {}), equipo: os.hostname() },
    pagina, ua: `agente-totem · ${os.hostname()} · ${os.type()} ${os.release()}`,
    co: componentes(), tk: tomarTickets(), abierta: Date.now() - inicio, ...extra,
  };
  try {
    const r = await fetch(DESTINO, { method: 'POST', body: JSON.stringify(m), headers: { 'Content-Type': 'text/plain' }, signal: AbortSignal.timeout(10000) });
    if (r.status >= 400) console.error(`El monitor rechazó el reporte "${k}": HTTP ${r.status}`);
  } catch (e) {
    console.error(`No se pudo reportar al monitor (${k}): ${e.cause?.code || e.message}`);
  }
}

// ---- Componentes: la app, el servicio de impresión, la impresora y la red hacia las APIs ----
const estado = {
  app: { n: `Aplicación ${PROCESO}`, ok: false, desde: inicio, e: 'sin revisar todavía' },
  servicio: { n: `Servicio de impresión :${impresora.puerto}`, ok: false, desde: inicio, e: 'sin revisar todavía' },
};
if (NOMBRE_IMPRESORA) estado.impresoraWindows = { n: `Impresora ${NOMBRE_IMPRESORA}`, ok: false, desde: inicio, e: 'sin revisar todavía' };
for (const d of destinosApi) {
  estado[`red:${d.host}:${d.puerto}`] = { n: `Red → ${d.nombres.join(', ')} (${d.host}:${d.puerto})`, ok: false, desde: inicio, e: 'sin revisar todavía', u: d.url };
}
const componentes = () => Object.values(estado).map((c) => ({ n: c.n, ok: c.ok, h: Date.now() - c.desde, e: c.ok ? '' : c.e, ...(c.u ? { u: c.u } : {}) }));

function marcar(c, ok, error) {
  if (c.ok !== ok) { c.ok = ok; c.desde = Date.now(); }
  c.e = error || '';
}

// Una sola consulta a Windows por minuto: hora de inicio de la app, estado de la impresora y su cola.
// DetectedErrorState / PrinterStatus: códigos de Win32_Printer.
const ESTADO_ERROR = { 3: 'poco papel', 4: 'sin papel', 7: 'tapa abierta', 8: 'papel atascado', 9: 'desconectada', 10: 'requiere servicio técnico', 11: 'bandeja de salida llena' };
function consultarWindows() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(null);
    const nombreProc = PROCESO.replace(/\.exe$/i, '').replace(/'/g, "''");
    const nombreImp = (NOMBRE_IMPRESORA || '').replace(/'/g, "''");
    const script = [
      "$ErrorActionPreference='SilentlyContinue'",
      `$p = Get-Process -Name '${nombreProc}' | Sort-Object StartTime | Select-Object -First 1`,
      `$i = if ('${nombreImp}') { Get-CimInstance Win32_Printer -Filter "Name='${nombreImp.replace(/"/g, '').replace(/\\/g, '\\\\')}'" } else { $null }`,
      `$j = if ($i) { @(Get-CimInstance Win32_PrintJob | Where-Object { $_.Name -like ('${nombreImp}' + ',*') }) } else { @() }`,
      '[pscustomobject]@{',
      '  app = if ($p) { $p.StartTime.ToUniversalTime().ToString("o") } else { $null }',
      '  impresora = if ($i) { [pscustomobject]@{ estado = [int]$i.PrinterStatus; error = [int]$i.DetectedErrorState; offline = [bool]$i.WorkOffline } } else { $null }',
      '  trabajos = @($j | ForEach-Object { [pscustomobject]@{ desde = if ($_.TimeSubmitted) { $_.TimeSubmitted.ToUniversalTime().ToString("o") } else { $null }; estado = [string]$_.JobStatus } })',
      '} | ConvertTo-Json -Depth 4 -Compress',
    ].join('\n');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, timeout: 20000 }, (err, out) => {
      try { resolve(JSON.parse(String(out).trim())); } catch { resolve(err ? { fallo: err.message } : null); }
    });
  });
}

function appCorriendoOtroSO() {
  return new Promise((resolve) => execFile('pgrep', ['-if', PROCESO.replace(/\.exe$/, '')], (err) => resolve(!err)));
}

function tcpResponde(host, puerto) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port: puerto });
    const fin = (ok, e) => { s.destroy(); resolve({ ok, e }); };
    s.setTimeout(4000, () => fin(false, 'no responde en 4 s (red o firewall)'));
    s.once('connect', () => fin(true));
    s.once('error', (e) => fin(false, e.code === 'ECONNREFUSED' ? `nada escucha en ${host}:${puerto}` : e.code === 'ENOTFOUND' ? `no se resuelve ${host} (DNS)` : e.code || e.message));
  });
}

let inicioApp = null; // hora de inicio de la app vista en la revisión anterior
let avisoPocoPapel = 0;

async function revisarComponentes() {
  const win = await consultarWindows();
  let corriendo;
  if (win && !win.fallo) {
    corriendo = !!win.app;
    if (corriendo && inicioApp && win.app !== inicioApp) {
      const hora = new Date(win.app).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      await enviar('error', { e: { m: `La aplicación se reinició (volvió a abrirse a las ${hora})`, src: 'agente', nv: 'warning', n: 1 } });
    }
    if (corriendo) inicioApp = win.app;
  } else {
    corriendo = process.platform === 'win32' ? false : await appCorriendoOtroSO();
  }
  marcar(estado.app, corriendo, corriendo ? '' : 'la aplicación no está abierta');

  const servicio = await tcpResponde(impresora.host, impresora.puerto);
  marcar(estado.servicio, servicio.ok, servicio.ok ? '' : servicio.e.replace(/^nada escucha en .*/, `nada escucha en ${impresora.host}:${impresora.puerto} (servicio detenido)`));

  if (estado.impresoraWindows) {
    if (!win || win.fallo) {
      marcar(estado.impresoraWindows, true, ''); // sin datos de Windows no se puede juzgar: no se marca como caída
    } else if (!win.impresora) {
      marcar(estado.impresoraWindows, false, `no está instalada en Windows con ese nombre`);
    } else {
      const { estado: est, error, offline } = win.impresora;
      const pegados = (win.trabajos || []).filter((t) => t.desde && Date.now() - Date.parse(t.desde) > 2 * 60e3);
      const problema = offline || est === 7 ? 'desconectada (Windows la marca sin conexión)'
        : ESTADO_ERROR[error] && error !== 3 ? ESTADO_ERROR[error]
          : pegados.length ? `${pegados.length} ${pegados.length === 1 ? 'ticket atascado' : 'tickets atascados'} en la cola de impresión hace más de 2 min`
            : '';
      marcar(estado.impresoraWindows, !problema, problema);
      if (error === 3 && Date.now() - avisoPocoPapel > 10 * 60e3) {
        avisoPocoPapel = Date.now();
        await enviar('error', { e: { m: `Impresora ${NOMBRE_IMPRESORA}: poco papel`, src: 'agente', nv: 'warning', n: 1 } });
      }
    }
  }

  await Promise.all(destinosApi.map(async (d) => {
    const r = await tcpResponde(d.host, d.puerto);
    marcar(estado[`red:${d.host}:${d.puerto}`], r.ok, r.e);
  }));
}

// ---- Tickets impresos (se cuentan las líneas del log; su contenido nunca se lee ni se envía) ----
const tickets = { hoy: 0, dia: '', ultimo: null, fallidas: 0 };
const diaLocal = (t) => new Date(t).toLocaleDateString('en-CA'); // AAAA-MM-DD en la hora del equipo
function contarTicket(t, fallida) {
  if (diaLocal(t) !== tickets.dia) { tickets.dia = diaLocal(t); tickets.hoy = 0; }
  if (fallida) { tickets.fallidas += 1; return; }
  tickets.hoy += 1;
  tickets.ultimo = Math.max(tickets.ultimo || 0, t);
}
// Lo de hoy + las fallidas desde el envío anterior (vuelven a cero).
function tomarTickets() {
  if (tickets.dia && tickets.dia !== diaLocal(Date.now())) { tickets.dia = diaLocal(Date.now()); tickets.hoy = 0; }
  const r = { hoy: tickets.hoy, h: tickets.ultimo ? Date.now() - tickets.ultimo : null, f: tickets.fallidas };
  tickets.fallidas = 0;
  return r;
}

// ---- Log de la app ----
// Formato de LoggerService: [2026-11-26 17:17:35.256] [ERROR  ] mensaje   (hora en UTC)
const LINEA = /^\[(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3})\] \[(\w+)\s*\] (.*)$/;
let posicion = null;

function leerNuevas() {
  let tam;
  try { tam = fs.statSync(LOG).size; } catch { return []; }
  // Primera vez: el archivo entero (la app lo rota al llegar a 1 MB), para contar los tickets de hoy.
  if (posicion === null) posicion = Math.max(0, tam - 2 * 1024 * 1024);
  if (tam < posicion) posicion = 0; // el log se rotó
  if (tam === posicion) return [];
  const fd = fs.openSync(LOG, 'r');
  const buf = Buffer.alloc(tam - posicion);
  fs.readSync(fd, buf, 0, buf.length, posicion);
  fs.closeSync(fd);
  const texto = buf.toString('utf8');
  const corte = texto.lastIndexOf('\n') + 1; // una línea a medio escribir se lee la próxima vez
  posicion += Buffer.byteLength(texto.slice(0, corte), 'utf8');
  return texto.slice(0, corte).split(/\r?\n/).map((l) => LINEA.exec(l)).filter(Boolean)
    .map(([, fecha, nivel, msg]) => ({ t: Date.parse(fecha.replace(' ', 'T') + 'Z'), nivel: nivel.toLowerCase(), msg }));
}

const TICKET_IMPRESO = /^Payload JSON impresion/i; // la app lo escribe al mandar cada ticket a imprimir
const IMPRESION_FALLIDA = /impresi[oó]n no fue exitosa/i;

async function procesarLog(primeraVez = false) {
  const ahora = Date.now();
  const todas = leerNuevas();
  for (const x of todas) {
    if (TICKET_IMPRESO.test(x.msg)) contarTicket(x.t, false);
    else if (IMPRESION_FALLIDA.test(x.msg) && ahora - x.t < RELEER_AL_INICIO_MS) contarTicket(x.t, true);
  }
  const entradas = todas.filter((x) => !TICKET_IMPRESO.test(x.msg) && (!primeraVez || ahora - x.t < RELEER_AL_INICIO_MS));
  if (entradas.some((x) => /aplicaci[oó]n udt iniciando/i.test(x.msg) && ahora - x.t < LEER_LOG_MS * 2)) {
    await enviar('hola', { carga: {} }); // la app se acaba de abrir (o reiniciar)
  }
  // Un reporte por mensaje distinto, con cuántas veces se repitió y hace cuánto fue la última.
  const grupos = new Map();
  for (const x of entradas.filter((e) => e.nivel === 'error' || e.nivel === 'warning')) {
    const msg = enmascarar(x.msg).slice(0, 300);
    const g = grupos.get(msg) || { msg, nivel: x.nivel, n: 0, t: 0 };
    g.n += 1;
    g.t = Math.max(g.t, x.t);
    grupos.set(msg, g);
  }
  for (const g of [...grupos.values()].sort((a, b) => b.t - a.t).slice(0, 8)) {
    await enviar('error', { e: { m: g.msg, src: path.basename(LOG), nv: g.nivel, n: g.n, h: Math.max(0, ahora - g.t) } });
  }
  if (grupos.size) console.log(`${new Date().toLocaleTimeString('es-CL')}  ${[...grupos.values()].reduce((s, g) => s + g.n, 0)} errores/avisos nuevos del log reportados`);
}

// ---- Ciclo ----
(async () => {
  console.log(`Agente de tótem → ${DESTINO}`);
  console.log(`  log: ${LOG}${fs.existsSync(LOG) ? '' : ' (todavía no existe)'}`);
  console.log(`  app: ${PROCESO} · servicio de impresión: ${impresora.host}:${impresora.puerto} · servidor: ${pagina}`);
  console.log(`  impresora de Windows: ${NOMBRE_IMPRESORA || '(no se vigila)'} · APIs: ${destinosApi.map((d) => `${d.host}:${d.puerto}`).join(', ') || '(ninguna en el config)'}`);
  await revisarComponentes();
  await enviar('hola', { carga: {} });
  await procesarLog(true);
  setInterval(() => procesarLog().catch((e) => console.error('Error leyendo el log:', e.message)), LEER_LOG_MS);
  setInterval(async () => {
    await revisarComponentes().catch(() => {});
    await enviar('latido');
  }, LATIDO_MS);
})();
