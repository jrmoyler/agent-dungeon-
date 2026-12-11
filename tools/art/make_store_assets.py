"""Generate Google Play Store visual assets for Agent Dungeon.

Outputs (in play-store/assets/):
  - feature-graphic-1024x500.png  (1024x500, opaque RGB)
  - play-icon-512x512.png         (512x512, opaque RGB — no alpha per Google Play spec)
  - adaptive-fg-1024.png          (1024x1024, RGBA — centered inside 66% safe zone)
  - adaptive-bg-1024.png          (1024x1024, opaque RGB)

Usage:
  python3 tools/art/make_store_assets.py
"""

import json
import math
import os
import random
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
ATLAS_DIR = os.path.join(ROOT, 'atlas')
OUT_DIR = os.path.join(ROOT, 'play-store', 'assets')
os.makedirs(OUT_DIR, exist_ok=True)

with open(os.path.join(ATLAS_DIR, 'batch.json'), 'r', encoding='utf-8') as f:
    BATCH = json.load(f)

LAYOUT = BATCH['layout']
CELL = LAYOUT['cell']
COLS = LAYOUT['cols']
ANCHOR = LAYOUT['anchor']

FONT_CANDIDATES = [
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf',
]


def load_font(size: int) -> ImageFont.FreeTypeFont:
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def get_agent_frame(agent_id: str, set_name: str = 'loco', direction: int = 2, frame_idx: int = 0) -> Image.Image:
    """Extract a single 168x168 RGBA sprite frame from atlas/agents/<id>.webp."""
    path = os.path.join(ATLAS_DIR, 'agents', f'{agent_id}.webp')
    sheet = Image.open(path).convert('RGBA')
    k = LAYOUT['sets'][set_name] + direction * 4 + frame_idx
    x0 = (k % COLS) * CELL
    y0 = (k // COLS) * CELL
    return sheet.crop((x0, y0, x0 + CELL, y0 + CELL))


def make_dungeon_stone_bg(width: int, height: int, pixel_scale: int = 4, seed: int = 42,
                          warm_center=(0.5, 0.55), warm_radius: float = 0.65) -> Image.Image:
    """Paint a chunky pixel-art dungeon stone wall/floor backdrop with warm torchlight."""
    rng = random.Random(seed)
    pw = max(1, width // pixel_scale)
    ph = max(1, height // pixel_scale)

    tile = Image.new('RGBA', (pw, ph), (11, 8, 6, 255))
    d = ImageDraw.Draw(tile)

    # Chunky stone masonry rows
    brick_h = 12
    brick_w = 24
    for row in range(0, ph + brick_h, brick_h):
        offset = (brick_w // 2) if ((row // brick_h) % 2 == 1) else 0
        for col in range(-brick_w, pw + brick_w, brick_w):
            x0 = col + offset
            y0 = row
            x1 = x0 + brick_w - 1
            y1 = y0 + brick_h - 1
            tone = rng.randint(-5, 6)
            base = (28 + tone, 22 + tone, 18 + tone, 255)
            lip = (46 + tone, 36 + tone, 28 + tone, 255)
            shade = (16 + tone, 12 + tone, 10 + tone, 255)
            mortar = (9, 7, 5, 255)
            d.rectangle([x0, y0, x1, y1], fill=base, outline=mortar)
            # Lit top-left stone lip & dark bottom-right bevel
            d.line([(x0 + 1, y0 + 1), (x1 - 1, y0 + 1)], fill=lip)
            d.line([(x0 + 1, y0 + 1), (x0 + 1, y1 - 1)], fill=lip)
            d.line([(x0 + 1, y1 - 1), (x1 - 1, y1 - 1)], fill=shade)
            # Occasional crack or pebble
            if rng.random() < 0.25:
                cx = rng.randint(x0 + 3, max(x0 + 3, x1 - 4))
                cy = rng.randint(y0 + 3, max(y0 + 3, y1 - 4))
                d.point((cx, cy), fill=mortar)
                d.point((cx + 1, cy + 1), fill=mortar)

    bg = tile.resize((width, height), Image.NEAREST)

    # Warm torchlight radial glow + dark obsidian vignette
    cx = width * warm_center[0]
    cy = height * warm_center[1]
    max_r = max(width, height) * warm_radius

    light = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    ld = ImageDraw.Draw(light)
    steps = 48
    for i in range(steps, 0, -1):
        t = i / steps
        r = int(max_r * t)
        alpha = int(135 * ((1 - t) ** 1.8))
        col = (242, 168, 68, alpha)
        ld.ellipse((cx - r, cy - r * 0.85, cx + r, cy + r * 0.85), fill=col)
    bg = Image.alpha_composite(bg, light)

    # Vignette shadow around edges
    vig = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig)
    for i in range(28):
        pad = int(i * min(width, height) * 0.014)
        a = int(170 * ((1 - i / 28) ** 2.1))
        vd.rectangle([pad, pad, width - 1 - pad, height - 1 - pad], outline=(6, 4, 3, a), width=max(4, min(width, height) // 70))
    vig = vig.filter(ImageFilter.GaussianBlur(12))
    bg = Image.alpha_composite(bg, vig)
    return bg


def draw_torch_glow(canvas: Image.Image, x: int, y: int, radius: int = 150, core_size: int = 16) -> Image.Image:
    """Draw a warm flickering pixel-art torch flame + soft amber halo."""
    glow = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for i in range(24, 0, -1):
        t = i / 24
        r = int(radius * t)
        a = int(95 * ((1 - t) ** 1.9))
        gd.ellipse((x - r, y - r, x + r, y + r), fill=(255, 145, 42, a))
    canvas = Image.alpha_composite(canvas, glow)

    # Pixel-art flame core
    fd = ImageDraw.Draw(canvas)
    s = core_size
    # Iron sconce / brazier bowl
    fd.rectangle([x - s, y + s // 2, x + s, y + s + 4], fill=(42, 34, 28, 255), outline=(12, 9, 7, 255), width=2)
    fd.rectangle([x - s + 4, y + s + 4, x + s - 4, y + s + 14], fill=(28, 22, 18, 255), outline=(12, 9, 7, 255), width=2)
    # Outer orange flame
    fd.polygon([(x - s + 2, y + s // 2), (x, y - s - 8), (x + s - 2, y + s // 2)], fill=(238, 102, 28, 255))
    # Mid gold flame
    fd.polygon([(x - s // 2 - 2, y + s // 2), (x, y - s + 2), (x + s // 2 + 2, y + s // 2)], fill=(248, 198, 72, 255))
    # Bright cream core
    fd.polygon([(x - s // 3, y + s // 2), (x, y - s // 3), (x + s // 3, y + s // 2)], fill=(255, 246, 200, 255))
    return canvas


def draw_embers(canvas: Image.Image, count: int = 45, seed: int = 7) -> Image.Image:
    """Scatter crisp warm floating pixel embers across the scene."""
    rng = random.Random(seed)
    w, h = canvas.size
    overlay = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    colors = [(255, 232, 148, 230), (242, 178, 72, 210), (235, 118, 42, 185)]
    for _ in range(count):
        ex = rng.randint(16, w - 16)
        ey = rng.randint(16, h - 16)
        sz = rng.choice([2, 3, 4])
        col = rng.choice(colors)
        d.rectangle([ex, ey, ex + sz, ey + sz], fill=col)
    return Image.alpha_composite(canvas, overlay)


def draw_vault_ring(canvas: Image.Image, cx: int, cy: int, rx: int, ry: int) -> Image.Image:
    """Draw the signature arcane gold/cyan dungeon vault ring beneath the heroes."""
    ring = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring)
    rd.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), outline=(242, 207, 106, 220), width=10)
    rd.ellipse((cx - int(rx * 0.78), cy - int(ry * 0.78), cx + int(rx * 0.78), cy + int(ry * 0.78)),
               outline=(124, 196, 255, 220), width=6)
    blurred = ring.filter(ImageFilter.GaussianBlur(10))
    canvas = Image.alpha_composite(canvas, blurred)
    canvas = Image.alpha_composite(canvas, ring)
    return canvas


def composite_hero(canvas: Image.Image, agent_id: str, foot_x: int, foot_y: int,
                   scale: float, set_name: str = 'loco', direction: int = 2, frame_idx: int = 0) -> Image.Image:
    """Composite a crisp pixel-art agent sprite with a grounded floor contact shadow."""
    spr = get_agent_frame(agent_id, set_name=set_name, direction=direction, frame_idx=frame_idx)
    tw = max(1, int(CELL * scale))
    th = max(1, int(CELL * scale))
    # Preserve crisp pixel-art look using NEAREST for integer-ish upscale or LANCZOS for smooth small sizes
    resample = Image.LANCZOS if scale < 2.2 else Image.LANCZOS
    spr_resized = spr.resize((tw, th), resample)

    # Contact shadow under feet
    sh = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    srx = int(tw * 0.24)
    sry = max(6, int(th * 0.065))
    sd.ellipse((foot_x - srx, foot_y - sry, foot_x + srx, foot_y + sry), fill=(0, 0, 0, 145))
    sh = sh.filter(ImageFilter.GaussianBlur(5))
    canvas = Image.alpha_composite(canvas, sh)

    px = int(foot_x - tw * (ANCHOR[0] / CELL))
    py = int(foot_y - th * (ANCHOR[1] / CELL))
    canvas.alpha_composite(spr_resized, (px, py))
    return canvas


def draw_gold_title(canvas: Image.Image, text: str, center_x: int, top_y: int, font_size: int) -> Image.Image:
    """Render bold gold-gradient dungeon title with crisp dark outline, drop shadow, and warm glow."""
    font = load_font(font_size)
    tmp = ImageDraw.Draw(canvas)
    bbox = tmp.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = int(center_x - tw / 2 - bbox[0])
    ty = int(top_y - bbox[1])

    # Warm amber outer glow
    glow = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.text((tx, ty), text, font=font, fill=(242, 165, 60, 175))
    glow = glow.filter(ImageFilter.GaussianBlur(12))
    canvas = Image.alpha_composite(canvas, glow)

    # Hard dark pixel drop shadow + outline
    shadow = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.text((tx, ty + 6), text, font=font, fill=(14, 9, 6, 255))
    for ox, oy in ((-3, 0), (3, 0), (0, -3), (0, 3), (-2, -2), (2, -2), (-2, 2), (2, 2)):
        sd.text((tx + ox, ty + oy), text, font=font, fill=(18, 12, 8, 255))
    canvas = Image.alpha_composite(canvas, shadow)

    # Vertical gold gradient fill masked by text
    mask = Image.new('L', canvas.size, 0)
    md = ImageDraw.Draw(mask)
    md.text((tx, ty), text, font=font, fill=255)

    grad = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    gd2 = ImageDraw.Draw(grad)
    y_start = top_y
    y_end = top_y + max(1, th)
    for y in range(y_start, y_end + 1):
        t = (y - y_start) / max(1, th)
        if t < 0.42:
            k = t / 0.42
            r = int(255 + (242 - 255) * k)
            g = int(248 + (207 - 248) * k)
            b = int(224 + (106 - 224) * k)
        else:
            k = (t - 0.42) / 0.58
            r = int(242 + (176 - 242) * k)
            g = int(207 + (122 - 207) * k)
            b = int(106 + (38 - 106) * k)
        gd2.line([(0, y), (canvas.size[0], y)], fill=(r, g, b, 255))

    grad.putalpha(mask)
    canvas = Image.alpha_composite(canvas, grad)
    return canvas


def draw_brass_frame(canvas: Image.Image, margin: int = 10) -> Image.Image:
    """Draw a crisp stone-and-brass pixel-art border with corner studs."""
    w, h = canvas.size
    d = ImageDraw.Draw(canvas)
    # Outer dark border
    d.rectangle([0, 0, w - 1, h - 1], outline=(11, 8, 6, 255), width=6)
    # Brass trim
    d.rectangle([margin, margin, w - 1 - margin, h - 1 - margin], outline=(184, 138, 46, 220), width=3)
    d.rectangle([margin + 3, margin + 3, w - 4 - margin, h - 4 - margin], outline=(61, 49, 39, 220), width=2)
    # Corner brass studs
    stud_r = 5
    for sx, sy in (
        (margin + 12, margin + 12),
        (w - margin - 12, margin + 12),
        (margin + 12, h - margin - 12),
        (w - margin - 12, h - margin - 12),
    ):
        d.rectangle([sx - stud_r, sy - stud_r, sx + stud_r, sy + stud_r], fill=(242, 207, 106, 255), outline=(18, 12, 8, 255), width=2)
    return canvas


def build_feature_graphic() -> str:
    """Create 1024x500 Google Play Feature Graphic."""
    W, H = 1024, 500
    c = make_dungeon_stone_bg(W, H, pixel_scale=4, seed=101, warm_center=(0.5, 0.58), warm_radius=0.62)

    # Flanking dungeon torches
    c = draw_torch_glow(c, 74, 240, radius=190, core_size=18)
    c = draw_torch_glow(c, W - 74, 240, radius=190, core_size=18)

    # Vault rune ring under the hero squad
    c = draw_vault_ring(c, W // 2, 412, 340, 70)

    # Dramatic 7-agent lineup (back-to-front depth order)
    lineup = [
        # (agent_id, foot_x, foot_y, scale, set_name, dir)
        ('antigravity', 155, 398, 1.38, 'loco', 1),
        ('grok',        869, 398, 1.38, 'loco', 3),
        ('gemini',      270, 414, 1.54, 'loco', 1),
        ('devin',       754, 414, 1.54, 'loco', 3),
        ('claude',      386, 428, 1.72, 'loco', 1),
        ('cursor',      638, 428, 1.72, 'loco', 3),
        ('caret',       512, 444, 2.02, 'loco', 2),
    ]
    for aid, fx, fy, sc, sn, dr in lineup:
        c = composite_hero(c, aid, fx, fy, sc, set_name=sn, direction=dr)

    c = draw_embers(c, count=55, seed=21)

    # Title banner at top
    c = draw_gold_title(c, 'AGENT DUNGEON', W // 2, 34, font_size=74)

    # Tagline stone/brass ribbon
    tagline = '28 AGENTS · 8 SECTORS · 10 BOSSES · DAILY & ENDLESS'
    tag_font = load_font(20)
    td = ImageDraw.Draw(c)
    tb = td.textbbox((0, 0), tagline, font=tag_font)
    tw = tb[2] - tb[0]
    th = tb[3] - tb[1]
    pad_x, pad_y = 24, 10
    rx0 = int(W / 2 - tw / 2 - pad_x)
    ry0 = 128
    rx1 = int(W / 2 + tw / 2 + pad_x)
    ry1 = ry0 + th + pad_y * 2

    ribbon = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ribbon)
    rd.rectangle([rx0, ry0, rx1, ry1], fill=(20, 15, 11, 225), outline=(184, 138, 46, 240), width=2)
    rd.rectangle([rx0 + 3, ry0 + 3, rx1 - 3, ry1 - 3], outline=(61, 49, 39, 200), width=1)
    c = Image.alpha_composite(c, ribbon)

    td = ImageDraw.Draw(c)
    tx = int(W / 2 - tw / 2 - tb[0])
    ty = int(ry0 + pad_y - tb[1])
    td.text((tx + 1, ty + 2), tagline, font=tag_font, fill=(10, 7, 5, 255))
    td.text((tx, ty), tagline, font=tag_font, fill=(239, 230, 210, 255))

    # Crisp bottom pill: ZERO ADS · 100% OFFLINE
    sub = 'ZERO ADS  ·  100% OFFLINE  ·  3D PIXEL ACTION'
    sub_font = load_font(15)
    sb = td.textbbox((0, 0), sub, font=sub_font)
    sw = sb[2] - sb[0]
    sh = sb[3] - sb[1]
    sx0 = int(W / 2 - sw / 2 - 16)
    sy0 = H - 46
    sx1 = int(W / 2 + sw / 2 + 16)
    sy1 = sy0 + sh + 12
    pill = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    pd = ImageDraw.Draw(pill)
    pd.rectangle([sx0, sy0, sx1, sy1], fill=(15, 11, 8, 220), outline=(106, 84, 64, 220), width=2)
    c = Image.alpha_composite(c, pill)
    td = ImageDraw.Draw(c)
    td.text((int(W / 2 - sw / 2 - sb[0]), int(sy0 + 6 - sb[1])), sub, font=sub_font, fill=(242, 207, 106, 255))

    c = draw_brass_frame(c, margin=10)

    out_path = os.path.join(OUT_DIR, 'feature-graphic-1024x500.png')
    c.convert('RGB').save(out_path, format='PNG', optimize=True)
    return out_path


def build_adaptive_bg() -> Image.Image:
    """Create 1024x1024 opaque Adaptive Icon background layer."""
    S = 1024
    bg = make_dungeon_stone_bg(S, S, pixel_scale=8, seed=77, warm_center=(0.5, 0.52), warm_radius=0.68)
    bg = draw_vault_ring(bg, S // 2, int(S * 0.63), 305, 118)
    bg = draw_embers(bg, count=42, seed=99)
    out_path = os.path.join(OUT_DIR, 'adaptive-bg-1024.png')
    bg.convert('RGB').save(out_path, format='PNG', optimize=True)
    return bg


def build_adaptive_fg() -> Image.Image:
    """Create 1024x1024 RGBA Adaptive Icon foreground layer strictly inside the 66% safe zone."""
    S = 1024
    fg = Image.new('RGBA', (S, S), (0, 0, 0, 0))

    # Safe zone for Android Adaptive Icons is the central 66% (676x676 -> [174..850]).
    # Soft arcane halo behind trio, well inside safe zone
    halo = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    hd = ImageDraw.Draw(halo)
    hd.ellipse((230, 260, 794, 780), fill=(242, 185, 76, 55))
    halo = halo.filter(ImageFilter.GaussianBlur(36))
    fg = Image.alpha_composite(fg, halo)

    # Hero trio inside 66% safe zone
    fg = composite_hero(fg, 'claude', int(S * 0.33), int(S * 0.67), 2.15, set_name='loco', direction=1)
    fg = composite_hero(fg, 'cursor', int(S * 0.67), int(S * 0.67), 2.15, set_name='loco', direction=3)
    fg = composite_hero(fg, 'caret',  int(S * 0.50), int(S * 0.72), 2.68, set_name='loco', direction=2)

    out_path = os.path.join(OUT_DIR, 'adaptive-fg-1024.png')
    fg.save(out_path, format='PNG', optimize=True)
    return fg


def build_play_icon(bg: Image.Image, fg: Image.Image) -> str:
    """Create 512x512 opaque RGB Hi-Res Google Play Store Icon."""
    S = 1024
    icon = Image.alpha_composite(bg.convert('RGBA'), fg)
    icon = draw_brass_frame(icon, margin=22)
    icon_512 = icon.resize((512, 512), Image.LANCZOS).convert('RGB')
    out_path = os.path.join(OUT_DIR, 'play-icon-512x512.png')
    icon_512.save(out_path, format='PNG', optimize=True)
    return out_path


def main():
    fg_path = build_feature_graphic()
    bg_img = build_adaptive_bg()
    fg_img = build_adaptive_fg()
    icon_path = build_play_icon(bg_img, fg_img)

    outputs = [
        fg_path,
        icon_path,
        os.path.join(OUT_DIR, 'adaptive-fg-1024.png'),
        os.path.join(OUT_DIR, 'adaptive-bg-1024.png'),
    ]
    for p in outputs:
        im = Image.open(p)
        print(f'OK: {os.path.relpath(p, ROOT)} -> {im.size[0]}x{im.size[1]} mode={im.mode} ({os.path.getsize(p):,} bytes)')


if __name__ == '__main__':
    main()
