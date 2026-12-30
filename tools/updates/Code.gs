/**
 * בקשות עדכון לאתר בארבור: הקליטה.
 * רץ בחשבון הגוגל של בארבור, כאפליקציית אינטרנט שהעמוד countrybarbour.co.il/update שולח אליה.
 * כל בקשה: תיקייה בדרייב עם הקבצים, שורה בגיליון, ומייל לדניאל עם קישור לאישור.
 * אחרי שהעדכון באתר, דניאל לוחץ במסך האישור, והמגיש מקבל הודעה: במייל לבד, או בוואטסאפ שנפתח מוכן.
 * ההרשאה לדרייב מוגבלת לקבצים שהסקריפט עצמו יצר (drive.file). הוא לא רואה שום דבר אחר בדרייב.
 * הגדרות (Script properties): APPROVER = המייל שמקבל את הבקשות. ROOT ו-SHEET נוצרים לבד בהרצת setup.
 */
var ORIGINS = ['https://countrybarbour.co.il', 'https://www.countrybarbour.co.il'];
var PAGE = 'https://countrybarbour.co.il/update.html';
var DEPTS = { pool: 'הבריכה', swim: 'בית הספר למקצועות המים', tots: 'מרכז הגיל הרך', dance: 'האקדמיה למחול', youth: 'מרכז הנוער',
  sport: 'מרכז הספורט', pilates: 'פילאטיס מכשירים', music: 'הקונסרבטוריון', culture: 'מרכז התרבות', library: 'הספרייה',
  enrich: 'חוגי העשרה', together: 'ביחד בבארבור', groups: 'קבוצות בקהילה', general: 'כללי' };
var HEAD = ['התקבל', 'מחלקה', 'שם', 'תפקיד', 'לבירורים', 'העדכון', 'קבצים', 'תיקייה', 'מצב', 'אושר', 'מזהה'];
var MAX_FILES = 20, MAX_BYTES = 2147483648, MAX_DAY = 150, ATTACH_MAX = 15 * 1024 * 1024;
var P = PropertiesService.getScriptProperties();

/** מריצים פעם אחת: יוצר את התיקייה ואת הגיליון */
function setup() {
  if (!P.getProperty('APPROVER')) throw new Error('חסר APPROVER בהגדרות הסקריפט');
  if (!P.getProperty('ROOT')) {
    var root = Drive.Files.create({ name: 'בקשות עדכון לאתר', mimeType: 'application/vnd.google-apps.folder' });
    P.setProperty('ROOT', root.id);
  }
  if (!P.getProperty('SHEET')) {
    var f = Drive.Files.create({ name: 'בקשות עדכון לאתר: מעקב', mimeType: 'application/vnd.google-apps.spreadsheet', parents: [P.getProperty('ROOT')] });
    var gid = Sheets.Spreadsheets.get(f.id).sheets[0].properties.sheetId;
    Sheets.Spreadsheets.batchUpdate({ requests: [
      { updateSheetProperties: { properties: { sheetId: gid, title: 'בקשות', rightToLeft: true, gridProperties: { frozenRowCount: 1 } }, fields: 'title,rightToLeft,gridProperties.frozenRowCount' } },
      { repeatCell: { range: { sheetId: gid, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } },
      { repeatCell: { range: { sheetId: gid }, cell: { userEnteredFormat: { wrapStrategy: 'WRAP', verticalAlignment: 'TOP' } }, fields: 'userEnteredFormat(wrapStrategy,verticalAlignment)' } },
      { updateDimensionProperties: { range: { sheetId: gid, dimension: 'COLUMNS', startIndex: 5, endIndex: 6 }, properties: { pixelSize: 420 }, fields: 'pixelSize' } }
    ] }, f.id);
    Sheets.Spreadsheets.Values.update({ values: [HEAD] }, f.id, 'A1', { valueInputOption: 'RAW' });
    P.setProperty('SHEET', f.id);
  }
  // גיליון מהגרסה הראשונה, בלי עמודת תפקיד: מוסיף אותה אחרי השם
  var sid = P.getProperty('SHEET'), head = (Sheets.Spreadsheets.Values.get(sid, 'A1:K1').values || [[]])[0];
  if (head[2] === 'שם' && head[3] === 'לבירורים') {
    var g = Sheets.Spreadsheets.get(sid).sheets[0].properties.sheetId;
    Sheets.Spreadsheets.batchUpdate({ requests: [{ insertDimension: { range: { sheetId: g, dimension: 'COLUMNS', startIndex: 3, endIndex: 4 }, inheritFromBefore: true } }] }, sid);
    Sheets.Spreadsheets.Values.update({ values: [HEAD] }, sid, 'A1', { valueInputOption: 'RAW' });
  }
  Logger.log('מוכן. תיקייה: %s גיליון: %s', P.getProperty('ROOT'), P.getProperty('SHEET'));
}

function doGet() { return ContentService.createTextOutput('ok'); }

function doPost(e) {
  var out;
  try {
    var q = JSON.parse(e.postData.contents);
    if (ORIGINS.indexOf(q.origin) < 0) throw new Error('origin');
    var fn = { start: start_, file: file_, finish: finish_, get: get_, approve: approve_, done: done_ }[q.action];
    if (!fn) throw new Error('action');
    out = fn(q); out.ok = true;
  } catch (err) {
    console.error(err && err.stack || err);
    out = { ok: false, error: err && err.message === 'gone' ? 'gone' : 'server' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function clean_(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n); }
function data_(q) {
  var d = { dept: DEPTS[q.dept] ? q.dept : '', text: clean_(q.text, 20000), name: clean_(q.name, 80).replace(/\s+/g, ' '), role: clean_(q.role, 80).replace(/\s+/g, ' '), contact: clean_(q.contact, 120).replace(/\s+/g, ' ') };
  if (!d.dept || !d.name || !d.contact || q.website) throw new Error('fields');
  return d;
}
function rand_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }

function start_(q) {
  var d = data_(q), day = Utilities.formatDate(new Date(), 'Asia/Jerusalem', 'yyyy-MM-dd'), c = CacheService.getScriptCache();
  var n = Number(c.get('n' + day) || 0); if (n >= MAX_DAY) throw new Error('limit'); c.put('n' + day, String(n + 1), 21600);
  var folder = Drive.Files.create({ name: day + ' ' + DEPTS[d.dept] + ', ' + d.name, mimeType: 'application/vnd.google-apps.folder',
    parents: [P.getProperty('ROOT')], appProperties: { k: rand_(), s: 'open' } });
  return { id: folder.id };
}
/** תיקיית הבקשה, רק אם הסקריפט יצר אותה בתוך תיקיית הבקשות */
function folder_(id) {
  if (!/^[\w-]{10,80}$/.test(String(id))) throw new Error('gone');
  var f;
  try { f = Drive.Files.get(id, { fields: 'id,name,parents,trashed,webViewLink,appProperties' }); } catch (x) { throw new Error('gone'); }
  if (f.trashed || !f.appProperties || !f.appProperties.k || (f.parents || []).indexOf(P.getProperty('ROOT')) < 0) throw new Error('gone');
  return f;
}
function inside_(id) {
  return (Drive.Files.list({ q: "'" + id + "' in parents and trashed=false", fields: 'files(id,name,size,mimeType,webViewLink)', pageSize: 100, orderBy: 'createdTime' }).files) || [];
}

/** פותח העלאה ישירה לדרייב לקובץ אחד. הדפדפן של השולח מעלה לכתובת הזו, ולה בלבד */
function file_(q) {
  var f = folder_(q.id), m = q.file || {}, size = Number(m.size);
  if (f.appProperties.s === 'sent') throw new Error('gone');
  if (!(size > 0 && size <= MAX_BYTES) || inside_(f.id).length >= MAX_FILES + 5) throw new Error('file');
  var type = /^[\w.+-]+\/[\w.+-]+$/.test(m.type) ? m.type : 'application/octet-stream';
  var r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id', {
    method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(size), Origin: q.origin },
    payload: JSON.stringify({ name: clean_(m.name, 200) || 'קובץ', parents: [f.id] }) });
  var h = r.getHeaders(), url = h.Location || h.location;
  if (r.getResponseCode() !== 200 || !url) throw new Error('session ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
  return { url: url };
}

function finish_(q) {
  var d = data_(q), f = folder_(q.id), lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    f = folder_(q.id);
    var state = f.appProperties.s;
    if (state === 'sent') return {};                       // כבר נקלטה: ניסיון חוזר אחרי ניתוק לא יוצר כפילות
    var got = (q.files || []).slice(0, MAX_FILES).map(function (w) {
      var x = Drive.Files.get(String(w.id), { fields: 'id,name,size,webViewLink,parents' });
      if ((x.parents || []).indexOf(f.id) < 0 || Number(x.size) !== Number(w.size)) throw new Error('missing file');
      return x;
    });
    if (!d.text && !got.length) throw new Error('empty');
    var when = Utilities.formatDate(new Date(), 'Asia/Jerusalem', 'd.M.yyyy HH:mm');
    if (state === 'open') {
      Sheets.Spreadsheets.Values.append({ values: [[when, DEPTS[d.dept], d.name, d.role, d.contact, d.text, got.map(function (x) { return x.name; }).join('\n'), f.webViewLink, 'ממתין לאישור', '', f.id]] },
        P.getProperty('SHEET'), 'A1', { valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' });
      Drive.Files.update({ appProperties: { s: 'logged' } }, f.id);
    }
    mail_(d, f, got, when);
    Drive.Files.update({ appProperties: { s: 'sent' } }, f.id);   // רק אחרי שהמייל יצא. אם הוא נכשל, השולח רואה שגיאה והניסיון הבא ישלח אותו
  } finally { lock.releaseLock(); }
  return {};
}

function esc_(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function mail_(d, f, files, when) {
  var link = PAGE + '#ok=' + f.id + '.' + f.appProperties.k, isMail = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(d.contact);
  var tel = d.contact.replace(/[^\d+]/g, ''), total = files.reduce(function (s, x) { return s + Number(x.size || 0); }, 0);
  var blobs = [];
  if (files.length && total <= ATTACH_MAX) blobs = files.map(function (x) {
    return UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + x.id + '?alt=media', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }).getBlob().setName(x.name);
  });
  var font = "font-family:Heebo,Arial,sans-serif;", list = files.map(function (x) {
    return '<li style="margin:0 0 6px"><a href="' + esc_(x.webViewLink) + '" style="color:#336299">' + esc_(x.name) + '</a></li>'; }).join('');
  var html = '<div dir="rtl" style="' + font + 'color:#16202b;max-width:600px;margin:0 auto;font-size:17px;line-height:1.6">'
    + '<div style="border-top:8px solid #336299;padding:26px 0 6px;font-size:26px;font-weight:800;line-height:1.25">עדכון חדש לאתר: ' + esc_(DEPTS[d.dept]) + '</div>'
    + '<div style="color:#4d5a67">' + esc_(d.name) + (d.role ? ', ' + esc_(d.role) : '') + '<br>' + esc_(when) + '<br>לבירורים: <a style="color:#336299" href="' + (isMail ? 'mailto:' + esc_(d.contact) : 'tel:' + esc_(tel)) + '">' + esc_(d.contact) + '</a></div>'
    + '<div style="white-space:pre-wrap;background:#f3f6f9;padding:18px 20px;margin:20px 0">' + (esc_(d.text) || 'בלי טקסט, רק קבצים.') + '</div>'
    + (list ? '<div style="font-weight:700">קבצים</div><ul style="padding:0 20px;margin:6px 0 20px">' + list + '</ul>' : '')
    + '<a href="' + link + '" style="display:inline-block;background:#336299;color:#ffffff;font-weight:700;font-size:19px;text-decoration:none;padding:14px 30px">לאישור הבקשה</a>'
    + '<p style="color:#4d5a67;font-size:15px;margin:22px 0"><a style="color:#4d5a67" href="' + esc_(f.webViewLink) + '">תיקיית הבקשה</a> &nbsp; <a style="color:#4d5a67" href="https://docs.google.com/spreadsheets/d/' + P.getProperty('SHEET') + '">כל הבקשות</a></p></div>';
  var m = { to: P.getProperty('APPROVER'), name: 'עדכוני האתר, בארבור', subject: 'עדכון לאתר: ' + DEPTS[d.dept] + ', ' + d.name, htmlBody: html,
    body: DEPTS[d.dept] + '\n' + d.name + (d.role ? ', ' + d.role : '') + '\n' + d.contact + '\n\n' + d.text + '\n\nלאישור: ' + link + '\nהקבצים: ' + f.webViewLink };
  if (isMail) m.replyTo = d.contact;
  if (blobs.length) m.attachments = blobs;
  try { MailApp.sendEmail(m); }
  catch (x) { console.error(x); delete m.attachments; MailApp.sendEmail(m); }   // למשל סוג קובץ שג׳ימייל חוסם: שולחים עם קישורים בלבד
}

/* ---------- אישור ---------- */
function auth_(q) { var f = folder_(q.id); if (!q.key || q.key !== f.appProperties.k) throw new Error('gone'); return f; }
function row_(id) {
  var v = Sheets.Spreadsheets.Values.get(P.getProperty('SHEET'), 'A2:K').values || [];
  for (var i = v.length - 1; i >= 0; i--) if (v[i][10] === id) return { n: i + 2, v: v[i] };
  throw new Error('gone');
}
function view_(f) {
  var r = row_(f.id).v, k = Object.keys(DEPTS).filter(function (x) { return DEPTS[x] === r[1]; })[0] || 'general';
  return { when: r[0], dept: k, deptName: r[1], name: r[2], role: r[3] || '', contact: r[4], text: r[5] || '', approved: r[9] || '', done: f.appProperties.done || '', reach: reach_(r[2], r[4], k),
    files: inside_(f.id).map(function (x) { return { name: x.name, url: x.webViewLink }; }) };
}
function get_(q) { return view_(auth_(q)); }
function approve_(q) {
  var f = auth_(q), r = row_(f.id);
  if (!r.v[9]) Sheets.Spreadsheets.Values.update({ values: [['אושר', Utilities.formatDate(new Date(), 'Asia/Jerusalem', 'd.M.yyyy HH:mm')]] }, P.getProperty('SHEET'), 'I' + r.n + ':J' + r.n, { valueInputOption: 'RAW' });
  return view_(f);
}

/* ---------- הודעה למגיש אחרי שהעדכון באתר ---------- */
var DONE = 'בקשתך אושרה ועודכנה באתר';
/** איך מגיעים למגיש: מייל נשלח מכאן, ולנייד נפתח וואטסאפ עם הטקסט */
function reach_(name, contact, dept) {
  var c = String(contact || ''), mail = (c.match(/[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+/) || [''])[0];
  var tel = ((c.replace(mail, '').match(/\+?\d[\d\s().-]{7,}\d/) || [''])[0]).replace(/\D/g, '').replace(/^00/, '').replace(/^972/, '0').replace(/^00/, '0');
  var first = String(name || '').trim().split(/\s+/)[0], link = 'https://countrybarbour.co.il/' + (dept === 'general' ? '' : dept + '.html');
  var text = 'היי ' + first + ', ' + DONE + ': ' + link;
  return { mail: mail, link: link, first: first, text: text, wa: !mail && /^05\d{8}$/.test(tel) ? 'https://wa.me/972' + tel.slice(1) + '?text=' + encodeURIComponent(text) : '' };
}
function done_(q) {
  auth_(q);
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var f = auth_(q), r = row_(f.id), v = view_(f);
    if (!v.approved) throw new Error('not approved');
    if (v.done) return v;                                    // כבר נשלחה: לחיצה נוספת לא שולחת שוב
    if (v.reach.mail) MailApp.sendEmail({ to: v.reach.mail, name: 'עדכוני האתר, בארבור', subject: DONE, body: v.reach.text,
      htmlBody: '<div dir="rtl" style="font-family:Heebo,Arial,sans-serif;color:#16202b;max-width:600px;margin:0 auto;font-size:18px;line-height:1.6">'
        + '<div style="border-top:8px solid #336299;padding-top:26px">היי ' + esc_(v.reach.first) + ',</div>'
        + '<div style="font-size:26px;font-weight:800;line-height:1.3;margin:6px 0 22px">' + DONE + '</div>'
        + '<a href="' + v.reach.link + '" style="display:inline-block;background:#336299;color:#ffffff;font-weight:700;text-decoration:none;padding:14px 30px">לעמוד באתר</a></div>' });
    var when = Utilities.formatDate(new Date(), 'Asia/Jerusalem', 'd.M.yyyy HH:mm');
    Drive.Files.update({ appProperties: { done: when } }, f.id);
    Sheets.Spreadsheets.Values.update({ values: [['עודכן באתר']] }, P.getProperty('SHEET'), 'I' + r.n, { valueInputOption: 'RAW' });
    v.done = when; return v;
  } finally { lock.releaseLock(); }
}
