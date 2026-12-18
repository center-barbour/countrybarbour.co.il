"""סנכרון אירועים מקוינג לאתר.

קורא את רשימת האירועים הציבורית של בארבור בקוינג ומעדכן את "week" ב-content/site.json.
רץ אוטומטית בזרימת הבנייה (.github/workflows/build.yml), כל כמה שעות ובכל שמירה.

הכללים:
- אירוע חדש בקוינג שמתחיל היום או אחר כך נוסף לאתר, עם מחלקה ותמונה שנבחרות לפי השם.
- אירוע שכבר קיים באתר (לפי מספר האירוע בקוינג): מתעדכנים רק התאריך והשעה. כותרת, מחלקה,
  תמונה ושאר הפרטים שנערכו בדשבורד לא נדרסים.
- אירוע עתידי שירד מקוינג יורד גם מהאתר.
- אירועים בלי עמוד בקוינג (למשל דיגיטף, שמקשר לרשימה הכללית) לא נוגעים בהם.
- אם קוינג לא עונה או שהתשובה נראית חשודה, שום דבר לא משתנה.

הרצה מקומית: python3 tools/sync_coing.py [--from-dir תיקייה_עם_קובצי_json] [--dry-run]
"""
import datetime
import html
import json
import os
import pathlib
import re
import sys
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
CONTENT = ROOT / 'content' / 'site.json'
MEDIA = ROOT / 'm'
CID = 1541   # מזהה הקהילה של בארבור בקוינג
LIST_URL = 'https://www.coing.co/site/communities/groups?cid=%d&type=regular&view=auto&gid=0&page={}' % CID
EVENTS_PAGE = 'https://www.coing.co/TelAvivBarbur/events'
EVENT_URL = 'https://www.coing.co/TelAvivBarbur/{}'
KEEP_DAYS = 45            # אירועים שעברו לפני יותר מזה נמחקים מהקובץ (הם ממילא לא מוצגים)

G = '\u05f3'  # גרש עברי
DAYS = ['ב' + G, 'ג' + G, 'ד' + G, 'ה' + G, 'ו' + G, 'ש' + G, 'א' + G]   # לפי weekday(): שני=0

TAGNAME = {'culture': 'תרבות', 'tots': 'גיל הרך', 'library': 'ספרייה', 'groups': 'קהילה',
           'together': 'קהילה', 'sport': 'ספורט', 'youth': 'נוער', 'music': 'מוזיקה',
           'dance': 'מחול', 'pilates': 'פילאטיס', 'swim': 'שחייה', 'pool': 'בריכה', 'enrich': 'העשרה'}

# מילים בשם האירוע שקובעות מחלקה. הסדר חשוב: הראשונה שמתאימה קובעת.
TITLE_RULES = [
    ('tots', ['גיל הרך', 'דיגיטף', 'דיגיתף', 'פעוטות', 'קונטקידס', "ג'ימבורי", 'גימבורי']),
    ('library', ['ספרייה', 'ספריית', 'שעת סיפור']),
    ('together', ['ביחד בבארבור', 'מוגבלויות']),
    ('groups', ['נשים', 'מועדון', 'מקהלה', 'עמיתים', 'קמי"ה']),
    ('pilates', ['פילאטיס']),
    ('swim', ['שחייה']),
    ('pool', ['בריכה']),
    ('dance', ['מחול', 'בלט', 'היפ הופ', 'ריקוד']),
    ('music', ['קונסרבטוריון', "צ'לו", 'פסנתר', 'גיטרה']),
    ('youth', ['נוער']),
    ('sport', ['ספורט', 'כדורסל', 'כדורגל', 'קט-רגל', 'כושר', "ג'יו ג'יטסו", 'אימון']),
    ('enrich', ['כלבנות', 'אנגלית', 'שחמט']),
]
# תגיות של קוינג, כשהשם לא הכריע
TAG_RULES = {'גיל הרך': 'tots', 'ספורט': 'sport', 'נוער': 'youth', 'אזרחים ותיקים': 'groups'}

# תמונות ברירת מחדל לכל מחלקה (מתוך m/). אפשר להחליף לכל אירוע בדשבורד.
IMAGES = {
    'culture': ['auditorium', 'stage-actor', 'audience', 'culture'],
    'tots': ['ballpit-child', 'tots', 'ballpit', 'ballpit2'],
    'library': ['library', 'library-corner', 'manga'],
    'groups': ['deck-day', 'lecture', 'deck-event'],
    'together': ['together'],
    'youth': ['youth', 'youth-neon', 'youth-cards'],
    'sport': ['sport-bands', 'sport-jump', 'fitness-class'],
    'pilates': ['pilates-studio', 'pilates-group', 'pilates-teacher'],
    'music': ['piano', 'guitar', 'guitar-boy'],
    'dance': ['dance', 'dance-white', 'dance-pink2'],
    'swim': ['swim-coach', 'swim-laugh', 'swim-cap'],
    'pool': ['pool', 'pool-kids'],
    'enrich': ['enrich', 'dog-class', 'study'],
}
PLACES = [(r'אודיטוריום', 'האודיטוריום'), (r'ספריית בארבור|בספרייה', 'ספריית בארבור'),
          (r'רחבת הדק', 'רחבת הדק'), (r'אולם מאמי', 'אולם מאמי'), (r'חדר \d+', None)]

ID_RE = re.compile(r'/TelAvivBarbur/(\d+)')


try:
    from zoneinfo import ZoneInfo
    IL = ZoneInfo('Asia/Jerusalem')
except Exception:
    IL = datetime.timezone(datetime.timedelta(hours=2))


def today():
    return datetime.datetime.now(IL).date()


# ---------- קריאה מקוינג ----------

def fetch_pages():
    pages = []
    for n in range(1, 40):
        req = urllib.request.Request(LIST_URL.format(n), headers={
            'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36',
            'Accept': 'application/json, text/javascript, */*; q=0.01',
            'X-Requested-With': 'XMLHttpRequest',
            'Referer': EVENTS_PAGE,
            'Accept-Language': 'he-IL,he;q=0.9'})
        with urllib.request.urlopen(req, timeout=40) as r:
            data = json.loads(r.read().decode('utf-8'))
        if not data.get('success'):
            raise RuntimeError(f'קוינג החזיר שגיאה בעמוד {n}: {data.get("message")}')
        if not data.get('items'):
            return pages
        pages.append(data)
        time.sleep(0.5)
    raise RuntimeError('יותר מדי עמודים בקוינג, משהו לא תקין')


def load_dir(d):
    pages = []
    for f in sorted(pathlib.Path(d).glob('*.json')):
        try:
            data = json.loads(f.read_text(encoding='utf-8'))
        except ValueError:
            continue
        if isinstance(data, dict) and data.get('items') and 'activity-item' in data['items'][0]:
            pages.append(data)
    return pages


def text(s):
    s = re.sub(r'<[^>]+>', ' ', s or '')
    return re.sub(r'\s+', ' ', html.unescape(s)).strip()


def grab(pattern, s):
    m = re.search(pattern, s, re.S)
    return m.group(1) if m else ''


def parse(pages):
    out, seen = [], set()
    for data in pages:
        for it in data['items']:
            key = grab(r'data-key="(\d+)"', it)
            if not key or key in seen:
                continue
            seen.add(key)
            # מועדי ההתחלה והסיום כחותמות זמן. הטקסט שבעמוד מוצג לפעמים בשעון אחר (UTC),
            # אז התאריך והשעה מחושבים מהחותמות, בשעון ישראל.
            t0, t1 = grab(r'data-date="(\d+)"', it), grab(r'data-ends="(\d+)"', it)
            if not t0:
                continue
            s_dt = datetime.datetime.fromtimestamp(int(t0), IL)
            e_dt = datetime.datetime.fromtimestamp(int(t1), IL) if t1 else s_dt
            start, end = s_dt.date(), e_dt.date()
            if start == end and e_dt > s_dt:
                when = f'{s_dt:%H:%M}–{e_dt:%H:%M}'
            else:
                when = f'{s_dt:%H:%M}'
            try:
                tags = [t for t in json.loads(html.unescape(grab(r"data-tags='([^']*)'", it)) or '[]') if not t.startswith('_')]
            except ValueError:
                tags = []
            out.append({
                'id': key,
                'title': text(grab(r'class="activity-name[^"]*"[^>]*>(.*?)</div>', it)),
                'desc': text(grab(r'<details class="description"[^>]*>(.*?)</details>', it)),
                'time': when,
                'price': text(grab(r'class="activity-price[^"]*"[^>]*>(.*?)</div>', it)),
                'start': start, 'end': end, 'tags': tags,
            })
    return out


# ---------- המרה לכרטיס באתר ----------

def clean_title(t):
    t = t.replace('״', '"').replace('“', '"').replace('”', '"')
    m = re.match(r'^"([^"]+)"\s*[-–]\s*(.+)$', t)
    if m:
        t = f'{m.group(1)}: {m.group(2)}'
    return re.sub(r'\s+', ' ', t).strip(' -')


def clean_time(t):
    t = re.sub(r'\s*-\s*', '–', t.strip())
    return t


def dept_of(ev):
    title = ev['title']
    for k, words in TITLE_RULES:
        if any(w in title for w in words):
            return k
    m = re.search(r'גיל(?:אי|י)\s*(\d+)\s*[-–]\s*(\d+)', ev['title'] + ' ' + ev['desc'])
    if m and int(m.group(2)) <= 6:
        return 'tots'
    for t in ev['tags']:
        if t in TAG_RULES:
            return TAG_RULES[t]
    return 'culture'


STAGE_WORDS = re.compile(r'תיאטרון|תאטרון|הצגה|מופע|סטנד-?אפ|קונצרט|חפלה|מציגה|מציג')
STAGE_IMAGES = ['auditorium', 'audience', 'stage-actor']


def image_for(k, key, ev=None):
    opts = IMAGES.get(k, [])
    if ev and k in ('culture', 'groups') and STAGE_WORDS.search(ev['title'] + ' ' + ev['desc'][:200]):
        opts = STAGE_IMAGES      # אירוע על הבמה: תמונה של האולם
    opts = [x for x in opts if (MEDIA / f'{x}.jpg').exists()] or ['auditorium']
    return opts[int(key) % len(opts)]


def who_of(ev):
    parts = []
    m = re.search(r'גיל(?:אי|י)\s*(\d+)\s*(?:[-–]\s*(\d+)|ומעלה|\+)?', ev['title'] + ' ' + ev['desc'])
    if m:
        a, b = m.group(1), m.group(2)
        parts.append(f'גילאי {a}–{b}' if b else f'גילאי {a} ומעלה')
    if ev['end'] > ev['start']:
        parts.append(f'כמה מועדים, עד {ev["end"].day}.{ev["end"].month}')
    if re.search(r'חינם|ללא עלות|ללא תשלום', ev['price'] + ' ' + ev['desc']):
        parts.append('חינם')
    return ' · '.join(parts)


def where_of(ev):
    for pat, name in PLACES:
        m = re.search(pat, ev['desc'])
        if m:
            return name or m.group(0)
    return 'בארבור'


def schedule(ev):
    d = ev['start']
    return {'day': DAYS[d.weekday()], 'date': f'{d.day}.{d.month}', 'time': clean_time(ev['time']),
            'date_iso': d.isoformat()}


def new_card(ev):
    k = dept_of(ev)
    sch = schedule(ev)
    return {'day': sch['day'], 'date': sch['date'], 'time': sch['time'],
            'title': clean_title(ev['title']), 'who': who_of(ev), 'where': where_of(ev),
            'tag': k, 'tagname': TAGNAME[k], 'img': image_for(k, ev['id'], ev),
            'href': EVENT_URL.format(ev['id']), 'date_iso': sch['date_iso'], 'src': 'coing'}


# ---------- מיזוג ----------

def merge(S, events, now):
    week = S['week']
    by_id = {}
    for w in week:
        m = ID_RE.search(w.get('href', ''))
        if m:
            by_id.setdefault(m.group(1), w)
    live = {ev['id']: ev for ev in events}
    iso_now = now.isoformat()
    added, updated, removed = [], [], []

    for ev in events:
        if ev['start'] < now:
            continue                      # סדרה שכבר התחילה: לא מציגים
        w = by_id.get(ev['id'])
        if w is None:
            c = new_card(ev)
            week.append(c)
            added.append(c['title'])
            continue
        sch = schedule(ev)
        if any(w.get(k) != v for k, v in sch.items()):
            w.update(sch)
            updated.append(w['title'])

    gone = [w for i, w in by_id.items() if i not in live and w.get('date_iso', '') >= iso_now]
    linked_future = [w for i, w in by_id.items() if w.get('date_iso', '') >= iso_now]
    if gone and len(gone) > max(2, len(linked_future) // 2):
        print(f'אזהרה: {len(gone)} אירועים עתידיים חסרים בקוינג. זה חשוד, אז לא מוחקים אף אחד.')
    else:
        for w in gone:
            week.remove(w)
            removed.append(w['title'])

    cutoff = (now - datetime.timedelta(days=KEEP_DAYS)).isoformat()
    old = [w for w in week if w.get('date_iso') and w['date_iso'] < cutoff]
    for w in old:
        week.remove(w)
    week.sort(key=lambda w: w.get('date_iso') or '9999')
    return added, updated, removed, len(old)


def main():
    args = sys.argv[1:]
    dry = '--dry-run' in args
    now = today()
    try:
        if '--from-dir' in args:
            pages = load_dir(args[args.index('--from-dir') + 1])
        else:
            pages = fetch_pages()
        events = parse(pages)
    except Exception as ex:
        print(f'לא הצלחתי לקרוא מקוינג ({ex}). האתר נשאר כמו שהוא.')
        return 0
    if not events:
        print('קוינג החזיר רשימה ריקה. זה חשוד, אז האתר נשאר כמו שהוא.')
        return 0

    raw = CONTENT.read_text(encoding='utf-8')
    S = json.loads(raw)
    added, updated, removed, pruned = merge(S, events, now)
    out = json.dumps(S, ensure_ascii=False, indent=1) + ('\n' if raw.endswith('\n') else '')
    changed = out != raw

    lines = [f'נקראו {len(events)} אירועים מקוינג.']
    for label, xs in (('נוספו', added), ('עודכנו', updated), ('הוסרו', removed)):
        if xs:
            lines.append(f'{label}: ' + ', '.join(xs))
    if pruned:
        lines.append(f'נוקו {pruned} אירועים ישנים מהקובץ.')
    if not changed:
        lines.append('אין שינוי.')
    report = '\n'.join(lines)
    print(report)

    if changed and not dry:
        CONTENT.write_text(out, encoding='utf-8')
    msg = 'סנכרון מקוינג: ' + '; '.join(lines[1:]) if changed else ''
    gh_out = os.environ.get('GITHUB_OUTPUT')
    if gh_out:
        with open(gh_out, 'a', encoding='utf-8') as f:
            f.write(f'changed={"true" if changed and not dry else "false"}\n')
            f.write(f'message={msg[:300]}\n')
    summ = os.environ.get('GITHUB_STEP_SUMMARY')
    if summ:
        with open(summ, 'a', encoding='utf-8') as f:
            f.write('### סנכרון מקוינג\n\n' + report.replace('\n', '\n\n') + '\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())
