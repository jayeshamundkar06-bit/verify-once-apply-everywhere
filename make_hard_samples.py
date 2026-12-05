# Generates realistic synthetic certificates into samples_hard/
# Features: bilingual English/Marathi labels, stamps/seals, perspective skew,
# glare/shadow, noise, low-quality JPEG compression, and varied text formats.
import io, json, os, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter

random.seed(42)

FONT_PATH = 'C:/Windows/Fonts/Nirmala.ttc'

def get_font(size):
    try:
        return ImageFont.truetype(FONT_PATH, size)
    except Exception:
        return ImageFont.load_default()

HEADER_BILINGUAL = {
    'aadhaar': ('GOVERNMENT OF INDIA / भारत सरकार', 'UNIQUE IDENTIFICATION AUTHORITY OF INDIA / भारतीय विशिष्ट ओळख प्राधिकरण', 'IDENTITY CARD / ओळखपत्र'),
    'income_certificate': ('GOVERNMENT OF MAHARASHTRA / महाराष्ट्र शासन', 'OFFICE OF THE TAHSILDAR / तहसीलदार कार्यालय', 'INCOME CERTIFICATE / उत्पन्न प्रमाणपत्र'),
    'marksheet': ('MAHARASHTRA STATE BOARD / महाराष्ट्र राज्य मंडळ', 'HIGHER SECONDARY EDUCATION / उच्च माध्यमिक शिक्षण मंडळ', 'STATEMENT OF MARKS / गुणपत्रिका'),
    'domicile_certificate': ('GOVERNMENT OF MAHARASHTRA / महाराष्ट्र शासन', 'EXECUTIVE MAGISTRATE OFFICE / कार्यकारी दंडाधिकारी कार्यालय', 'DOMICILE & NATIONALITY CERTIFICATE / अधिवास व राष्ट्रीयत्व प्रमाणपत्र')
}

LABEL_BILINGUAL = {
    'name': 'Name / नाव',
    'dob': 'Date of Birth / जन्म दिनांक',
    'annual_income': 'Annual Family Income / वार्षिक उत्पन्न',
    'issue_date': 'Date of Issue / जारी दिनांक',
    'percent': 'Total Marks / गुण टक्केवारी',
    'state': 'State of Domicile / अधिवास राज्य'
}

MARATHI_WORDS = {
    'Aditi': 'अदिती', 'Gaikwad': 'गायकवाड', 'Kulkarni': 'कुलकर्णी', 'Aman': 'अमन',
    'Deshmukh': 'देशमुख', 'More': 'मोरे', 'Priya': 'प्रिया', 'Karan': 'करण',
    'Patil': 'पाटील', 'Neha': 'नेहा', 'Omkar': 'ओंकार', 'Pawar': 'पवार',
    'Pooja': 'पूजा', 'Shinde': 'शिंदे', 'Vikram': 'विक्रम', 'Jadhav': 'जाधव',
    'Maharashtra': 'महाराष्ट्र', 'Gujarat': 'गुजरात', 'Karnataka': 'कर्नाटक'
}

def to_marathi(text):
    return ' '.join(MARATHI_WORDS.get(w, w) for w in str(text).split())

MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

def format_date(d_str, variant):
    parts = d_str.split('-')
    if len(parts) != 3: return d_str
    y, m, d = parts[0], parts[1], parts[2]
    m_int = int(m)
    mon_name = MONTHS[m_int - 1]
    if variant % 4 == 0:
        return f"{d}/{m}/{y}"
    elif variant % 4 == 1:
        return f"{int(d)} {mon_name} {y}"
    elif variant % 4 == 2:
        return f"{d}-{mon_name}-{y}"
    else:
        return d_str

def format_income(val, variant):
    n = int(val)
    # Indian comma format
    s = str(n)
    if len(s) > 3:
        last3 = s[-3:]
        rest = s[:-3]
        groups = []
        while len(rest) > 2:
            groups.insert(0, rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.insert(0, rest)
        formatted = ','.join(groups) + ',' + last3
    else:
        formatted = s

    if variant % 4 == 0:
        return f"Rs. {formatted}/-"
    elif variant % 4 == 1:
        lakh = n / 100000.0
        return f"INR {formatted} ({lakh:.2f} Lakh)"
    elif variant % 4 == 2:
        return f"₹{formatted}"
    else:
        return f"Rs. {formatted} only"

def format_percent(val, variant):
    p = float(val)
    if variant % 3 == 0:
        return f"{int(p)}%"
    elif variant % 3 == 1:
        return f"{p:.2f}%"
    else:
        return f"{p:.2f} (Grade: First Class)"

def draw_stamp(draw_on_img, x, y, seed):
    rng = random.Random(seed)
    stamp = Image.new('RGBA', (180, 180), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stamp)
    color = rng.choice([
        (25, 55, 140, 190),   # Official blue
        (130, 25, 30, 180),   # Official red
        (70, 30, 120, 190),   # Violet
    ])
    sd.ellipse([6, 6, 174, 174], outline=color, width=3)
    sd.ellipse([16, 16, 164, 164], outline=color, width=1)
    
    f_stamp_sm = get_font(13)
    f_stamp_lg = get_font(15)
    
    sd.text((90, 42), 'GOVT. OF MAHARASHTRA', font=f_stamp_sm, fill=color, anchor='mm')
    sd.text((90, 70), '★ VERIFIED ★', font=f_stamp_lg, fill=color, anchor='mm')
    sd.text((90, 95), 'सत्यमेव जयते', font=f_stamp_sm, fill=color, anchor='mm')
    sd.text((90, 122), 'SEAL & SIGNATURE', font=f_stamp_sm, fill=color, anchor='mm')
    sd.text((90, 145), f"REF: {rng.randint(1000, 9999)}/2026", font=f_stamp_sm, fill=color, anchor='mm')
    
    stamp = stamp.rotate(rng.uniform(-25, 25), expand=True, resample=Image.Resampling.BICUBIC)
    draw_on_img.paste(stamp, (x, y), stamp)

def apply_lighting_and_shadow(img, seed):
    rng = random.Random(seed)
    w, h = img.size
    # Create smooth gradient overlay for uneven shadow/glare
    gradient = Image.new('L', (w, h), 255)
    gd = ImageDraw.Draw(gradient)
    corner = rng.choice(['top-left', 'top-right', 'bottom-left', 'bottom-right'])
    max_shadow = rng.randint(40, 90)
    for i in range(h):
        # subtle vignette from top to bottom
        factor = int((i / h) * max_shadow)
        gd.line([(0, i), (w, i)], fill=255 - factor)
    
    # Apply soft glare in another spot
    glare = Image.new('RGB', (w, h), (255, 255, 255))
    shadowed = Image.composite(img, Image.new('RGB', (w, h), (180, 175, 165)), gradient)
    return Image.blend(img, shadowed, 0.45)

def apply_perspective_quad(img, seed):
    rng = random.Random(seed)
    w, h = img.size
    dx1 = rng.uniform(-25, 25)
    dy1 = rng.uniform(-20, 20)
    dx2 = rng.uniform(-25, 25)
    dy2 = rng.uniform(-20, 20)
    quad = (
        0 + dx1, 0 + dy1,
        0 - dx2, h - dy1,
        w + dx2, h + dy2,
        w - dx1, 0 - dy2
    )
    return img.transform((w, h), Image.Transform.QUAD, data=quad, fillcolor=(235, 230, 220), resample=Image.Resampling.BICUBIC)

def generate_hard_document(doc_type, fields, case_id, doc_idx):
    seed = hash(f"{case_id}_{doc_type}") & 0xFFFFFFFF
    rng = random.Random(seed)

    # Base canvas: off-white paper tone
    bg_tone = (rng.randint(242, 250), rng.randint(238, 246), rng.randint(228, 238))
    img = Image.new('RGB', (1050, 720), bg_tone)
    d = ImageDraw.Draw(img)

    # Document border: double certificate border
    d.rectangle([18, 18, 1032, 702], outline=(50, 45, 40), width=3)
    d.rectangle([25, 25, 1025, 695], outline=(140, 130, 115), width=1)

    # Watermark (mandatory: SAMPLE DOCUMENT - NOT REAL)
    f_watermark = get_font(18)
    d.text((525, 45), 'SAMPLE DOCUMENT - NOT REAL - FOR HACKATHON DEMO', font=f_watermark, fill=(210, 40, 40), anchor='mm')

    # Header Box
    h_top, h_bottom = 70, 185
    d.rectangle([45, h_top, 1005, h_bottom], fill=(rng.randint(235, 242), rng.randint(230, 238), rng.randint(220, 228)), outline=(70, 65, 55), width=2)
    
    dept, office, doc_title = HEADER_BILINGUAL.get(doc_type, ('GOVERNMENT OF INDIA / भारत सरकार', 'OFFICE', 'CERTIFICATE'))
    f_hdr1 = get_font(19)
    f_hdr2 = get_font(16)
    f_hdr3 = get_font(26)

    d.text((525, h_top + 25), dept, font=f_hdr1, fill=(20, 20, 20), anchor='mm')
    d.text((525, h_top + 55), office, font=f_hdr2, fill=(60, 60, 60), anchor='mm')
    d.text((525, h_top + 88), doc_title, font=f_hdr3, fill=(10, 30, 90), anchor='mm')

    # Content Fields
    f_label = get_font(20)
    f_val = get_font(22)
    y = 230

    for k, v in fields.items():
        lbl = LABEL_BILINGUAL.get(k, k)
        # Format the values realistically
        if k == 'name':
            m_name = to_marathi(v)
            val_str = f"{v} / {m_name}"
        elif k in ['dob', 'issue_date']:
            val_str = format_date(v, doc_idx)
        elif k == 'annual_income':
            val_str = format_income(v, doc_idx)
        elif k == 'percent':
            val_str = format_percent(v, doc_idx)
        elif k == 'state':
            val_str = f"{v} / {to_marathi(v)}"
        else:
            val_str = str(v)

        d.text((65, y), f"{lbl}:", font=f_label, fill=(40, 40, 40))
        d.text((450, y), val_str, font=f_val, fill=(10, 10, 10))
        # subtle underline dotted guide
        d.line([(448, y + 28), (990, y + 28)], fill=(190, 185, 175), width=1)
        y += 68

    # Add official fake stamp/seal in bottom right
    draw_stamp(img, 760, 480, seed)

    # Add official signatory text in bottom left
    f_sign = get_font(15)
    d.text((80, 570), 'Digitally Signed by Competent Authority', font=f_sign, fill=(70, 70, 70))
    d.text((80, 595), 'सक्षम प्राधिकाऱ्याची डिजिटल स्वाक्षरी', font=f_sign, fill=(70, 70, 70))
    d.text((80, 620), f"Date / दिनांक: 2026-05-{rng.randint(10, 28):02d}", font=f_sign, fill=(90, 90, 90))

    # Apply realistic mobile photo effects:
    # 1. Perspective skew
    img = apply_perspective_quad(img, seed)

    # 2. Rotation up to 6 degrees
    rot_angle = rng.uniform(-5.5, 5.5)
    img = img.rotate(rot_angle, expand=True, fillcolor=(235, 230, 220), resample=Image.Resampling.BICUBIC)

    # 3. Uneven lighting / shadow
    img = apply_lighting_and_shadow(img, seed)

    # 4. Slight Gaussian blur / lens softness
    img = img.filter(ImageFilter.GaussianBlur(rng.uniform(0.4, 0.9)))

    # 5. Low-quality JPEG compression artifact simulation + downscale
    target_w = rng.randint(780, 920)
    aspect = img.size[1] / img.size[0]
    target_h = int(target_w * aspect)
    img = img.resize((target_w, target_h), Image.Resampling.LANCZOS)

    buf = io.BytesIO()
    img.save(buf, format='JPEG', quality=rng.randint(45, 62))
    buf.seek(0)
    final_img = Image.open(buf)

    return final_img

def main():
    os.makedirs('samples_hard', exist_ok=True)
    cases = json.load(open('cases.json'))[::4]
    total_docs = 0
    print(f"Generating realistic documents into samples_hard/ for {len(cases)} cases...")

    for i, c in enumerate(cases):
        case_dir = f"samples_hard/{c['id']}"
        os.makedirs(case_dir, exist_ok=True)
        for doc_idx, (doc_type, fields) in enumerate(c['docs'].items()):
            img = generate_hard_document(doc_type, fields, c['id'], i + doc_idx)
            out_path = f"{case_dir}/{doc_type}.png"
            img.save(out_path, format='PNG')
            total_docs += 1

    print(f"Done! Successfully generated {total_docs} hard sample documents across {len(cases)} cases into samples_hard/.")

if __name__ == '__main__':
    main()
