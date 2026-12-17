"""Erzeugt selbst verfasste Testmaterialien (keine urheberrechtlich geschützten Originale).

python3 tests/fixtures/make_fixtures.py  → tests/fixtures/out/
"""
import os
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
from reportlab.lib.styles import ParagraphStyle
import docx
from pptx import Presentation
from pptx.util import Pt

OUT = os.path.join(os.path.dirname(__file__), 'out')
os.makedirs(OUT, exist_ok=True)
pdfmetrics.registerFont(TTFont('DV', '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'))
pdfmetrics.registerFont(TTFont('DVB', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'))
body = ParagraphStyle('b', fontName='DV', fontSize=11, leading=15)
head = ParagraphStyle('h', fontName='DVB', fontSize=14, leading=18)
mono = ParagraphStyle('m', fontName='DV', fontSize=10.5, leading=14)

SV = [
    ('h', 'Fall 3 – Der verliehene Mercedes'),
    ('p', 'Bettina (B) ist Eigentümerin eines Mercedes C 200. Am 3. März 2026 leiht sie das Fahrzeug ihrem Bekannten Carl (C) für eine Urlaubsreise bis zum 20. März 2026. Die Zulassungsbescheinigung Teil II behält B in ihrer Wohnung.'),
    ('p', 'C gerät während der Reise in Geldnot. Am 10. März 2026 bietet er den Wagen über ein Online-Portal für 18.000 Euro an. Dora (D) meldet sich und besichtigt das Fahrzeug. C erklärt, er sei Eigentümer, die Zulassungsbescheinigung Teil II liege „noch beim Steuerberater“. D verlangt die Vorlage nicht weiter, weil ihr der Preis günstig erscheint und C einen seriösen Eindruck macht.'),
    ('p', 'Am 12. März 2026 einigen sich C und D über den Eigentumsübergang; D zahlt 18.000 Euro, C übergibt ihr Fahrzeug und Schlüssel. Als B am 21. März 2026 von den Vorgängen erfährt, verlangt sie von D die Herausgabe des Mercedes.'),
    ('p', 'Bearbeitervermerk: Hat B gegen D einen Anspruch auf Herausgabe des Mercedes? Ansprüche aus §§ 812 ff., 823 ff. BGB sind nicht zu prüfen.'),
]

SKIZZE = """A. Anspruch der B gegen D auf Herausgabe aus § 985 BGB
I. Eigentum der B
1. Ursprüngliches Eigentum der B (+)
2. Verlust durch Übereignung C an D, § 929 S. 1 BGB
a) Einigung und Übergabe (+), 12.3.
b) Berechtigung des C (-), C nur Entleiher → Nichtberechtigter
c) Gutgläubiger Erwerb, § 932 I 1 BGB
aa) Rechtsgeschäft i.S.e. Verkehrsgeschäfts (+)
bb) Guter Glaube, § 932 II BGB
Def.: Grob fahrlässig handelt, wer die im Verkehr erforderliche Sorgfalt in ungewöhnlich hohem Maße verletzt und dasjenige unbeachtet lässt, was im gegebenen Fall jedem hätte einleuchten müssen.
P: Zulassungsbescheinigung Teil II nicht vorgelegt → Rspr.: beim Gebrauchtwagenkauf grds. grob fahrlässig, wenn Erwerber sich ZB II nicht vorlegen lässt → bösgläubig (-)
Beachte: Ausnahmen bei besonderen Umständen (z.B. Händler) – hier (-)
cc) Kein Abhandenkommen, § 935 I BGB – Leihe = freiwillige Besitzaufgabe (+), aber wegen bb) irrelevant
3. Zwischenergebnis: B weiterhin Eigentümerin (+)
II. Besitz der D
Def.: Besitz ist die tatsächliche Sachherrschaft über eine Sache, die von einem natürlichen Herrschaftswillen getragen ist.
D hat Fahrzeug und Schlüssel → unmittelbarer Besitz, § 854 I BGB (+)
III. Kein Recht zum Besitz, § 986 BGB
Kein eigenes Recht, kein abgeleitetes: Leihe B–C endet 20.3., Weitergabe ohnehin nicht gestattet (§ 603 S. 2 BGB) (-)
B. Ergebnis: Anspruch aus § 985 BGB (+)"""

FOLIEN = [
    ('Gutgläubiger Erwerb beweglicher Sachen', ['Vorlesung Sachenrecht – Einheit 5', 'Selbst verfasstes Testmaterial']),
    ('Grundlagen: Besitz', ['Def.: Besitz ist die tatsächliche Herrschaft über eine Sache, getragen von einem Herrschaftswillen.', '§ 854 I BGB: Erwerb durch Erlangung der tatsächlichen Gewalt', 'Abgrenzung: unmittelbarer / mittelbarer Besitz (§ 868 BGB)']),
    ('§ 932 BGB – Struktur', ['Einigung + Übergabe nach § 929 S. 1 BGB', 'Nichtberechtigung des Veräußerers', 'Rechtsgeschäft i.S.e. Verkehrsgeschäfts', 'Guter Glaube (§ 932 II BGB)', 'Kein Abhandenkommen (§ 935 BGB)']),
    ('Guter Glaube – § 932 II BGB', ['Nicht in gutem Glauben: Kenntnis oder grob fahrlässige Unkenntnis', 'Kfz: Zulassungsbescheinigung Teil II als Indiz', 'Beweislast: Bösgläubigkeit muss der Alteigentümer beweisen („es sei denn“)']),
    ('Abhandenkommen – § 935 BGB', ['Unfreiwilliger Verlust des unmittelbaren Besitzes', 'Leihe, Miete, Verwahrung → freiwillige Weggabe → kein Abhandenkommen', 'Rückausnahme § 935 II BGB: Geld, Inhaberpapiere, öffentliche Versteigerung']),
]


def make_pdf(path, items):
    doc = SimpleDocTemplate(path, pagesize=A4, leftMargin=60, rightMargin=60)
    story = []
    for kind, text in items:
        story.append(Paragraph(text, head if kind == 'h' else body))
        story.append(Spacer(1, 10))
    doc.build(story)


make_pdf(os.path.join(OUT, 'Fall 3 Sachverhalt.pdf'), SV)
make_pdf(os.path.join(OUT, 'Fall 3 Lösungsskizze.pdf'), [('m', l) for l in SKIZZE.split('\n')])

# Fall 4: nur Sachverhalt (Word)
d = docx.Document()
d.add_heading('Fall 4 – Die vergessene Uhr', level=1)
d.add_paragraph('Viktor (V) vergisst am 2. Mai 2026 seine Armbanduhr im Café des Kunz (K). K findet die Uhr und verkauft sie am 9. Mai 2026 an den gutgläubigen Erich (E), der 400 Euro bezahlt und die Uhr mitnimmt.')
d.add_paragraph('Bearbeitervermerk: Kann V von E die Herausgabe der Uhr verlangen?')
d.save(os.path.join(OUT, 'Fall 4 SV.docx'))

# Folien (PowerPoint)
prs = Presentation()
for title, bullets in FOLIEN:
    s = prs.slides.add_slide(prs.slide_layouts[1])
    s.shapes.title.text = title
    tf = s.placeholders[1].text_frame
    tf.text = bullets[0]
    for b in bullets[1:]:
        p = tf.add_paragraph(); p.text = b
prs.save(os.path.join(OUT, 'VL Sachenrecht Folien Gutgläubiger Erwerb.pptx'))
print('Fixtures in', OUT, os.listdir(OUT))
