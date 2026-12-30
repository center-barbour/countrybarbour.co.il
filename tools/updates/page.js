(function () {
  'use strict';
  var CFG = {{CFG}};
  var MAXF = 20, MAXB = 2 * 1024 * 1024 * 1024;
  var $ = function (id) { return document.getElementById(id); };
  var body = document.body, form = $('f'), list = $('files'), pick = $('pick');
  var RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var files = [], busy = false, seq = 0;
  var ls = { get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
             set: function (k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

  /* ---------- הצד המצולם: הסרטון, ואחרי בחירה הצילום והצבע של המחלקה ---------- */
  var drone = $('drone'), ph = $('ph'), pp = $('pp'), side = document.querySelector('.u-side'), deptCls = '';
  var wide = window.matchMedia('(min-width:1001px)');
  function droneOn(on) {
    if (on) { if (!drone.src) drone.src = 'm/drone.mp4'; var p = drone.play(); if (p && p.catch) p.catch(function () { side.classList.add('paused'); }); }
    else drone.pause();
    side.classList.toggle('paused', !on);
    pp.setAttribute('aria-label', on ? 'עצירת הסרטון' : 'הפעלת הסרטון');
  }
  pp.addEventListener('click', function () { droneOn(drone.paused); });
  function paint(k) {
    var d = CFG.depts[k];
    if (deptCls) body.classList.remove(deptCls);
    deptCls = d ? (k === 'general' ? 'u-t-general' : 't-' + k) : '';
    if (deptCls) body.classList.add(deptCls);
    body.classList.toggle('picked', !!d);
    var t = d ? 'מה חדש ' + d.b + '?' : 'מה חדש אצלכם?';
    $('h1').textContent = t; $('h1').classList.toggle('long', t.length > 22);
    if (d) {
      var im = new Image();
      im.onload = function () { if (current() !== k && !body.classList.contains('rv')) return; ph.src = im.src; ph.style.objectPosition = d.pos || ''; ph.classList.add('on'); drone.classList.remove('on'); drone.pause(); };
      im.src = 'm/' + d.img + '.jpg'; pp.hidden = true;
    } else {
      ph.classList.remove('on'); drone.classList.add('on');
      pp.hidden = !wide.matches || RM; if (!pp.hidden) droneOn(true);
    }
  }
  function current() { var r = form.querySelector('input[name=dept]:checked'); return r ? r.value : ''; }
  $('picks').addEventListener('change', function () { paint(current()); err('dept', false); });
  /* בטלפון: אחרי הבחירה נשארת רק המחלקה שנבחרה, והטופס מתקצר */
  var phone = window.matchMedia('(max-width:760px)');
  function fold(on) { on = on && phone.matches && !!current(); $('picks').classList.toggle('one', on); $('swap').hidden = !on; }
  $('picks').addEventListener('click', function (e) { if (e.target.name === 'dept' && e.detail) setTimeout(function () { fold(true); }, 260); });
  $('swap').addEventListener('click', function () { fold(false); form.querySelector('input[name=dept]:checked').focus({ preventScroll: true }); });

  /* ---------- צירוף ---------- */
  var ACC = { image: 'image/*', video: 'video/*', any: '' };
  document.querySelectorAll('[data-add]').forEach(function (b) {
    b.addEventListener('click', function () {
      var a = ACC[b.dataset.add]; if (a) pick.accept = a; else pick.removeAttribute('accept');
      pick.click();
    });
  });
  pick.addEventListener('change', function () { add(pick.files); pick.value = ''; });
  function size(n) { return n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' ג״ב' : n >= 1048576 ? (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' מ״ב' : Math.max(1, Math.round(n / 1024)) + ' ק״ב'; }
  function el(t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; }
  function add(fl) {
    if (busy) return;
    var msg = '';
    Array.prototype.forEach.call(fl, function (f) {
      if (!f.size) { msg = 'הקובץ "' + f.name + '" ריק ולא צורף. אם זו תיקייה, צרפו את הקבצים שבתוכה.'; return; }
      if (f.size > MAXB) { msg = 'הקובץ "' + f.name + '" גדול מ־2 ג״ב ולא צורף.'; return; }
      if (files.length >= MAXF) { msg = 'אפשר לצרף עד ' + MAXF + ' קבצים בבקשה אחת.'; return; }
      if (files.some(function (o) { return o.f.name === f.name && o.f.size === f.size && o.f.lastModified === f.lastModified; })) return;
      var o = { f: f, id: ++seq, sent: 0, key: '' }; files.push(o); row(o);
    });
    err('text', !!msg, msg);
    $('live').textContent = files.length ? 'מצורפים ' + files.length + ' קבצים' : '';
  }
  function row(o) {
    var li = el('li'), th = el('div', 'th'), ext = (o.f.name.split('.').pop() || '').slice(0, 5).toUpperCase();
    if (ext === o.f.name.toUpperCase()) ext = '';
    th.textContent = ext; th.setAttribute('aria-hidden', 'true');
    if (/^(image|video)\//.test(o.f.type)) {
      var v = o.f.type[0] === 'v', m = document.createElement(v ? 'video' : 'img'); o.url = URL.createObjectURL(o.f);
      if (v) { m.muted = true; m.preload = 'metadata'; m.playsInline = true; m.src = o.url + '#t=0.1'; } else { m.alt = ''; m.src = o.url; }
      m.onerror = function () { m.remove(); if (!th.textContent) th.textContent = ext; };
      m[v ? 'onloadeddata' : 'onload'] = function () { th.textContent = ''; th.appendChild(m); };
    }
    var tx = el('div'), rm = el('button'); rm.type = 'button'; rm.setAttribute('aria-label', 'הסרת ' + o.f.name);
    rm.innerHTML = '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15"/></svg>';
    rm.addEventListener('click', function () {
      if (busy) return;
      files = files.filter(function (x) { return x !== o; }); if (o.url) URL.revokeObjectURL(o.url);
      li.remove(); $('live').textContent = 'הקובץ הוסר'; $('text').focus({ preventScroll: true });
    });
    tx.appendChild(el('span', 'nm', o.f.name)); tx.appendChild(el('span', 'sz', size(o.f.size)));
    o.bar = el('div', 'p'); li.append(th, tx, rm, o.bar); list.appendChild(li);
  }
  /* גרירה לכל מקום בעמוד, והדבקת תמונה */
  var depth = 0;
  function hasF(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') > -1 && !form.hidden; }
  addEventListener('dragenter', function (e) { if (hasF(e)) { e.preventDefault(); depth++; body.classList.add('dragging'); } });
  addEventListener('dragover', function (e) { if (hasF(e)) e.preventDefault(); });
  addEventListener('dragleave', function (e) { if (hasF(e) && --depth <= 0) { depth = 0; body.classList.remove('dragging'); } });
  addEventListener('drop', function (e) { depth = 0; body.classList.remove('dragging'); if (hasF(e)) { e.preventDefault(); add(e.dataTransfer.files); } });
  addEventListener('paste', function (e) { var c = e.clipboardData; if (!form.hidden && c && c.files && c.files.length && !c.getData('text/plain')) { e.preventDefault(); add(c.files); } });

  /* ---------- בדיקת השדות ---------- */
  function err(k, on, msg) {
    var p = $('e-' + k), i = $(k); if (msg) p.textContent = msg; p.hidden = !on;
    if (i && i.classList.contains('in')) { if (on && k !== 'text' || on && !msg) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); }
  }
  function okContact(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || v.replace(/\D/g, '').length >= 9; }
  var val = function (id) { return $(id).value.trim(); };
  function check() {
    var bad = [];
    function t(k, isBad, focus, msg) { err(k, isBad, msg); if (isBad) bad.push(focus); }
    t('dept', !current(), form.querySelector('input[name=dept]'));
    t('text', !val('text') && !files.length, $('text'), 'כתבו מה לעדכן, או צרפו קובץ.');
    if (!val('text') && !files.length) $('text').setAttribute('aria-invalid', 'true');
    t('name', !val('name'), $('name'));
    t('role', !val('role'), $('role'));
    t('contact', !okContact(val('contact')), $('contact'));
    if (bad[0]) { bad[0].focus({ preventScroll: true }); (bad[0].closest('fieldset') || bad[0]).scrollIntoView({ block: 'center', behavior: RM ? 'auto' : 'smooth' }); }
    return !bad.length;
  }
  $('text').addEventListener('input', function () { err('text', false); try { sessionStorage.setItem('upd-text', this.value); } catch (e) {} });
  $('name').addEventListener('input', function () { err('name', false); });
  $('role').addEventListener('input', function () { err('role', false); });
  $('contact').addEventListener('input', function () { err('contact', false); });

  /* ---------- שליחה ---------- */
  function api(o) {
    o.origin = location.origin;
    return fetch(CFG.endpoint, { method: 'POST', body: JSON.stringify(o), redirect: 'follow' })   /* גוף טקסט פשוט: בלי בקשת בדיקה מקדימה של הדפדפן */
      .then(function (r) { return r.json(); }).then(function (j) { if (!j.ok) throw new Error(j.error || 'server'); return j; });
  }
  function put(url, o) {
    return new Promise(function (ok, no) {
      var x = new XMLHttpRequest(); x.open('PUT', url);
      x.upload.onprogress = function (e) { o.sent = e.loaded; progress(); };
      x.onload = function () { var r = null; try { r = JSON.parse(x.responseText); } catch (e) {}
        if ((x.status === 200 || x.status === 201) && r && r.id) { o.sent = o.f.size; o.done = r.id; progress(); ok(); } else no(new Error('upload ' + x.status)); };
      x.onerror = x.onabort = function () { no(new Error('network')); };
      x.send(o.f);
    });
  }
  function progress() {
    var tot = 0, s = 0; files.forEach(function (o) { tot += o.f.size; s += Math.min(o.sent, o.f.size); o.bar.style.transform = 'scaleX(' + Math.min(1, o.sent / o.f.size) + ')'; });
    var pc = tot ? Math.floor(s / tot * 100) : 0;
    $('fill').style.transform = 'scaleX(' + pc / 100 + ')';
    $('send-t').textContent = !pc ? 'שולחים…' : pc < 100 ? 'שולחים… ' + pc + '%' : 'עוד רגע…';
  }
  function meta(o) { return { name: o.f.name, type: o.f.type || 'application/octet-stream', size: o.f.size }; }
  var req = null;   /* הבקשה הפתוחה. נשמרת בין ניסיונות, כדי שקובץ שכבר עלה לא יעלה שוב */
  function upload(o, tries) {
    if (o.done) return Promise.resolve();
    o.sent = 0;
    return api({ action: 'file', id: req.id, file: meta(o) }).then(function (j) { return put(j.url, o); })
      .catch(function (e) { if (tries > 1) return new Promise(function (r) { setTimeout(r, 1500); }).then(function () { return upload(o, tries - 1); }); throw e; });
  }
  function lock(on) {
    busy = on; body.classList.toggle('sending', on); $('send').setAttribute('aria-disabled', on);
    form.querySelectorAll('.lockable input,.lockable textarea,.lockable button').forEach(function (n) { n.disabled = on; });
    if (on) progress(); else { $('send-t').textContent = 'שליחת העדכון'; $('fill').style.transform = ''; }
  }
  addEventListener('beforeunload', function (e) { if (busy) { e.preventDefault(); e.returnValue = ''; } });

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (busy || !check()) return;
    var data = { dept: current(), text: val('text'), name: val('name'), role: val('role'), contact: val('contact'), website: $('website').value };
    $('fail').hidden = true; lock(true); $('live').textContent = 'שולחים את העדכון';
    var run = CFG.demo ? demo() : (req ? Promise.resolve() : api(Object.assign({ action: 'start' }, data)).then(function (j) { req = { id: j.id }; }))
      .then(function () { return files.reduce(function (p, o) { return p.then(function () { return upload(o, 3); }); }, Promise.resolve()); })
      .then(function () { return api(Object.assign({ action: 'finish', id: req.id, files: files.map(function (o) { return { id: o.done, size: o.f.size }; }) }, data)); });
    run.then(function () {
      lock(false); req = null;
      ls.set('upd-me', { name: data.name, role: data.role, contact: data.contact, dept: data.dept });
      try { sessionStorage.removeItem('upd-text'); } catch (e) {}
      form.hidden = true; $('thanks').hidden = false; body.classList.add('done');
      $('h1').textContent = data.dept === 'general' ? 'בארבור' : CFG.depts[data.dept].name; $('sub').hidden = true;
      $('ty').focus({ preventScroll: true }); scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' });
    }).catch(function (e) {
      if (window.console) console.warn('update form:', e && e.message);
      if (e && e.message === 'gone') { req = null; files.forEach(function (o) { o.done = ''; }); }
      lock(false); files.forEach(function (o) { if (!o.done) { o.sent = 0; o.bar.style.transform = ''; } });
      $('fail-mail').href = 'mailto:' + CFG.mail + '?subject=' + encodeURIComponent('עדכון לאתר: ' + CFG.depts[data.dept].name) + '&body=' + encodeURIComponent(data.text.slice(0, 1500) + '\n\n' + data.name + ', ' + data.role + '\n' + data.contact);
      $('fail').hidden = false; $('fail').scrollIntoView({ block: 'nearest' });
    });
  });
  function demo() { return new Promise(function (ok) { var n = 0, t = setInterval(function () { n += .07; files.forEach(function (o) { o.sent = Math.min(1, n) * o.f.size; }); progress(); if (n >= 1.15) { clearInterval(t); ok(); } }, 110); }); }

  $('again').addEventListener('click', function () {
    files.forEach(function (o) { if (o.url) URL.revokeObjectURL(o.url); }); files = []; list.textContent = ''; $('text').value = '';
    $('thanks').hidden = true; form.hidden = false; $('sub').hidden = false; body.classList.remove('done'); known(); $('text').focus();
  });

  /* מי ששלח פעם אחת לא צריך להקליד שוב את הפרטים. נשמר רק בדפדפן שלו */
  function known() {
    var me = ls.get('upd-me'); $('notme').hidden = !me; if (!me) return;
    $('name').value = me.name || ''; $('role').value = me.role || ''; $('contact').value = me.contact || '';
    var r = form.querySelector('input[name=dept][value="' + String(me.dept).replace(/[^a-z]/g, '') + '"]'); if (r) { r.checked = true; paint(me.dept); fold(true); }
  }
  $('notme').addEventListener('click', function () {
    ls.set('upd-me', null); $('name').value = $('role').value = $('contact').value = ''; this.hidden = true;
    var r = form.querySelector('input[name=dept]:checked'); if (r) r.checked = false; fold(false); paint(''); $('name').focus();
  });

  /* ---------- מסך האישור: נפתח רק מהקישור שבמייל לדניאל ---------- */
  function review(tok) {
    var p = tok.split('.'), id = p[0], key = p[1];
    form.hidden = true; $('review').hidden = false; body.classList.add('rv'); $('sub').textContent = 'בקשת עדכון שממתינה לאישור.';
    api({ action: 'get', id: id, key: key }).then(function (r) {
      paint(r.dept); $('h1').textContent = CFG.depts[r.dept] ? CFG.depts[r.dept].name : r.deptName; $('h1').classList.add('long');
      $('rv').textContent = 'עדכון מ' + r.name; $('rv-who').textContent = (r.role ? r.role + '. ' : '') + r.when + ', לבירורים: ';
      var a = el('a', 'ltr', r.contact); a.href = r.contact.indexOf('@') > 0 ? 'mailto:' + r.contact : 'tel:' + r.contact.replace(/[^\d+]/g, ''); $('rv-who').appendChild(a);
      $('rv-text').textContent = r.text || 'בלי טקסט, רק קבצים.';
      r.files.forEach(function (f) { var li = el('li'), l = el('a', '', f.name); l.href = f.url; l.target = '_blank'; l.rel = 'noopener'; li.appendChild(l); $('rv-files').appendChild(li); });
      $('rv-body').hidden = false; state(r);
    }).catch(function () { $('rv').textContent = 'הבקשה לא נמצאה'; $('rv-state').textContent = 'פתחו שוב את הקישור מהמייל. הבקשות כולן נמצאות גם בגיליון.'; });
    function state(r) {
      var c = r.reach || {}, to = c.mail ? 'במייל ל־' + c.mail : 'בוואטסאפ';
      $('rv-ok').hidden = !!r.approved; $('rv-next').hidden = !r.approved;
      $('sub').textContent = r.done ? 'הבקשה אושרה ועודכנה באתר.' : r.approved ? 'הבקשה אושרה, ועוד לא סומנה כמעודכנת.' : 'בקשת עדכון שממתינה לאישור.';
      $('rv-state').textContent = r.done ? 'עודכן באתר ב־' + r.done : r.approved ? 'הבקשה אושרה ב־' + r.approved : '';
      if (!r.approved) return;
      $('rv-next-t').textContent = r.done ? 'ההודעה למגיש' : 'העדכון כבר באתר? זו ההודעה למגיש';
      $('rv-msg').textContent = c.text || '';
      var b = $('rv-done');
      if (c.wa) { b.href = c.wa; b.target = '_blank'; b.rel = 'noopener'; b.removeAttribute('role'); } else { b.removeAttribute('target'); b.href = '#'; b.setAttribute('role', 'button'); }
      b.hidden = !!r.done && !c.wa;
      $('rv-done-t').textContent = c.wa ? (r.done ? 'לפתוח שוב בוואטסאפ' : 'עודכן באתר, לשלוח בוואטסאפ') : c.mail ? 'עודכן באתר, לשלוח במייל' : 'עודכן באתר';
      $('rv-hint').textContent = r.done ? (c.mail ? 'נשלחה ' + to + '.' : c.wa ? 'ההודעה מחכה בוואטסאפ, ונשאר ללחוץ שם על שליחה.' : 'אין מייל או נייד, אז כדאי לעדכן את המגיש בטלפון.')
        : c.mail ? 'תישלח ' + to + '.' : c.wa ? 'וואטסאפ ייפתח עם ההודעה מוכנה, ושם לוחצים שליחה.' : 'המגיש לא השאיר מייל או נייד, אז כדאי לעדכן אותו בטלפון.';
      b.dataset.done = r.done ? '1' : '';
    }
    $('rv-done').addEventListener('click', function (e) {
      var b = this, wa = b.target === '_blank'; if (!wa) e.preventDefault();
      if (b.dataset.done || b.getAttribute('aria-disabled') === 'true') return;
      b.setAttribute('aria-disabled', 'true');
      api({ action: 'done', id: id, key: key }).then(state).catch(function () { $('rv-hint').textContent = wa ? 'וואטסאפ נפתח, אבל הסימון בגיליון לא נשמר. לחצו שוב.' : 'ההודעה לא נשלחה. נסו שוב.'; })
        .then(function () { b.removeAttribute('aria-disabled'); });
    });
    $('rv-ok').addEventListener('click', function () {
      var b = this; if (b.disabled) return; b.disabled = true;
      api({ action: 'approve', id: id, key: key }).then(state).catch(function () { $('rv-state').textContent = 'האישור לא נשמר. נסו שוב.'; }).then(function () { b.disabled = false; });
    });
  }

  addEventListener('hashchange', function () { if (/^#ok=/.test(location.hash)) location.reload(); });
  var h = /^#ok=([\w-]+\.[\w]+)$/.exec(location.hash);
  if (h) { paint(''); review(h[1]); }
  else { paint(''); known(); try { $('text').value = sessionStorage.getItem('upd-text') || ''; } catch (e) {} }
  wide.addEventListener && wide.addEventListener('change', function () { if (!body.classList.contains('picked')) paint(''); });
})();
