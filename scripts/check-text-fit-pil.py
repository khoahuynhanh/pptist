# Kiểm chứng độc lập bằng font thật (PIL + Roboto / Noto Sans CJK JP):
# mỗi ô chữ sau khi sửa phải vừa khung — chiều rộng 1 dòng <= hộp-20,
# chiều cao số dòng x cỡ x 1.4 <= hộp-20. Không dùng measurer của code,
# không dùng ước lượng ký tự: đo thật bằng font hệ thống.
#
# Cách chạy (từ gốc repo):
#   1. Dựng slide từ JSON Gemini thật bằng code mới nhất (harness Node):
#        ./node_modules/.bin/esbuild /tmp/harness_imageToLayout.mts --bundle \
#          --platform=node --format=esm --outfile=/tmp/harness_imageToLayout.mjs \
#          --alias:@=/home/hatch/workspace/pptist-src/src
#        node /tmp/harness_imageToLayout.mjs > /tmp/harness_out.json
#        python3 -c "import json; raw=open('/tmp/harness_out.json').read(); \
#          d=json.loads(raw[raw.index(chr(10)+'{')+1:]); \
#          json.dump(d, open('/tmp/harness_parsed.json','w'))"
#   2. python3 scripts/check-text-fit-pil.py [/tmp/harness_parsed.json]
# Lưu ý: harness cắt text còn 60 ký tự nên script lấy lại text đầy đủ
# từ scripts/fixtures/genki-slide1-gemini-v1.json để đo.
import json, re, html
from PIL import ImageFont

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
 '【Tổng quan】': 24, 'Ứng dụng AI': 15, '【Mục tiêu】': 24,
 'Giảm công việc': 15, 'Thành viên nhóm': 30, 'Anh Khoa': 30,
 'Phụ trách hình ảnh': 19, 'Gia Hân': 30, 'Phụ trách tiếng Nhật': 19,
 'Cảnh Nguyễn': 30, 'Phụ trách kỹ thuật': 19, '© Sorimachi': 15, '1': 15,
}
def true_font(text):
    for k, v in TRUE.items():
        if text.startswith(k): return v
    return None

import sys
d = json.load(open(sys.argv[1] if len(sys.argv) > 1 else '/tmp/harness_parsed.json'))
fix = json.load(open('/home/hatch/workspace/pptist-src/scripts/fixtures/genki-slide1-gemini-v1.json'))
BOLD = {e['text']: bool(e.get('bold')) for e in fix['elements'] if e['type'] == 'text'}
FULL = {e['text'][:60]: e['text'] for e in fix['elements'] if e['type'] == 'text'}  # harness cắt text còn 60 ký tự -> lấy lại text đầy đủ từ fixture
texts = [e for e in d['elements'] if e['type'] == 'text']
fails = 0
print(f"{'text':28} {'font':>4} {'true':>4} {'ratio':>5}  {'box WxH':>11}  {'need W':>6} {'need H':>6}  OK?")
for el in texts:
    fs = el['fontSize']
    fam = el['font']
    text = FULL.get(el['text'][:60], el['text'])
    bold = BOLD.get(text, False)
    avail_w = el['width'] - 20
    avail_h = el['height'] - 20
    lines = wrap_lines(text, avail_w, fam, fs, bold)
    need_w = max(text_w(l, fam, fs, bold) for l in lines) if lines else 0
    need_h = len(lines) * fs * 1.4
    ok = need_w <= avail_w + 0.5 and need_h <= avail_h + 0.5
    if not ok: fails += 1
    tf = true_font(text)
    ratio = f"{fs/tf:.2f}x" if tf else '-'
    print(f"{text[:28]:28} {fs:4} {str(tf or '-'):>4} {ratio:>5}  {int(el['width'])}x{int(el['height']):>4}  {need_w:6.0f} {need_h:6.0f}  {'OK' if ok else 'OVERFLOW'}")
print(f"\n{fails} OVERFLOW / {len(texts)} text elements")
