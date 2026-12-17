"""End-to-End-Test im echten Browser (Chrome, iPad-Viewport), Demo-Modus.

Voraussetzung: `npm run build && npm start` läuft auf :3000, Fixtures erzeugt.
python3 tests/e2e/e2e.py
"""
import os, re, sys, time, json
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('BASE', 'http://localhost:3000')
FIX = os.path.join(os.path.dirname(__file__), '..', 'fixtures', 'out')
SHOTS = os.path.join(os.path.dirname(__file__), 'screenshots')
os.makedirs(SHOTS, exist_ok=True)
results = []

def check(name, cond, info=''):
    results.append((name, bool(cond), info))
    print(('✅' if cond else '❌'), name, info)

def wait_steps_done(page, timeout=60):
    end = time.time() + timeout
    while time.time() < end:
        txt = page.locator('[data-testid=pipeline]').inner_text()
        if 'läuft' not in txt and 'wartet' not in txt:
            return txt
        time.sleep(0.5)
    return page.locator('[data-testid=pipeline]').inner_text()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    # iPad Pro 11" Querformat
    ctx = browser.new_context(viewport={'width': 1194, 'height': 834}, device_scale_factor=1, accept_downloads=True, has_touch=True,
                              user_agent='Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(BASE + '/')
    page.wait_for_selector('text=Startseite')
    page.goto(BASE + '/upload'); time.sleep(0.5)
    check('Ohne API-Key: Demo-Hinweis beim Upload', page.locator('text=ohne API-Key nur Demo').count() > 0)

    # ---------- 1. Mehrfach-Upload: Fall 3 (SV + Skizze) + Fall 4 (nur SV) ----------
    page.goto(BASE + '/upload')
    page.set_input_files('[data-testid=file-input]', [os.path.join(FIX, 'Fall 3 Sachverhalt.pdf'), os.path.join(FIX, 'Fall 3 Lösungsskizze.pdf'), os.path.join(FIX, 'Fall 4 SV.docx')])
    page.wait_for_selector('[data-testid=created]', timeout=60000)
    rows = page.locator('[data-testid=classify-table] tbody tr')
    table = []
    for i in range(rows.count()):
        r = rows.nth(i)
        table.append((r.locator('td').nth(0).inner_text(), r.locator('select').nth(0).input_value(), r.locator('select').nth(1).input_value()))
    print(table)
    types = {t[0]: t[1] for t in table}
    keys = {t[0]: t[2] for t in table}
    check('Typerkennung Sachverhalt/Skizze', types.get('Fall 3 Sachverhalt.pdf') == 'sachverhalt' and types.get('Fall 3 Lösungsskizze.pdf') == 'skizze' and types.get('Fall 4 SV.docx') == 'sachverhalt', str(types))
    check('Paarung Fall 3', keys['Fall 3 Sachverhalt.pdf'] == keys['Fall 3 Lösungsskizze.pdf'] and keys['Fall 4 SV.docx'] != keys['Fall 3 Sachverhalt.pdf'], str(keys))
    page.screenshot(path=f'{SHOTS}/01_upload.png')
    created = page.locator('[data-testid=created] a')
    check('Zwei Fälle angelegt', created.count() == 2, str(created.all_inner_texts()))

    # ---------- 2. Fall 3 öffnen, Pipeline läuft automatisch ----------
    page.locator('[data-testid=created] a', has_text='Fall 3').click()
    page.wait_for_url(re.compile(r'/fall\?id='))
    case_url = page.url.split('&')[0]
    status = wait_steps_done(page)
    check('Pipeline ohne Rückfrage abgeschlossen', 'Fehler' not in status and 'fertig' in status, status.replace('\n', ' '))
    page.goto(case_url + '&tab=gutachten')
    page.wait_for_selector('[data-testid=gutachten]')
    headings = page.locator('[data-testid=gutachten] h2, [data-testid=gutachten] h3, [data-testid=gutachten] h4, [data-testid=gutachten] h5').all_inner_texts()
    check('Gliederung A./I./1./a)/aa) erhalten', any(h.startswith('A.') for h in headings) and any(h.startswith('aa)') for h in headings) and any(h.startswith('II.') for h in headings), str(headings[:6]))
    check('Substantielle Überschriften (nicht nur Marker)', all(len(h.split('\n')[0]) > 4 for h in headings), '')
    check('📎 原解析补充 (Beachte) erhalten', page.locator('text=📎 原解析补充').count() > 0)
    page.screenshot(path=f'{SHOTS}/02_lernmodus_landscape.png')

    # ---------- 3. Lesemodi + Position halten ----------
    scroller = page.locator('#main-scroll')
    target = page.locator('[data-anchor]').nth(8)
    target.scroll_into_view_if_needed()
    page.evaluate("document.getElementById('main-scroll').scrollTop += 0")
    time.sleep(0.4)
    def top_anchor():
        return page.evaluate("""() => { const s=document.getElementById('main-scroll'); const top=s.getBoundingClientRect().top+72;
          for (const el of s.querySelectorAll('[data-pos]')) { const r=el.getBoundingClientRect(); if (r.height && r.bottom>top) return el.dataset.pos+'@'+Math.round(r.top); } return null; }""")
    page.evaluate("document.getElementById('main-scroll').dispatchEvent(new Event('scroll'))")
    before = top_anchor()
    page.click('[data-mode=deutsch]')
    time.sleep(0.6)
    after = top_anchor()
    check('Leseposition beim Moduswechsel gehalten', before == after, f'{before} → {after}')
    reader_text = page.locator('#reader').inner_text()
    check('Nur Deutsch: kein Chinesisch im Lesetext', re.search(r'[一-鿿]', reader_text) is None)
    check('Nur Deutsch: keine Skizzen-Symbole außer Demo-Platzhalter', '💡' not in reader_text and '⚠️' not in reader_text)
    page.screenshot(path=f'{SHOTS}/03_nur_deutsch.png')
    page.click('[data-mode=bilingual]'); time.sleep(0.4)
    check('Deutsch + 中文 zeigt Übersetzung', page.locator('#reader .zh').count() > 0)
    page.click('[data-testid=toggle-chinese]'); time.sleep(0.4)
    check('Chinesisch mit einem Klick ausgeblendet', page.locator('#reader .zh').count() == 0)
    # einzelner Block wieder aufklappbar
    page.locator('#reader button[aria-expanded=false]', has_text='中文').first.click(); time.sleep(0.3)
    check('Einzelner Block einzeln aufklappbar', page.locator('#reader .zh').count() == 1)
    page.click('[data-testid=toggle-chinese]'); time.sleep(0.3)
    page.click('[data-mode=vergleich]'); time.sleep(0.5)
    check('Vergleichsmodus: Skizze links, Gutachten rechts', page.locator('[data-testid=vergleich] .grid-cols-2').count() > 3)
    page.screenshot(path=f'{SHOTS}/04_vergleich.png')
    page.click('[data-mode=lern]'); time.sleep(0.3)

    # Sachverhalt-Tab
    page.click('role=tab[name=/Sachverhalt/]'); time.sleep(0.5)
    sv_text = page.locator('#reader').inner_text()
    check('Sachverhalt wortgetreu inkl. Bearbeitervermerk', 'Zulassungsbescheinigung Teil II' in sv_text and 'Bearbeitervermerk: Hat B gegen D' in sv_text and '18.000 Euro' in sv_text)
    page.screenshot(path=f'{SHOTS}/05_sachverhalt.png')

    # ---------- 4. Markdown-Export ----------
    page.click('role=tab[name=/Gutachten/]'); time.sleep(0.3)
    page.click('summary:has-text("Exportieren")')
    with page.expect_download() as dl:
        page.click('[data-testid=export-md]')
    md = open(dl.value.path(), encoding='utf-8').read()
    check('Export-Dateiname', dl.value.suggested_filename.endswith('_Gutachten.md'), dl.value.suggested_filename)
    check('Export-Format <details> mit Leerzeilen', '<details><summary>中文</summary>\n\n' in md and '\n\n</details>' in md)
    page.click('summary:has-text("Exportieren")')
    with page.expect_download() as dl2:
        page.click('[data-testid=export-nurdeutsch]')
    nd = open(dl2.value.path(), encoding='utf-8').read()
    check('Nur-Deutsch.md ohne Details/Chinesisch', '<details>' not in nd and re.search(r'[一-鿿]', nd) is None, dl2.value.suggested_filename)
    open(f'{SHOTS}/export_Gutachten.md', 'w').write(md)

    # ---------- 5. Merksätze: Vorschläge prüfen ----------
    page.goto(BASE + '/merksaetze?tab=pruefen')
    page.wait_for_selector('[data-testid=proposal]', timeout=20000)
    n_prop = page.locator('[data-testid=proposal]').count()
    check('Merksatz-Vorschläge aus Fall extrahiert', n_prop >= 2, f'{n_prop} Vorschläge')
    while page.locator('[data-testid=proposal] button:has-text("Übernehmen")').count():
        page.locator('[data-testid=proposal] button:has-text("Übernehmen")').first.click(); time.sleep(0.3)
    page.click('button:has-text("Bibliothek")'); time.sleep(0.3)
    n_lib = page.locator('[data-testid=merksatz]').count()
    check('Merksätze übernommen', n_lib >= 2, f'{n_lib}')

    # ---------- 6. Folien hochladen → Kursmodus + Deduplizierung ----------
    page.goto(BASE + '/upload')
    page.set_input_files('[data-testid=file-input]', [os.path.join(FIX, 'VL Sachenrecht Folien Gutgläubiger Erwerb.pptx')])
    page.wait_for_selector('[data-testid=created] a', timeout=60000)
    check('Folien automatisch als Vorlesung erkannt', 'Vorlesung' in page.locator('[data-testid=created]').inner_text())
    page.locator('[data-testid=created] a').first.click()
    page.wait_for_url(re.compile(r'/vorlesung\?id='))
    time.sleep(3)
    page.click('button:has-text("Vertiefung")'); time.sleep(0.5)
    vt = page.locator('#reader').inner_text()
    check('Vorlesung: Folientext mit Seitenangabe und 📄', '📄' in vt and 'S. 2' in vt, vt[:120].replace('\n', ' '))
    page.screenshot(path=f'{SHOTS}/06_vorlesung.png')
    page.goto(BASE + '/merksaetze?tab=pruefen'); time.sleep(1.5)
    props = page.locator('[data-testid=proposal]')
    texts = props.all_inner_texts()
    dedupe = [t for t in texts if 'Bestehende Hauptversion' in t and 'Besitz' in t]
    check('Deduplizierung: Besitz-Variante als Vergleich vorgeschlagen (nicht still ersetzt)', len(dedupe) == 1, f'{len(texts)} Vorschläge')
    page.screenshot(path=f'{SHOTS}/07_merksatz_vergleich.png')
    if dedupe:
        props.filter(has_text='Bestehende Hauptversion').first.locator('button:has-text("Bestehende behalten")').click(); time.sleep(0.4)
        page.goto(BASE + '/merksaetze'); time.sleep(0.5)
        card = page.locator('[data-testid=merksatz]', has_text='Besitz').first
        card.locator('button:has-text("Quellen")').click()
        check('Variante mit Quelle gespeichert', 'Vorlesung' in card.inner_text() and '曾见变体' in card.inner_text())

    # ---------- 7. Persistenz nach Reload ----------
    page.goto(case_url); page.reload(); time.sleep(1)
    check('Daten nach Neuladen vorhanden', page.locator('h1', has_text='Fall 3').count() == 1)

    # ---------- 8. Suche ----------
    page.goto(BASE + '/suche?q=Zulassungsbescheinigung'); time.sleep(1)
    check('Volltextsuche findet Treffer', page.locator('[data-testid=search-results] a').count() > 0)

    # ---------- 9. Fall ohne Lösung ----------
    page.goto(BASE + '/faelle'); time.sleep(0.5)
    page.locator('main a', has_text='Fall 4').first.click(); time.sleep(1.5)
    check('Nur Sachverhalt: 自拟-Option angeboten', page.locator('button:has-text("自拟 Gutachten erstellen")').count() == 1)

    # ---------- 10. Wiederholung ----------
    page.goto(BASE + '/wiederholung'); time.sleep(0.5)
    page.click('[data-testid=flashcard]'); time.sleep(0.2)
    check('Karteikarte umdrehbar', page.locator('button:has-text("Gut")').count() == 1)

    # ---------- 11. iPad Hochformat & Split View ----------
    page.set_viewport_size({'width': 834, 'height': 1194})
    page.goto(case_url + '&tab=gutachten'); time.sleep(1)
    check('Hochformat: Menü-Button statt fester Seitenleiste', page.locator('button[aria-label="Menü"]').is_visible() and not page.locator('aside').first.is_visible())
    page.screenshot(path=f'{SHOTS}/08_portrait.png')
    page.set_viewport_size({'width': 600, 'height': 834})  # Split View
    page.goto(case_url + '&tab=gutachten'); time.sleep(1)
    overflow = page.evaluate("document.getElementById('main-scroll').scrollWidth - document.getElementById('main-scroll').clientWidth")
    check('Split View: kein horizontales Überlaufen', overflow <= 2, f'overflow={overflow}')
    page.screenshot(path=f'{SHOTS}/09_splitview.png')
    page.set_viewport_size({'width': 1194, 'height': 834})

    # ---------- 12. Dunkelmodus ----------
    page.goto(BASE + '/einstellungen'); time.sleep(0.3)
    page.click('summary:has-text("Aa")'); page.click('button:has-text("Dunkel")'); time.sleep(0.3)
    page.goto(case_url + '&tab=gutachten'); time.sleep(1)
    page.screenshot(path=f'{SHOTS}/10_dark.png')
    check('Dunkelmodus aktiv', page.evaluate("document.documentElement.classList.contains('dark')"))

    check('Keine JS-Fehler', not errors, '; '.join(errors[:3]))
    browser.close()

ok = sum(1 for r in results if r[1])
print(f'\n{ok}/{len(results)} Prüfungen bestanden')
json.dump([{'test': n, 'ok': o, 'info': i} for n, o, i in results], open(os.path.join(SHOTS, 'results.json'), 'w'), ensure_ascii=False, indent=1)
sys.exit(0 if ok == len(results) else 1)
