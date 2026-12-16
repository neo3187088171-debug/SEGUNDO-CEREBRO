/**
 * Segundo cerebro ⇄ Google Drive (buzón de sincronización), versión 2.
 *
 * La app del celular SUBE aquí su copia completa y también la BAJA cuando cambias
 * de celular. Todo queda en la hoja "Segundo cerebro - datos" de tu Drive:
 *   · datos            → la copia vigente (la lee también SOL, solo lectura)
 *   · meta             → cuándo se guardó, desde qué celular y cuántos elementos
 *   · copia-AAAA-MM-DD → la copia de cada uno de los últimos 7 días (por si algo sale mal)
 *   · archivo-AAAA-MM  → meses viejos que la app sacó del celular para no llenarlo
 *
 * Seguridad: sin la CLAVE nadie puede leer ni escribir. La clave vive en las
 * propiedades del script (nunca en este código). La hoja no se comparte con nadie.
 */
const VERSION = 2;
const NOMBRE_HOJA = 'Segundo cerebro - datos';
const TAM_PARTE = 45000;   // una celda admite máx. 50.000 caracteres
const COPIAS_DIARIAS = 7;  // cuántas copias de días anteriores se guardan
const ZONA = 'America/Bogota';

function configurar() {
  const p = PropertiesService.getScriptProperties();
  let id = p.getProperty('SHEET_ID');
  if (!id) {
    const ss = SpreadsheetApp.create(NOMBRE_HOJA);
    ss.getSheets()[0].setName('datos');
    ss.insertSheet('meta');
    id = ss.getId();
    p.setProperty('SHEET_ID', id);
  }
  let clave = p.getProperty('TOKEN');
  if (!clave) {
    clave = Utilities.getUuid().replace(/-/g, '');
    p.setProperty('TOKEN', clave);
  }
  Logger.log('Hoja: https://docs.google.com/spreadsheets/d/' + id);
  Logger.log('CLAVE para la app: ' + clave);
}

function doPost(e) {
  const p = PropertiesService.getScriptProperties();
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return salida({ ok: false, error: 'formato' }); }
  if (!body || body.token !== p.getProperty('TOKEN')) return salida({ ok: false, error: 'clave incorrecta' });

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (body.avisos) return salida(sincronizarAvisos_(body.avisos));
    const ss = SpreadsheetApp.openById(p.getProperty('SHEET_ID'));
    switch (body.accion || 'subir') {
      case 'estado':   return salida(Object.assign({ ok: true, version: VERSION }, leerMeta_(ss)));
      case 'bajar':    return salida(bajar_(ss));
      case 'archivar': return salida(archivar_(ss, body.mes, body.datos));
      case 'archivo':  return salida(leerArchivo_(ss, body.mes));
      case 'subir':    return salida(subir_(ss, body));
      default:         return salida({ ok: false, error: 'acción desconocida' });
    }
  } catch (err) {
    return salida({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() { return salida({ ok: true, servicio: 'segundo-cerebro-sync', version: VERSION }); }

function salida(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Copia vigente ---------- */
function leerMeta_(ss) {
  const meta = ss.getSheetByName('meta');
  if (!meta || meta.getLastRow() < 2) return { rev: 0, actualizado: '', dispositivo: '', elementos: 0 };
  const v = meta.getRange(2, 1, 1, 6).getValues()[0];
  const act = v[0] instanceof Date ? v[0].toISOString() : String(v[0] || '');
  return { actualizado: act, rev: Number(v[3]) || (act ? 1 : 0), dispositivo: String(v[4] || ''), elementos: Number(v[5]) || 0 };
}

function subir_(ss, body) {
  const json = String(body.backup || '');
  if (json.charAt(0) !== '{') return { ok: false, error: 'copia vacía' };
  const m = leerMeta_(ss);
  const forzar = body.forzar === true;
  // Otro celular guardó algo que este no ha visto: no lo piso sin preguntar.
  if (!forzar && m.rev > 0 && body.base != null && Number(body.base) < m.rev && m.dispositivo && m.dispositivo !== body.disp) {
    return { ok: false, conflicto: true, rev: m.rev, actualizado: m.actualizado, dispositivo: m.dispositivo, elementos: m.elementos };
  }
  // Una copia con muchos menos elementos que la guardada suele ser un celular vacío: la freno.
  const n = Number(body.elementos);
  if (!forzar && m.elementos >= 20 && n >= 0 && n < m.elementos * 0.5) {
    return { ok: false, protegido: true, rev: m.rev, actualizado: m.actualizado, dispositivo: m.dispositivo, elementos: m.elementos };
  }
  const hoja = ss.getSheetByName('datos') || ss.insertSheet('datos');
  guardarCopiaDelDia_(ss, hoja, m);
  escribirPartes_(hoja, json);
  const rev = m.rev + 1;
  const meta = ss.getSheetByName('meta') || ss.insertSheet('meta');
  meta.getRange(1, 1, 2, 6).setValues([
    ['actualizado', 'partes', 'caracteres', 'rev', 'dispositivo', 'elementos'],
    [new Date().toISOString(), Math.ceil(json.length / TAM_PARTE), json.length, rev, String(body.disp || ''), isFinite(n) ? n : '']
  ]);
  return { ok: true, rev: rev };
}

function bajar_(ss) {
  const hoja = ss.getSheetByName('datos');
  const json = hoja ? leerPartes_(hoja) : '';
  return Object.assign({ ok: true, version: VERSION, backup: json }, leerMeta_(ss));
}

/* Antes de pisar la copia de un día anterior, la guarda como copia-AAAA-MM-DD. */
function guardarCopiaDelDia_(ss, hoja, m) {
  if (!m.actualizado || hoja.getLastRow() < 2) return;
  const diaCopia = Utilities.formatDate(new Date(m.actualizado), ZONA, 'yyyy-MM-dd');
  const hoy = Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd');
  if (diaCopia === hoy) return;
  const nombre = 'copia-' + diaCopia;
  if (!ss.getSheetByName(nombre)) hoja.copyTo(ss).setName(nombre).hideSheet();
  const copias = ss.getSheets().filter(function (s) { return /^copia-\d{4}-\d{2}-\d{2}$/.test(s.getName()); })
    .sort(function (a, b) { return a.getName() < b.getName() ? 1 : -1; });
  copias.slice(COPIAS_DIARIAS).forEach(function (s) { ss.deleteSheet(s); });
}

/* ---------- Meses archivados ---------- */
function archivar_(ss, mes, datos) {
  if (!/^\d{4}-\d{2}$/.test(String(mes || '')) || !datos || typeof datos !== 'object') return { ok: false, error: 'archivo inválido' };
  const nombre = 'archivo-' + mes;
  let hoja = ss.getSheetByName(nombre);
  let previo = { mapas: {}, items: [] };
  if (hoja) { try { previo = JSON.parse(leerPartes_(hoja)) || previo; } catch (e) {} }
  else hoja = ss.insertSheet(nombre).hideSheet();
  // Une lo nuevo con lo que ya estaba archivado (nunca borra nada).
  const mapas = previo.mapas || {};
  Object.keys(datos.mapas || {}).forEach(function (k) { mapas[k] = Object.assign(mapas[k] || {}, datos.mapas[k]); });
  const porId = {};
  (previo.items || []).concat(datos.items || []).forEach(function (i) { if (i && i.id) porId[i.id] = i; });
  const unido = { mes: mes, actualizado: new Date().toISOString(), mapas: mapas, items: Object.keys(porId).map(function (k) { return porId[k]; }) };
  escribirPartes_(hoja, JSON.stringify(unido));
  return { ok: true, mes: mes, items: unido.items.length };
}

function leerArchivo_(ss, mes) {
  const hoja = ss.getSheetByName('archivo-' + mes);
  if (!hoja) return { ok: false, error: 'ese mes no está archivado' };
  return { ok: true, mes: mes, datos: JSON.parse(leerPartes_(hoja)) };
}

/* ---------- Partes de texto en la hoja ---------- */
function escribirPartes_(hoja, json) {
  const filas = [];
  // Prefijo "~" para que Sheets nunca interprete un trozo como fórmula o número.
  for (let i = 0; i < json.length; i += TAM_PARTE) filas.push([filas.length + 1, '~' + json.slice(i, i + TAM_PARTE)]);
  hoja.clearContents();
  hoja.getRange(1, 1, 1, 2).setValues([['parte', 'json']]);
  if (filas.length) hoja.getRange(2, 1, filas.length, 2).setValues(filas);
}

function leerPartes_(hoja) {
  const n = hoja.getLastRow() - 1;
  if (n < 1) return '';
  return hoja.getRange(2, 2, n, 1).getValues().map(function (r) { return String(r[0]).replace(/^~/, ''); }).join('');
}


/* ---------- Avisos en Google Calendar ----------
   La app manda la lista de avisos que vienen; aquí se crean como eventos con
   recordatorio en un calendario propio. El celular los suena aunque la app esté cerrada. */
const CAL_NOMBRE = 'Segundo cerebro (avisos)';
function calendario_() {
  const c = CalendarApp.getCalendarsByName(CAL_NOMBRE);
  return c.length ? c[0] : CalendarApp.createCalendar(CAL_NOMBRE, { summary: 'Avisos de tu segundo cerebro', color: CalendarApp.Color.YELLOW });
}
function sincronizarAvisos_(avisos) {
  const cal = calendario_();
  const ahora = new Date();
  const fin = new Date(ahora.getTime() + 15 * 24 * 3600 * 1000);
  const lista = (avisos || []).filter(function (a) { return a && a.id && a.at > ahora.getTime() + 30000 && a.at < fin.getTime(); }).slice(0, 400);
  const quiero = {};
  lista.forEach(function (a) { quiero[a.id + '|' + a.at + '|' + a.t] = a; });
  let borrados = 0, creados = 0;
  cal.getEvents(ahora, fin).forEach(function (ev) {
    const k = ev.getTag('k');
    if (k && quiero[k]) { delete quiero[k]; } else { ev.deleteEvent(); borrados++; }
  });
  const faltan = Object.keys(quiero);
  faltan.slice(0, 120).forEach(function (k) {
    const a = quiero[k];
    const ev = cal.createEvent(a.t, new Date(a.at), new Date(a.at + 5 * 60000), { description: a.b || '' });
    ev.removeAllReminders();
    ev.addPopupReminder(0);
    ev.setTag('k', k);
    creados++;
  });
  return { ok: true, creados: creados, borrados: borrados, pendientes: Math.max(0, faltan.length - 120), total: lista.length };
}
function autorizarCalendario() {
  const cal = calendario_();
  Logger.log('Calendario listo: ' + cal.getName());
}
