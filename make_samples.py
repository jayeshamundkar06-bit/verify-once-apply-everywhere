# Draws synthetic (fake, clearly watermarked) certificates as PNGs for 15 of the 60 cases. Needs: pip install pillow
import json, os, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter
random.seed(1)
TITLES = {'aadhaar': 'IDENTITY CARD', 'income_certificate': 'INCOME CERTIFICATE', 'marksheet': 'STATEMENT OF MARKS', 'domicile_certificate': 'DOMICILE CERTIFICATE'}
LABEL = {'name': 'Name', 'dob': 'Date of Birth', 'annual_income': 'Annual Income (Rs.)', 'issue_date': 'Date of Issue', 'percent': 'Percentage', 'state': 'State of Domicile'}
def font(sz):
    for p in ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'DejaVuSans.ttf']:
        try: return ImageFont.truetype(p, sz)
        except Exception: pass
    return ImageFont.load_default()
cases = json.load(open('cases.json'))[::4]
for i, c in enumerate(cases):
    os.makedirs(f"samples/{c['id']}", exist_ok=True)
    for doc, fields in c['docs'].items():
        img = Image.new('RGB', (900, 560), 'white'); d = ImageDraw.Draw(img)
        d.rectangle([10, 10, 890, 550], outline='black', width=3)
        d.text((40, 30), 'SAMPLE DOCUMENT - NOT REAL - FOR HACKATHON DEMO', fill='red', font=font(20))
        d.text((40, 80), TITLES[doc], fill='black', font=font(38))
        y = 180
        for k, v in fields.items():
            d.text((40, y), f"{LABEL[k]}: {v}", fill='black', font=font(30)); y += 70
        if i % 3 == 0: img = img.filter(ImageFilter.GaussianBlur(1.2))
        img = img.rotate(random.uniform(-3, 3), expand=True, fillcolor='white')
        img.save(f"samples/{c['id']}/{doc}.png")
print('done:', len(cases), 'cases')
