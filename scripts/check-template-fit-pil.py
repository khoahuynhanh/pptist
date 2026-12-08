# Kiểm chứng độc lập bằng font thật (PIL + Roboto / Noto Sans CJK JP) cho
# tính năng Ảnh → Mẫu sạch kiểu Genki: mỗi ô chữ sau khi dựng phải vừa
# khung — chiều cao số dòng x cỡ x lineHeight <= hộp trừ đúng inset dọc
# của ô đó (harness ghi inset thật của từng ô).
#
# Cách chạy (từ gốc repo):
#   1. Chạy test hồi quy (nó xuất /tmp/template_harness.json cho fixture Genki):
#        ./node_modules/.bin/esbuild scripts/template-rebuild-check.mts --bundle \
#          --platform=node --format=esm --outfile=/tmp/template-rebuild-check.mjs \
#          --alias:@=/home/hatch/workspace/pptist-src/src
#        node /tmp/template-rebuild-check.mjs
#   2. python3 scripts/check-template-fit-pil.py [/tmp/template_harness.json]
#
# Lưu ý: máy này không có Montserrat — tiêu đề Montserrat đo bằng Roboto
# Bold nhân hệ số rộng 1.08 (Montserrat Bold rộng hơn Roboto Bold khoảng
# 6-8% ở chữ thường, nên đây là kiểm tra bảo thủ).
import json
import sys
from PIL import ImageFont

ROBOTO = {'Regular': '/home/hatch/.fonts/Roboto-Regular.ttf', 'Bold': '/home/hatch/.fonts/Roboto-Medium.ttf'}
CJK = '/usr/share/fonts/opentype/noto/NotoSansCJK-{}.ttc'
cache = {}

def font_for(family, size, bold):
    key = (family, size, bold)
    if key in cache:
        return cache[key]
    if family == 'Meiryo':
        path = CJK.format('Bold' if bold else 'Regular')
        f = ImageFont.truetype(path, size, index=0)
    else:
        path = ROBOTO['Bold' if bold else 'Regular']
        f = ImageFont.truetype(path, size)
    cache[key] = f
    return f

def text_w(s, family, size, bold):
    w = font_for(family, size, bold).getlength(s)
    if family == 'Montserrat':
        w *= 1.08
    return w

def wrap_lines(text, max_w, family, size, bold):
    lines = []
    for para in text.split('\n'):
        if not para:
            lines.append('')
            continue
        line, last_space = '', -1
        for ch in para:
            nxt = line + ch
            if text_w(nxt, family, size, bold) <= max_w:
                line = nxt
                if ch == ' ':
                    last_space = len(line) - 1
                continue
            if last_space >= 0:
                head = line[:last_space]
                if head:
                    lines.append(head)
                line = line[last_space + 1:] + ch
                last_space = -1
            else:
                if line:
                    lines.append(line)
                line = ch
        if line:
            lines.append(line)
    return lines

d = json.load(open(sys.argv[1] if len(sys.argv) > 1 else '/tmp/template_harness.json'))
texts = [e for e in d['elements'] if e['type'] == 'text']
fails = 0
print(f"{'text':30} {'font':>4} {'fam':>10} {'box WxH':>11}  {'need W':>6} {'need H':>6}  OK?")
for el in texts:
    fs = el['fontSize']
    fam = el['font']
    text = el['text']
    bold = bool(el.get('bold'))
    lh = el.get('lineHeight', 1.4)
    inset = el.get('inset', [10, 10, 10, 10])
    avail_w = el['width'] - inset[1] - inset[3]
    avail_h = el['height'] - inset[0] - inset[2]
    lines = wrap_lines(text, avail_w, fam, fs, bold)
    need_w = max(text_w(l, fam, fs, bold) for l in lines) if lines else 0
    need_h = len(lines) * fs * lh
    ok = need_w <= avail_w + 0.5 and need_h <= avail_h + 0.5
    if not ok:
        fails += 1
    print(f"{text[:30]:30} {fs:4} {fam:>10}  {int(el['width'])}x{int(el['height']):>4}  {need_w:6.0f} {need_h:6.0f}  {'OK' if ok else 'OVERFLOW'}")
print(f"\n{fails} OVERFLOW / {len(texts)} text elements")
sys.exit(1 if fails else 0)
