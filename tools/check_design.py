"""בדיקת נעילת העיצוב (design-lock-v3, נעילה 16.11.2026, עדכונים 17.12.2026 ו־30.12.2026).
רצה לפני כל בנייה. אם אחד מסממני העיצוב הנעול השתנה, הבנייה נכשלת והאתר לא מתעדכן.
שינוי מכוון בעיצוב הנעול: רק באישור מפורש של דניאל, ואז מעדכנים גם את הבדיקה הזו ואת DESIGN-LOCK.md.
"""
import json, pathlib, re, sys
H = pathlib.Path(__file__).resolve().parent.parent
S = json.loads((H / 'content' / 'site.json').read_text(encoding='utf-8'))
css = (H / 'site.css').read_text(encoding='utf-8')
idx = (H / 'index.html').read_text(encoding='utf-8') if (H / 'index.html').exists() else ''
bad = []
def need(cond, msg):
    if not cond: bad.append(msg)

# 1. הפתיחה הגדולה: סרטון הרחפן ראשון, כותרת נבחרת
need(S['hero'] and S['hero'][0]['media'] == 'v:drone', 'הפריט הראשון בפתיחה חייב להיות סרטון הרחפן (v:drone)')
need((H / 'm' / 'drone.mp4').exists() and (H / 'm' / 'drone.jpg').exists(), 'קובצי סרטון הרחפן חסרים (m/drone.mp4, m/drone.jpg)')
need(S['meta'].get('headline') == 'מקום אחד לכל מה שטוב.', 'הכותרת הראשית חייבת להיות "מקום אחד לכל מה שטוב."')

# 2. מחלקות העיצוב
build = (H / 'tools' / 'build.py').read_text(encoding='utf-8')
need('look-b look-c' in build, 'מחלקות העיצוב look-b look-c הוסרו מהבנייה')
if idx:
    need('class="look-b look-c"' in idx, 'דף הבית לא נבנה עם look-b look-c')
    need('logo/main.png' in idx, 'הלוגו המלא (logo/main.png) לא מופיע בדף הבית')

# 3. צבעי המחלקות וצבעי הסלוגן
COLORS = {'pool': '#037cab', 'swim': '#13808f', 'tots': '#cc3349', 'dance': '#8f5d99', 'youth': '#65478a',
          'sport': '#103d6c', 'music': '#3f454c', 'culture': '#6b0f22',
          # 17.12.2026: צבע נפרד לכל מחלקה, לפי הסימון של דניאל (עד אז חמשת אלה חלקו את #336299)
          'library': '#f19b3a', 'enrich': '#3b7a3e', 'together': '#b83280', 'groups': '#336299', 'pilates': '#44697a'}
for k, c in COLORS.items():
    need(re.search(r'\.t-%s,\.d-%s\{--dc:%s[;}]' % (k, k, c), css, re.I), f'צבע המחלקה {k} השתנה (צריך {c})')
need(re.search(r'\.t-community,\.t-cafe\{--dc:#336299\}', css, re.I), 'הצבע הכללי לתגיות קהילה (#336299) השתנה')
need(all(d['k'] in COLORS for d in S['depts']), 'יש מחלקה בלי צבע משלה: להוסיף לה צבע ב-site.css ובבדיקה הזו')
for c in ('#29abd9', '#e2475f', '#f19b3a'):
    need(c in css.lower(), f'צבע הסלוגן {c} חסר')

# 4. רכיבי מבנה נעולים
for sel, name in (('.marq', 'פס המחלקות הנע'), ('.scrolled .top', 'הכותרת שהופכת ללבנה בגלילה'),
                  ('.look-c', 'עיצוב הפתיחה המלאה'), ('prefers-reduced-motion', 'כיבוי תנועה למי שביקש')):
    need(sel in css, f'{name} ({sel}) הוסר מ-site.css')
need('Heebo' in css, 'הגופן Heebo הוסר')

# 5. העמוד המורחב של בית הספר למקצועות המים (30.12.2026): סדר החלקים ורכיבי העיצוב שלו
SWIM = ['tracks', 'private', 'compete', 'artistic', 'adults', 'camps', 'adapted', 'team', 'faq', 'talk']
need([s['id'] for d in S['depts'] if d['k'] == 'swim' for s in d.get('sections', [])] == SWIM, 'סדר החלקים בעמוד מקצועות המים השתנה')
for sel in ('.x-track', '.x-tt', '.x-two', '.x-full', '.x-cols', '.x-faq>div'):
    need(sel + '{' in css, f'רכיב של העמוד המורחב ({sel}) הוסר מ-site.css')

if bad:
    print('נעילת העיצוב נפרצה:'); [print(' -', b) for b in bad]; sys.exit(1)
print('העיצוב הנעול שלם')
