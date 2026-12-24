"""
Turns downloaded CC0 photo textures into the files in textures/. Needed only to add or change a texture:

    python tools/bake-textures.py <folder with downloads> [name ...]

The folder holds what textures/CREDITS.md lists: tex/<poly haven id>_{diff,nor_gl,arm}.jpg, sky/<id>.hdr and
leaf/<ambientCG id>/. Needs Pillow and numpy.

- color/<name>.avif    How the surface varies around its own average, which is stored as MEAN. The map's paint
                       supplies the average, so one photo serves pale new wood and black old wood.
- surface/<name>.avif  Normal x and y in red and green, roughness in blue.
- leaves.avif          Twigs with see-through gaps, one 512 px tile under the other.
- sky-<name>.avif      Upper half of a sky, as the square root of brightness / SKY_RANGE, averaging 1.
"""
import math, random, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT, MEAN, SIZE, TILE, SKY_RANGE = Path(__file__).resolve().parent.parent / 'textures', 0.25, 1024, 512, 12.0
# name: (source, how much of the large blotches to keep, contrast). Blotches give away that a texture repeats.
MATERIALS = {
    'wood': ('rough_wood', 0.6, 1.0), 'boards': ('weathered_planks', 0.7, 1.25), 'plaster': ('grey_plaster_02', 0.6, 1.1), 'clay': ('clay_plaster', 0.4, 1.2),
    'bark': ('trident_maple_bark', 0.5, 1.1), 'scales': ('pine_bark', 0.5, 1.0), 'rock': ('rock_boulder_dry', 0.5, 1.2), 'stone': ('rock_surface', 0.5, 1.6),
    'thatch': ('thatch_roof_angled', 0.4, 1.0), 'turf': ('leafy_grass', 0.35, 1.0), 'dirt': ('dirt', 0.35, 1.15), 'mud': ('brown_mud', 0.4, 1.0),
    'litter': ('forrest_ground_01', 0.5, 1.0), 'gravel': ('rocky_trail', 0.4, 1.0), 'metal': ('rusty_metal_04', 0.6, 0.8), 'linen': ('rough_linen', 0.2, 1.0), 'snow': ('snow_02', 0.4, 0.7),
}
SKIES = {'day': 'kloofendal_48d_partly_cloudy_puresky', 'dusk': 'kloppenheim_06_puresky', 'rain': 'kloofendal_overcast_puresky'}

linear = lambda s: np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055)
load = lambda p: np.asarray(Image.open(p).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS), dtype=np.float32) / 255
to_image = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


def wide_blur(a, sigma):
    """Gaussian blur that wraps at the edges, so the result still tiles."""
    f = np.fft.fftfreq(SIZE)[:, None] ** 2 + np.fft.rfftfreq(SIZE)[None, :] ** 2
    k = np.exp(-2 * (math.pi * sigma) ** 2 * f)
    return np.stack([np.fft.irfft2(np.fft.rfft2(a[..., c]) * k, s=(SIZE, SIZE)) for c in range(3)], -1)


def material(src, name):
    source, blotches, contrast = MATERIALS[name]
    arm = load(src / f'tex/{source}_arm.jpg')
    color = linear(load(src / f'tex/{source}_diff.jpg')) * (0.35 + 0.65 * arm[..., :1])      # crevices keep their shade
    broad = wide_blur(color, SIZE / 14)
    color = color / np.maximum(broad, 1e-3) ** (1 - blotches)
    color = (color / color.mean((0, 1))) ** contrast
    color *= MEAN / color.mean((0, 1))
    n = load(src / f'tex/{source}_nor_gl.jpg')
    surface = np.dstack([n[..., 0], n[..., 1], arm[..., 1]])
    # Flipped, so that v grows upwards like y does.
    to_image(srgb(color)[::-1]).save(OUT / f'color/{name}.avif', quality=62, subsampling='4:2:0', speed=4)
    to_image(surface[::-1]).save(OUT / f'surface/{name}.avif', quality=66, subsampling='4:4:4', speed=4)
    return f'{name}: roughness {arm[..., 1].mean():.2f}'


def read_hdr(path):
    raw = path.read_bytes()
    end = raw.index(b'\n\n') + 2
    line = raw.index(b'\n', end)
    _, h, _, w = raw[end:line].split()
    h, w, at, rows = int(h), int(w), line + 1, []
    for _ in range(h // 2):                    # the lower half is only a mirror of the sky
        at += 4
        row = np.empty((4, w), np.uint8)
        for c in range(4):
            x = 0
            while x < w:
                n = raw[at]
                if n > 128: row[c, x:x + n - 128] = raw[at + 1]; x += n - 128; at += 2
                else: row[c, x:x + n] = np.frombuffer(raw, np.uint8, n, at + 1); x += n; at += n + 1
        rows.append(row)
    a = np.stack(rows).transpose(0, 2, 1).astype(np.float32)
    return a[..., :3] * np.exp2(a[..., 3:] - 136)


def sky(src, name):
    a = read_hdr(src / f'sky/{SKIES[name]}.hdr')
    h, w, _ = a.shape
    light = a.sum(-1)
    y, x = np.unravel_index(np.argmax(light), light.shape)
    up = np.cos((np.arange(h) + 0.5) / h * math.pi / 2)            # weight of each row in the light that falls on flat ground
    mean = np.median(a, 1)
    mean = (mean * up[:, None]).sum(0) / up.sum()
    a = np.sqrt(np.clip(a / mean.mean() / SKY_RANGE, 0, 1))
    img = Image.fromarray((a * 255 + np.random.default_rng(1).random(a.shape)).clip(0, 255).astype(np.uint8)).resize((3072, 768), Image.LANCZOS)
    img.transpose(Image.FLIP_TOP_BOTTOM).save(OUT / f'sky-{name}.avif', quality=72, subsampling='4:4:4', speed=4)
    return f'sky {name}: sun at u {(x + 0.5) / w:.4f}, height {90 - (y + 0.5) / h * 90:.1f} degrees, hue {np.round(mean / mean.mean(), 3).tolist()}'


# ---------------------------------------------------------------- leaves
def cut_leaves(src, name, slant=False):
    """Single leaves out of a photo of several, each upright with its stalk down."""
    d = src / f'leaf/{name}'
    color, alpha = Image.open(next(d.glob('*_Color.jpg'))).convert('RGB'), Image.open(next(d.glob('*_Opacity.jpg'))).convert('L')
    mask = np.asarray(alpha.resize((256, 256))) > 90
    seen, found = np.zeros_like(mask), []
    for y0, x0 in zip(*np.nonzero(mask)):
        if seen[y0, x0]: continue
        todo, ys, xs = [(y0, x0)], [], []
        seen[y0, x0] = True
        while todo:
            y, x = todo.pop(); ys.append(y); xs.append(x)
            for p, q in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= p < 256 and 0 <= q < 256 and mask[p, q] and not seen[p, q]: seen[p, q] = True; todo.append((p, q))
        if len(ys) < 250: continue
        k, own = color.width // 256, np.zeros_like(mask)
        own[ys, xs] = True
        own = Image.fromarray((own * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3)).resize(color.size)
        leaf = color.copy(); leaf.putalpha(Image.composite(alpha, Image.new('L', alpha.size), own))
        foot = xs[int(np.argmax(ys))]
        if slant:                          # lying askew: stand it up along its longest axis
            turn = math.degrees(math.atan2(*np.linalg.eigh(np.cov(xs, ys))[1][:, 1]))
            mid = (np.mean(xs) * k, np.mean(ys) * k)
            leaf = leaf.rotate(-turn, Image.BICUBIC, center=mid).crop([int(mid[0] - 400), int(mid[1] - 400), int(mid[0] + 400), int(mid[1] + 400)])
            leaf = leaf.crop(leaf.getchannel('A').point(lambda v: 255 * (v > 90)).getbbox())
        else:                              # the stalk ends in the middle of the lower edge, wherever the leaf leans
            half = max(foot - min(xs), max(xs) - foot) + 2
            leaf = leaf.crop([(foot - half) * k, (min(ys) - 1) * k, (foot + half) * k, (max(ys) + 1) * k])
        found.append(leaf)
    return found


def place(tile, leaf, at, turn, length, shade=1.0):
    """Paste a leaf whose stalk end sits at `at`, pointing `turn` radians clockwise from up."""
    k = length / leaf.height
    im = leaf.resize((max(2, int(leaf.width * k)), max(2, int(length))), Image.LANCZOS)
    r, g, b, a = im.split()
    im = Image.merge('RGBA', [c.point(lambda v: min(255, int(v * shade))) for c in (r, g, b)] + [a])
    pad = Image.new('RGBA', (im.height * 2 + im.width,) * 2)
    mid = pad.width // 2
    pad.paste(im, (mid - im.width // 2, mid - im.height))
    pad = pad.rotate(-math.degrees(turn), Image.BICUBIC)
    tile.alpha_composite(pad.crop((max(0, mid - int(at[0])), max(0, mid - int(at[1])), pad.width, pad.height)).crop((0, 0, tile.width, tile.height)), (max(0, int(at[0]) - mid), max(0, int(at[1]) - mid)))


def twig(leaves, count, length, spread, seed, stem=(92, 92, 40)):
    rnd, S = random.Random(seed), TILE * 2
    tile, d = Image.new('RGBA', (S, S)), None
    d = ImageDraw.Draw(tile)
    spine = lambda t: (S * (0.5 + 0.05 * math.sin(t * 4)), S * (0.99 - 0.72 * t))
    pts = [spine(i / 20) for i in range(21)]
    d.line(pts, fill=stem + (255,), width=9)
    for i in range(count):
        t = 0.10 + 0.90 * i / (count - 1)
        side, x, y = (1 if i % 2 else -1), *spine(t)
        turn = side * spread * (1.15 - 0.75 * t) * (0.8 + 0.4 * rnd.random()) if i < count - 1 else 0.05
        reach = S * 0.13 * (1 - 0.7 * t) * rnd.random()
        q = (x + math.sin(turn) * reach, y - math.cos(turn) * reach)
        d.line([(x, y), q], fill=stem + (255,), width=5)
        place(tile, rnd.choice(leaves), q, turn, S * length * (0.8 + 0.35 * rnd.random()), 0.72 + 0.4 * rnd.random())
    return tile


def upright(leaves, quarter_turns): return [l.rotate(90 * quarter_turns, expand=True) for l in leaves]


def strand(leaves, seed):
    """One trailing willow shoot, hanging from the top edge."""
    rnd, S = random.Random(seed), TILE * 2
    tile = Image.new('RGBA', (S, S)); d = ImageDraw.Draw(tile)
    for x0 in (0.22, 0.52, 0.80):
        line = lambda t: (S * (x0 + 0.035 * math.sin(t * 5 + x0 * 9)), S * t)
        d.line([line(i / 20) for i in range(21)], fill=(96, 90, 50, 255), width=5)
        for i in range(20): place(tile, rnd.choice(leaves), line(i / 20), math.pi + (1 if i % 2 else -1) * (0.35 + 0.4 * rnd.random()), S * (0.12 + 0.05 * rnd.random()), 0.75 + 0.4 * rnd.random())
    return tile


def pine(seed):
    rnd, S = random.Random(seed), TILE * 2
    tile = Image.new('RGBA', (S, S)); d = ImageDraw.Draw(tile)
    for k in range(7):
        a, r = (k - 3) * 0.36, S * (0.42 - 0.03 * abs(k - 3))
        end = (S / 2 + math.sin(a) * r, S * 0.93 - math.cos(a) * r)
        d.line([(S / 2, S * 0.99), end], fill=(84, 62, 46, 255), width=9)
        for i in range(210):
            t = 0.30 + 0.70 * rnd.random(); b = a + (rnd.random() - 0.5) * 2.5; l = S * (0.13 + 0.07 * rnd.random())
            p = (S / 2 + (end[0] - S / 2) * t, S * 0.99 + (end[1] - S * 0.99) * t); v = rnd.randint(70, 175)
            d.line([p, (p[0] + math.sin(b) * l, p[1] - math.cos(b) * l)], fill=(int(v * 0.85), v, int(v * 0.72), 255), width=4)
    return tile


def blossom(leaves, seed):
    rnd, S = random.Random(seed), TILE * 2
    tile = Image.new('RGBA', (S, S)); d = ImageDraw.Draw(tile)
    d.line([(S / 2, S), (S * 0.46, S * 0.55), (S * 0.54, S * 0.12)], fill=(70, 52, 50, 255), width=10)
    for i in range(64):
        t = rnd.random(); a = rnd.random() * 6.283; k = S * 0.36 * math.sqrt(rnd.random())
        c, r, turn, tilt = (S / 2 + math.cos(a) * k, S * 0.48 + math.sin(a) * k * 1.12), S * (0.046 + 0.020 * rnd.random()), rnd.random() * 6.283, 0.55 + 0.45 * rnd.random()
        v, flower = 0.80 + 0.2 * rnd.random(), Image.new('RGBA', (int(r * 4),) * 2)
        f = ImageDraw.Draw(flower); m = flower.width / 2
        for p in range(5):
            b = turn + p * 1.2566; petal = []
            for s in range(15):
                u = s / 14 * math.pi * 2; w = r * 0.52 * math.sin(u); l = r * (0.62 - 0.58 * math.cos(u)) - (r * 0.16 if s == 7 else 0)
                petal.append((m + math.cos(b) * l - math.sin(b) * w, m + math.sin(b) * l + math.cos(b) * w))
            shade = v * (0.88 + 0.12 * rnd.random())
            f.polygon(petal, fill=(int(255 * shade), int(236 * shade), int(243 * shade), 255), outline=(int(226 * shade), int(176 * shade), int(196 * shade), 255))
        f.ellipse([m - r * 0.17, m - r * 0.17, m + r * 0.17, m + r * 0.17], fill=(196, 92, 116, 255))
        for s in range(9):
            b = s * 0.7; f.ellipse([m + math.cos(b) * r * 0.36 - 3, m + math.sin(b) * r * 0.36 - 3, m + math.cos(b) * r * 0.36 + 3, m + math.sin(b) * r * 0.36 + 3], fill=(214, 168, 80, 255))
        flower = flower.resize((flower.width, max(2, int(flower.height * tilt)))).rotate(rnd.random() * 360, Image.BICUBIC, expand=True)
        x, y = int(c[0] - flower.width / 2), int(c[1] - flower.height / 2)
        tile.alpha_composite(flower, (max(0, x), max(0, y)))
    return tile


def tuft(seed):
    """Grass: many thin blades bending out of one foot. Pale tips, some dry."""
    rnd, S = random.Random(seed), TILE * 2
    tile = Image.new('RGBA', (S, S)); d = ImageDraw.Draw(tile)
    for i in range(58):
        x, h, lean, w = S * (0.5 + (rnd.random() - 0.5) * 0.62), S * (0.40 + 0.57 * rnd.random() ** 1.3), (rnd.random() - 0.5) * 0.75, S * (0.007 + 0.007 * rnd.random())
        v, dry, prev = 0.55 + 0.45 * rnd.random(), rnd.random() < 0.16, None
        for s in range(15):
            t = s / 14; p = (x + S * lean * 0.55 * t * t, S - h * (t - 0.10 * abs(lean) * t ** 3)); r = w * (1 - t) ** 0.7 + 0.8
            if prev:
                k = v * (0.45 + 0.75 * t); c = (212, 206, 108) if dry else (178, 200, 118)
                d.polygon([(prev[0] - prev[2], prev[1]), (prev[0] + prev[2], prev[1]), (p[0] + r, p[1]), (p[0] - r, p[1])], fill=tuple(int(min(255, q * k)) for q in c) + (255,))
            prev = (*p, r)
    return tile


def leaves(src):
    maple, broad, thin, spray = cut_leaves(src, 'LeafSet010'), cut_leaves(src, 'LeafSet024'), cut_leaves(src, 'LeafSet013', True), upright(cut_leaves(src, 'LeafSet019', True), 0)
    fir = Image.new('RGBA', (TILE * 2,) * 2)
    for a, l in ((-0.75, 0.62), (0.75, 0.62), (-0.36, 0.80), (0.38, 0.80), (0, 0.97)): place(fir, spray[int(abs(a) * 9) % len(spray)], (TILE, TILE * 1.98), a, TILE * 2 * l, 0.9 + 0.2 * abs(a))
    tiles = [twig(maple, 15, 0.31, 1.45, 3), twig(broad, 17, 0.27, 1.25, 5), fir, pine(7), blossom(broad, 11), strand(thin, 13), twig(thin, 11, 0.42, 1.2, 17), tuft(19)]
    sheet = Image.new('RGBA', (TILE, TILE * len(tiles)))
    for i, t in enumerate(tiles):
        a = np.asarray(t, dtype=np.float32) / 255
        solid = a[..., 3] > 0.5
        lin = linear(a[..., :3]); lin *= MEAN / lin[solid].mean(0)
        lin = lin * 0.4 + lin.mean(-1, keepdims=True) * 0.6 if i not in (4, 7) else lin        # leaves of one twig differ in shade more than in hue
        # Color runs on under the see-through parts, or edges would show a dark rim.
        rgb, fill = to_image(srgb(lin)), None
        fill, m = rgb, Image.fromarray((solid * 255).astype(np.uint8))
        flat = Image.new('RGB', rgb.size, tuple(int(v * 255) for v in srgb(lin[solid].mean(0))))
        flat.paste(rgb, mask=m)
        for radius in (24, 8, 3):
            soft = flat.filter(ImageFilter.GaussianBlur(radius)); soft.paste(rgb, mask=m); flat = soft
        flat.putalpha(Image.fromarray((a[..., 3] * 255).astype(np.uint8)))
        sheet.paste(flat.resize((TILE, TILE), Image.LANCZOS).transpose(Image.FLIP_TOP_BOTTOM), (0, i * TILE))
    sheet.save(OUT / 'leaves.avif', quality=72, subsampling='4:4:4', speed=4)
    return 'leaves'


if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    src, only = Path(sys.argv[1]), sys.argv[2:]
    for d in ('color', 'surface'): (OUT / d).mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(5) as pool:
        jobs = [pool.submit(material, src, n) for n in MATERIALS if not only or n in only] + [pool.submit(sky, src, n) for n in SKIES if not only or n in only] + ([pool.submit(leaves, src)] if not only or 'leaves' in only else [])
        for j in jobs: print(j.result())
