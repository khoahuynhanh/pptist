# Render thử slide đã dựng (Ảnh → Mẫu sạch kiểu Genki) bằng PIL để đối
# chiếu trực quan với ảnh gốc — KHÔNG phải render thật của app (app render
# bằng canvas/DOM), nhưng đủ để kiểm tra vị trí/màu/bố cục có giống ~90%
# hình gốc không. Logo/minh họa/avatar được cắt lại từ ảnh gốc theo đúng
# hộp cố định trong templateRebuild.ts.
#
# Cách chạy (từ gốc repo):
#   1. Chạy test hồi quy để xuất /tmp/template_render.json:
#        ./node_modules/.bin/esbuild scripts/template-rebuild-check.mts --bundle \
#          --platform=node --format=esm --outfile=/tmp/template-rebuild-check.mjs \
#          --alias:@=/home/hatch/workspace/pptist-src/src
#        node /tmp/template-rebuild-check.mjs
#   2. python3 scripts/render-template-slide-pil.py [ảnh_gốc] [ảnh_ra]
#      Mặc định: workspace/user/media_library/image/image-c60a2029.png
#      -> /tmp/template_render.png
import json
import sys
from PIL import Image, ImageDraw, ImageFont

ROBOTO = {'Regular': '/home/hatch/.fonts/Roboto-Regular.ttf', 'Bold': '/home/hatch/.fonts/Roboto-Medium.ttf'}
CJK = '/usr/share/fonts/opentype/noto/NotoSansCJK-{}.ttc'
cache = {}

def font_for(family, size, bold):
    key = (family, size, bold)
    if key in cache:
        return cache[key]
    if family == 'Meiryo':
        f = ImageFont.truetype(CJK.format('Bold' if bold else 'Regular'), size, index=0)
    else:
        f = ImageFont.truetype(ROBOTO['Bold' if bold else 'Regular'], size)
    cache[key] = f
    return f

def text_w(s, family, size, bold):
    return font_for(family, size, bold).getlength(s)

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

spec = json.load(open('/tmp/template_render.json'))
orig_path = sys.argv[1] if len(sys.argv) > 1 else '/home/hatch/workspace/user/media_library/image/image-c60a2029.png'
out_path = sys.argv[2] if len(sys.argv) > 2 else '/tmp/template_render.png'
orig = Image.open(orig_path).convert('RGB')
OW, OH = orig.size
W, H = spec['slide']['width'], spec['slide']['height']
img = Image.new('RGB', (W, H), 'white')
d = ImageDraw.Draw(img)

def crop_box(box):
    return orig.crop((int(box['x'] / 1000 * OW), int(box['y'] / 1000 * OH),
                      int((box['x'] + box['w']) / 1000 * OW), int((box['y'] + box['h']) / 1000 * OH)))

for el in spec['elements']:
    x, y, w, h = el['left'], el['top'], el['width'], el['height']
    if el['type'] == 'shape':
        if el.get('circle'):
            d.ellipse([x, y, x + w, y + h], fill=el['fill'])
        elif el.get('radiusFrac'):
            r = el['radiusFrac'] * min(w, h) / 2
            d.rounded_rectangle([x, y, x + w, y + h], radius=r, fill=el['fill'],
                                outline=el.get('outline'), width=1)
        else:
            d.rectangle([x, y, x + w, y + h], fill=el['fill'],
                        outline=el.get('outline'), width=1)
    elif el['type'] == 'image' and el.get('box'):
        crop = crop_box(el['box'])
        aspect = crop.width / crop.height
        rw, rh = w, h
        if rw / rh > aspect:
            rw = rh * aspect
        else:
            rh = rw / aspect
        crop = crop.resize((max(1, int(rw)), max(1, int(rh))), Image.LANCZOS)
        px, py = x + (w - rw) / 2, y + (h - rh) / 2
        if el.get('radius'):
            # radius >= nửa cạnh ngắn: avatar tròn; còn lại: bo góc.
            if el['radius'] >= min(rw, rh) / 2 - 1:
                mask = Image.new('L', crop.size, 0)
                ImageDraw.Draw(mask).ellipse([0, 0, crop.width, crop.height], fill=255)
            else:
                mask = Image.new('L', crop.size, 0)
                ImageDraw.Draw(mask).rounded_rectangle([0, 0, crop.width, crop.height], radius=el['radius'], fill=255)
            img.paste(crop, (int(px), int(py)), mask)
        else:
            img.paste(crop, (int(px), int(py)))
    elif el['type'] == 'text':
        font = font_for(el['font'], el['fontSize'], el['bold'])
        inset = el.get('inset', [10, 10, 10, 10])
        avail_w = w - inset[1] - inset[3]
        lines = wrap_lines(el['text'], avail_w, el['font'], el['fontSize'], el['bold'])
        lh = el['fontSize'] * el.get('lineHeight', 1.4)
        block_h = len(lines) * lh
        ty = y + (h - block_h) / 2 if el.get('vAlign') == 'middle' else y + inset[0]
        for line in lines:
            lw = text_w(line, el['font'], el['fontSize'], el['bold'])
            if el['align'] == 'center':
                lx = x + (w - lw) / 2
            elif el['align'] == 'right':
                lx = x + w - inset[3] - lw
            else:
                lx = x + inset[1]
            d.text((lx, ty), line, font=font, fill=el['color'])
            ty += lh

img.save(out_path)
print(f'đã render {out_path} ({W}x{H}) từ {len(spec["elements"])} phần tử')
