"""E2E: Markdown-Import ohne KI. Voraussetzung: Server auf :3000.  python3 tests/e2e/e2e_markdown.py"""
import os, re, sys, time, json, tempfile, shutil
from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'http://localhost:3000')
ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
SHOTS = os.path.join(os.path.dirname(__file__), 'screenshots')
os.makedirs(SHOTS, exist_ok=True)
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond), info)); print(('✅' if cond else '❌'), name, info)

tmp = tempfile.mkdtemp()
md = os.path.join(tmp, 'Fall 3 Mercedes.md')
shutil.copy(os.path.join(ROOT, 'docs', 'Vorlage_Fall.md'), md)
pdf = os.path.join(ROOT, 'tests', 'fixtures', 'out', 'Fall 4 SV.docx')

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1194, 'height': 834}, accept_downloads=True)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    ai_calls = []
    page.on('request', lambda r: ai_calls.append(r.url) if '/api/ai' in r.url else None)

    page.goto(BASE + '/')
    check('Kein globales Demo-Banner mehr', page.locator('text=Demo-Modus').count() == 0)

    # gemischter Upload: Markdown + Word
    page.goto(BASE + '/upload')
    page.set_input_files('[data-testid=file-input]', [md, pdf])
    page.wait_for_selector('[data-testid=md-results] a', timeout=20000)
    res = page.locator('[data-testid=md-results]').inner_text()
    check('Markdown importiert mit Zählung', '✓ importiert' in res and '2 Sachverhalt-Absätze' in res and '4 Gutachten-Abschnitte' in res, res.replace('\n', ' | ')[:160])
    page.wait_for_selector('[data-testid=created] a', timeout=30000)
    check('Word-Datei läuft weiter über normale Pipeline', 'Fall 4' in page.locator('[data-testid=created]').inner_text())
    page.locator('[data-testid=md-results] select').select_option(label='Sachenrecht')
    page.screenshot(path=f'{SHOTS}/md_01_upload.png')

    ai_calls.clear()
    page.locator('[data-testid=md-results] a').first.click()
    page.wait_for_url(re.compile(r'/fall\?id='))
    case_url = page.url.split('&')[0]
    time.sleep(1)
    check('Titel aus Markdown', page.locator('h1').inner_text() == 'Fall 3 – Der verliehene Mercedes')
    check('Hinweis „Importiert aus …“', 'Importiert aus' in page.locator('[data-testid=pipeline]').inner_text())
    g = page.locator('[data-testid=gutachten]').inner_text()
    check('Gutachten mit Gliederung', 'A. Anspruch der B gegen D' in g and 'I. Eigentum der B' in g and 'B. Ergebnis' in g)
    check('Lernmodus zeigt 中文, 💡, 📎, ⚠️', all(x in g for x in ['返还该车的请求权', '虚拟式', '📎 原解析补充', '⚠️ 待核对']))
    page.screenshot(path=f'{SHOTS}/md_02_lernmodus.png')
    page.click('[data-mode=deutsch]'); time.sleep(0.4)
    t = page.locator('#reader').inner_text()
    check('Nur Deutsch ohne Chinesisch', re.search(r'[一-鿿]', t) is None and 'B könnte gegen D' in t)
    page.click('[data-mode=lern]'); time.sleep(0.3)
    page.click('[data-testid=toggle-chinese]'); time.sleep(0.3)
    check('Chinesisch ausblenden', page.locator('#reader .zh').count() == 0)
    page.click('[data-testid=toggle-chinese]'); time.sleep(0.3)
    page.click('[data-mode=vergleich]'); time.sleep(0.4)
    check('Vergleichsmodus nutzt 🔎 Skizze', 'A. § 985 BGB' in page.locator('[data-testid=vergleich]').inner_text())
    page.click('[data-mode=lern]'); time.sleep(0.3)
    page.click('role=tab[name=/Sachverhalt/]'); time.sleep(0.4)
    sv = page.locator('#reader').inner_text()
    check('Sachverhalt mit 理解提示', 'Bearbeitervermerk' in sv and 'leihen' in sv)
    page.screenshot(path=f'{SHOTS}/md_03_sachverhalt.png')
    page.click('role=tab[name=/Gutachten/]'); time.sleep(0.3)
    check('Lesen/Umschalten ohne KI-Aufrufe', not ai_calls, str(ai_calls[:2]))

    # Notiz anlegen, dann geänderte Datei erneut hochladen
    page.evaluate("""() => { const p=[...document.querySelectorAll('#reader p.de, #reader .de p')].find(x=>x.innerText.includes('unmittelbare Besitzerin'));
      p.scrollIntoView({block:'center'}); const r=document.createRange(); r.selectNodeContents(p); const s=getSelection(); s.removeAllRanges(); s.addRange(r); }""")
    page.wait_for_selector('[data-testid=selection-menu]', timeout=5000)
    page.click('[data-testid=selection-menu] button:has-text("批注")')
    page.fill('[role=dialog] textarea', 'Meine Notiz zu § 854')
    page.click('[role=dialog] button:has-text("Speichern")'); time.sleep(0.4)

    with open(md, 'a', encoding='utf-8') as f: pass
    txt = open(md, encoding='utf-8').read().replace('ist damit unmittelbare Besitzerin', 'ist damit unmittelbare Besitzerin (überarbeitet)')
    open(md, 'w', encoding='utf-8').write(txt)
    page.goto(BASE + '/upload')
    page.set_input_files('[data-testid=file-input]', [md])
    page.wait_for_selector('[data-testid=md-results] a', timeout=20000)
    check('Erneuter Upload aktualisiert', '↻ aktualisiert' in page.locator('[data-testid=md-results]').inner_text())
    page.goto(case_url + '&tab=gutachten'); time.sleep(1)
    g2 = page.locator('#reader').inner_text()
    check('Neuer Text sichtbar, Notiz erhalten', '(überarbeitet)' in g2 and 'Meine Notiz zu § 854' in g2)
    page.goto(BASE + '/faelle'); time.sleep(0.6)
    rows = page.locator('main a', has_text='Fall 3 – Der verliehene Mercedes').count()
    check('Kein Duplikat, Ordner erhalten', rows == 1 and 'Sachenrecht' in page.locator('main').inner_text())

    page.goto(BASE + '/merksaetze?tab=pruefen'); time.sleep(0.8)
    check('Merksatz aus Markdown zur Prüfung', page.locator('[data-testid=proposal]', has_text='Besitz').count() >= 1)

    page.goto(case_url + '&tab=gutachten'); time.sleep(0.5)
    page.click('summary:has-text("Exportieren")')
    with page.expect_download() as dl:
        page.click('[data-testid=export-md]')
    out = open(dl.value.path(), encoding='utf-8').read()
    check('Export wieder im 5.6-Format', '<details><summary>中文</summary>\n\n' in out and '## A. Anspruch der B gegen D' in out)

    # iPad Hochformat
    page.set_viewport_size({'width': 834, 'height': 1194}); time.sleep(0.5)
    page.screenshot(path=f'{SHOTS}/md_04_portrait.png')
    check('Keine JS-Fehler', not errors, '; '.join(errors[:3]))
    b.close()

ok = sum(1 for r in results if r[1])
print(f'\n{ok}/{len(results)} Prüfungen bestanden')
sys.exit(0 if ok == len(results) else 1)
