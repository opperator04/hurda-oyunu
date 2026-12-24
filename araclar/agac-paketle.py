"""Colab'dan gelen 8 yönlü ağaç karelerini oyunun 4096x4096 ağaç atlasına dizer.
Kullanım: python agac-paketle.py <girdi klasörü> <varliklar klasörü> ad:sütun:hücreYüksekliği ...
Her ağaç gövde dibine göre ortalanır; 8 kare sütun sayısına göre satırlara bölünür."""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image

SIZE = 4096
src, out = Path(sys.argv[1]), Path(sys.argv[2])
color = np.zeros((SIZE, SIZE, 3), np.uint8); color[:] = (70, 78, 40)
normal = np.zeros((SIZE, SIZE, 3), np.uint8); normal[:] = (128, 128, 255)
alpha = np.zeros((SIZE, SIZE), np.uint8)
items, top = [], 0
for spec in sys.argv[3:]:
    name, cols, cell_h = spec.split(':'); cols, cell_h = int(cols), int(cell_h); cell_w = SIZE // cols
    meta = json.loads((src / f'{name}.json').read_text())
    c = np.array(Image.open(src / f'{name}_renk.webp').convert('RGBA')); n = np.array(Image.open(src / f'{name}_normal.webp').convert('RGB'))
    W, H = c.shape[1] // 4, c.shape[0] // 2; px = H / meta['frame_height_m']
    frames = []
    for i in range(8):
        y, x = (i // 4) * H, (i % 4) * W
        f, g = c[y:y + H, x:x + W], n[y:y + H, x:x + W]; a = f[..., 3] > 100
        rows = np.where(a.any(1))[0]; bottom = rows[-1]; foot = a[max(0, bottom - round(0.12 * px)):bottom + 1]
        cx = np.where(foot.any(0))[0].mean(); xs = np.where(a.any(0))[0]
        frames.append((f, g, cx, bottom, max(cx - xs[0], xs[-1] - cx), bottom - rows[0]))
    half, tall = max(f[4] for f in frames), max(f[5] for f in frames)
    scale = min((cell_w / 2 - 14) / half, (cell_h - 28) / tall)   # kaynak piksel -> hücre pikseli
    for i, (f, g, cx, bottom, _, _) in enumerate(frames):
        # hücreye düşen kaynak dikdörtgeni; gövde dibi alttan 12 piksel yukarıda
        x0 = cx - cell_w / 2 / scale; y1 = bottom + 12 / scale; box = (x0, y1 - cell_h / scale, x0 + cell_w / scale, y1)
        pad = 600; big = tuple(v + pad for v in box)
        def cut(arr, fill):
            p = np.pad(arr, ((pad, pad), (pad, pad), (0, 0)), constant_values=0)
            if fill is not None: p[:pad] = p[-pad:] = fill; p[:, :pad] = p[:, -pad:] = fill
            return np.array(Image.fromarray(p).resize((cell_w, cell_h), Image.LANCZOS, box=big))
        X, Y = (i % cols) * cell_w, top + (i // cols) * cell_h
        rgb = cut(f[..., :3], None); al = np.array(Image.fromarray(np.pad(f[..., 3], pad)).resize((cell_w, cell_h), Image.LANCZOS, box=big))
        nm = cut(g, (128, 128, 255)); empty = rgb.sum(2) < 6
        rgb[empty] = f[..., :3][f[..., 3] > 200].mean(0).astype(np.uint8)
        color[Y:Y + cell_h, X:X + cell_w] = rgb; normal[Y:Y + cell_h, X:X + cell_w] = nm; alpha[Y:Y + cell_h, X:X + cell_w] = al
    m = 1 / (px * scale)
    items.append(dict(name=name, kind='agac', atlas='agac', width=round(cell_w * m, 4), height=round(cell_h * m, 4), tall=round(tall / px, 4),
                      foot=round(12 / cell_h, 5), cols=cols, u0=0, v1=1 - top / SIZE, cu=cell_w / SIZE, cv=cell_h / SIZE))
    top += cell_h * (8 // cols); assert top <= SIZE, 'atlas doldu'
    print(name, 'piksel/metre', round(1 / m), items[-1])
Image.fromarray(color).save(out / 'agac_renk.webp', quality=84, method=6)
Image.fromarray(normal).save(out / 'agac_normal.webp', quality=82, method=6)
Image.fromarray(alpha).save(out / 'agac_alfa.webp', quality=88, method=6)
p = out / 'bitki.json'; plants = [v for v in json.loads(p.read_text()) if v['kind'] != 'agac'] + items; p.write_text(json.dumps(plants))
