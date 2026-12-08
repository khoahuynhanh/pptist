# Kiểm chứng độc lập bằng font thật (PIL + Roboto / Noto Sans CJK JP) cho
# tính năng Ảnh → Layout cách 1 (ảnh gốc làm nền + textbox overlay):
#   (d) mỗi ô chữ overlay phải vừa khung — chiều rộng 1 dòng <= hộp trừ
#       inset thật của ô, chiều cao số dòng x cỡ x 1.4 <= hộp trừ inset
#       thật. Không dùng measurer của code, không dùng ước lượng ký tự:
#       đo thật bằng font hệ thống.
#   (e) mỗi overlay nằm đè lên đúng vùng chữ gốc: so tâm dải glyph của
#       overlay với tâm hộp chữ Gemini trong fixture — báo độ lệch lớn nhất.
#       Đồng thời render ảnh gốc + hộp Gemini (xanh lá) + hộp overlay (đỏ)
#       ra /tmp/overlay-render-v3.png để đối chiếu bằng mắt.
#
# Cách chạy (từ gốc repo):
#   1. Dựng overlay từ JSON Gemini thật bằng code mới nhất (harness Node):
#        ./node_modules/.bin/esbuild /tmp/harness_imageToLayout.mts --bundle \
#          --platform=node --format=esm --outfile=/tmp/harness_imageToLayout.mjs \
#          --alias:@=/home/hatch/workspace/pptist-src/src
#        node /tmp/harness_imageToLayout.mjs > /tmp/harness_out.json
#        python3 -c "import json; raw=open('/tmp/harness_out.json').read(); \
#          d=json.loads(raw[raw.index(chr(10)+'{')+1:]); \
#          json.dump(d, open('/tmp/harness_parsed.json','w'))"
#   2. python3 scripts/check-text-fit-pil.py [/tmp/harness_parsed.json]
import json, math, sys
from PIL import Image, ImageDraw, ImageFont

ROBOTO = {'Regular': '/home/hatch/.fonts/Roboto-Regular.ttf', 'Bold': '/home/hatch/.fonts/Roboto-Medium.ttf'}
CJK = '/usr/share/fonts/opentype/noto/NotoSansCJK-{}.ttc'
cache = {}
def font_for(family, size, bold):
    key = (family, size, bold)
    if key in cache: return cache[key]
    if family == 'Meiryo':
        path = CJK.format('Bold' if bold else 'Regular')
        f = ImageFont.truetype(path, size, index=0)
    else:
        path = ROBOTO['Bold' if bold else 'Regular']
        f = ImageFont.truetype(path, size)
    cache[key] = f
    return f

def text_w(s, family, size, bold):
    return font_for(family, size, bold).getlength(s)

def wrap_lines(text, max_w, family, size, bold):
    lines = []
    for para in text.split('\n'):
        if not para:
            lines.append(''); continue
        line, last_space = '', -1
        for ch in para:
            nxt = line + ch
            if text_w(nxt, family, size, bold) <= max_w:
                line = nxt
                if ch == ' ': last_space = len(line) - 1
                continue
            if last_space >= 0:
                head = line[:last_space]
                if head: lines.append(head)
                line = line[last_space+1:] + ch
                last_space = -1
            else:
                if line: lines.append(line)
                line = ch
        if line: lines.append(line)
    return lines

TRUE = {  # cỡ chữ thật trên slide (px, slide 1280) — đo từ ảnh gốc, xem báo cáo
 'GENKI': 39, '誰かのために': 15, 'AGRI NEXT': 15, 'Tổng quan dự án': 32,
 '\u3010Tổng quan\u3011': 24, 'Ứng dụng AI': 15, '\u3010Mục tiêu\u3011': 24,
 'Giảm công việc': 15, 'Thành viên nhóm': 30, 'Anh Khoa': 30,
 'Phụ trách hình ảnh': 19, 'Gia Hân': 30, 'Phụ trách tiếng Nhật': 19,
 'Cảnh Nguyễn': 30, 'Phụ trách kỹ thuật': 19, '© Sorimachi': 15, '1': 15,
}
def true_font(text):
    for k, v in TRUE.items():
        if text.startswith(k): return v
    return None

SLIDE_W, SLIDE_H = 1280, 720
ORIG_IMG = '/home/hatch/workspace/user/media_library/image/image-c60a2029.png'  # 1672x941, đúng ảnh fixture v3
FIXTURE = '/home/hatch/workspace/pptist-src/scripts/fixtures/genki-slide1-gemini-v3.json'

d = json.load(open(sys.argv[1] if len(sys.argv) > 1 else '/tmp/harness_parsed.json'))
fix = json.load(open(FIXTURE))
gem_texts = [e for e in fix['elements'] if e['type'] == 'text']
texts = [e for e in d['elements'] if e['type'] == 'text']
assert len(texts) == len(gem_texts), f"overlay {len(texts)} != vung text Gemini {len(gem_texts)}"
# Map hộp Gemini 0-1000 sang tọa độ slide (slide chiếm toàn khung ảnh).
def gemini_to_slide(e):
    return (e['x'] / 1000 * SLIDE_W, e['y'] / 1000 * SLIDE_H,
            e['w'] / 1000 * SLIDE_W, e['h'] / 1000 * SLIDE_H)

fails = 0
max_dev = 0.0
max_dev_name = ''
print(f"{'text':28} {'font':>4} {'true':>4} {'ratio':>5}  {'box WxH':>11}  {'need W':>6} {'need H':>6}  {'dev':>5}  OK?")
for el, g in zip(texts, gem_texts):
    fs = el['fontSize']
    fam = el['font']
    text = el['text']
    bold = el.get('bold', False)
    assert text[:30] == g['text'][:30], f"thu tu text lech: overlay {text[:30]!r} vs Gemini {g['text'][:30]!r}"
    inset = el.get('inset') or [10, 10, 10, 10]  # [tren, phai, duoi, trai]
    avail_w = el['width'] - inset[1] - inset[3]
    avail_h = el['height'] - inset[0] - inset[2]
    lines = wrap_lines(text, avail_w, fam, fs, bold)
    need_w = max(text_w(l, fam, fs, bold) for l in lines) if lines else 0
    need_h = len(lines) * fs * 1.4
    ok = need_w <= avail_w + 0.5 and need_h <= avail_h + 0.5
    if not ok: fails += 1
    # (e) độ lệch: chữ 1 dòng so tâm dải glyph với tâm hộp Gemini; chữ
    # nhiều dòng so mép trên dòng đầu với mép trên hộp Gemini (tâm hộp
    # nhiều dòng lệch nhau là đúng vì hộp overlay cao hơn hộp ôm glyph).
    gx, gy, gw, gh = gemini_to_slide(g)
    gcx, gcy = gx + gw / 2, gy + gh / 2
    single = len(lines) == 1  # so dong that su sau khi ngat dong
    if single:
        if el.get('fill'):
            ocx, ocy = el['left'] + el['width'] / 2, el['top'] + el['height'] / 2  # vAlign middle
        else:
            ocx, ocy = el['left'] + el['width'] / 2, el['top'] + inset[0] + fs * 0.7  # vAlign top
        dev = math.hypot(ocx - gcx, ocy - gcy)
    else:
        dev = abs((el['top'] + inset[0] + fs * 0.2) - gy)
    if dev > max_dev:
        max_dev, max_dev_name = dev, text[:28]
    tf = true_font(text)
    ratio = f"{fs/tf:.2f}x" if tf else '-'
    print(f"{text[:28]:28} {fs:4} {str(tf or '-'):>4} {ratio:>5}  {int(el['width'])}x{int(el['height']):>4}  {need_w:6.0f} {need_h:6.0f}  {dev:5.1f}  {'OK' if ok else 'OVERFLOW'}")
print(f"\n{fails} OVERFLOW / {len(texts)} text elements")
print(f"do lech lon nhat overlay vs chu goc: {max_dev:.1f}px (\"{max_dev_name}\")")

# Render đối chiếu: ảnh gốc + hộp Gemini (xanh lá) + hộp overlay (đỏ).
img = Image.open(ORIG_IMG).convert('RGB')
sx, sy = img.width / SLIDE_W, img.height / SLIDE_H
draw = ImageDraw.Draw(img)
for g in gem_texts:
    gx, gy, gw, gh = gemini_to_slide(g)
    draw.rectangle([gx * sx, gy * sy, (gx + gw) * sx, (gy + gh) * sy], outline=(0, 180, 0), width=3)
for el in texts:
    draw.rectangle([el['left'] * sx, el['top'] * sy, (el['left'] + el['width']) * sx, (el['top'] + el['height']) * sy], outline=(255, 0, 0), width=3)
img.save('/tmp/overlay-render-v3.png')
print('render: /tmp/overlay-render-v3.png')
