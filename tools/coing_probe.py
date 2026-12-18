"""בדיקה חד-פעמית: מה עמוד האירועים של קוינג טוען מאחורי הקלעים."""
import json, pathlib, asyncio
from playwright.async_api import async_playwright
OUT = pathlib.Path('probe'); OUT.mkdir(exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(locale='he-IL')
        log = []
        async def on_resp(r):
            ct = r.headers.get('content-type', '')
            item = {'url': r.url, 'status': r.status, 'type': ct, 'method': r.request.method}
            if r.request.method != 'GET':
                item['post'] = (r.request.post_data or '')[:3000]
            if 'json' in ct:
                try:
                    body = await r.text()
                    n = len(log)
                    (OUT / f'resp{n:03d}.json').write_text(body, encoding='utf-8')
                    item['file'] = f'resp{n:03d}.json'
                except Exception as ex:
                    item['err'] = str(ex)
            log.append(item)
        pg.on('response', lambda r: asyncio.ensure_future(on_resp(r)))
        for path in ('events', '203144'):
            await pg.goto(f'https://www.coing.co/TelAvivBarbur/{path}', wait_until='networkidle', timeout=90000)
            await pg.wait_for_timeout(4000)
            for _ in range(6):
                await pg.mouse.wheel(0, 4000); await pg.wait_for_timeout(1500)
            (OUT / f'{path}.html').write_text(await pg.content(), encoding='utf-8')
        (OUT / 'log.json').write_text(json.dumps(log, ensure_ascii=False, indent=1), encoding='utf-8')
        await b.close()
asyncio.run(main())
