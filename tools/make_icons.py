#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""为「百度广告过滤器」生成图标（需要 Pillow）。

默认图标是脚本用几何图形自绘的小鲸鱼（不使用任何第三方图片/字体素材）。

用法：
    python tools/make_icons.py                  # 自绘鲸鱼图标（深蓝圆角底）
    python tools/make_icons.py 图片.png         # 自定义图片作为主体，套同款圆角底
    python tools/make_icons.py 图片.png --plain # 自定义图片本身当成品图标（裁方正后缩放）

输出：icons/icon16.png、icon32.png、icon48.png、icon128.png、icon512.png
"""
import os
import sys
from PIL import Image, ImageChops, ImageDraw

BASE = 512
HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.normpath(os.path.join(HERE, '..', 'icons'))
SIZES = (16, 32, 48, 128)
RESAMPLE = getattr(getattr(Image, 'Resampling', Image), 'LANCZOS', Image.LANCZOS)

WHALE_BLUE = (31, 155, 235, 255)
WHALE_BELLY = (214, 236, 255, 255)
WHALE_DARK = (11, 42, 91, 255)
SPOUT = (143, 227, 255, 255)


def gradient(size, top, bottom):
    g = Image.new('RGB', (1, size))
    for y in range(size):
        t = y / max(1, size - 1)
        g.putpixel((0, y), tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    return g.resize((size, size))


def rounded_bg():
    """深蓝渐变圆角方块 + 白色圆形内衬。"""
    mask = Image.new('L', (BASE, BASE), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, BASE - 1, BASE - 1), radius=int(BASE * 0.22), fill=255)
    img = Image.new('RGBA', (BASE, BASE), (0, 0, 0, 0))
    img.paste(gradient(BASE, (31, 111, 224), (11, 42, 91)), (0, 0), mask)

    circle = Image.new('L', (BASE, BASE), 0)
    r = int(BASE * 0.375)
    c = BASE // 2
    ImageDraw.Draw(circle).ellipse((c - r, c - r, c + r, c + r), fill=255)
    img.paste(Image.new('RGBA', (BASE, BASE), (255, 255, 255, 255)), (0, 0), circle)
    return img


def rotated_ellipse(center, rx, ry, angle, fill):
    layer = Image.new('RGBA', (BASE, BASE), (0, 0, 0, 0))
    ImageDraw.Draw(layer).ellipse(
        (center[0] - rx, center[1] - ry, center[0] + rx, center[1] + ry), fill=fill)
    if angle:
        layer = layer.rotate(angle, resample=Image.BICUBIC, center=center)
    return layer


def draw_whale_layer():
    """用几何图形自绘一只朝左的小鲸鱼（512 画布，透明背景）。"""
    layer = Image.new('RGBA', (BASE, BASE), (0, 0, 0, 0))

    # 尾巴（先画，位于身体后面）
    layer.alpha_composite(rotated_ellipse((382, 165), 38, 15, -35, WHALE_BLUE))
    layer.alpha_composite(rotated_ellipse((400, 200), 34, 13, 22, WHALE_BLUE))
    layer.alpha_composite(rotated_ellipse((357, 232), 58, 24, 50, WHALE_BLUE))

    # 身体
    body_bbox = (104, 220, 352, 352)
    body_mask = Image.new('L', (BASE, BASE), 0)
    ImageDraw.Draw(body_mask).ellipse(body_bbox, fill=255)
    body = Image.new('RGBA', (BASE, BASE), (0, 0, 0, 0))
    ImageDraw.Draw(body).ellipse(body_bbox, fill=WHALE_BLUE)
    layer.alpha_composite(body)

    # 浅色肚皮（裁剪在身体轮廓内）
    belly = Image.new('RGBA', (BASE, BASE), (0, 0, 0, 0))
    ImageDraw.Draw(belly).ellipse((104, 292, 352, 372), fill=WHALE_BELLY)
    _, _, _, alpha = belly.split()
    alpha = ImageChops.multiply(alpha, body_mask)
    belly.putalpha(alpha)
    layer.alpha_composite(belly)

    # 眼睛与高光
    d = ImageDraw.Draw(layer)
    d.ellipse((152, 252, 174, 274), fill=WHALE_DARK)
    d.ellipse((155, 255, 162, 262), fill=(255, 255, 255, 255))

    # 喷水
    d.rounded_rectangle((196, 176, 212, 226), radius=8, fill=SPOUT)
    d.ellipse((166, 170, 182, 186), fill=SPOUT)
    d.ellipse((206, 144, 226, 164), fill=SPOUT)
    d.ellipse((234, 170, 250, 186), fill=SPOUT)
    return layer


def crop_square(img):
    img = img.convert('RGBA')
    side = min(img.size)
    left = (img.width - side) // 2
    top = (img.height - side) // 2
    return img.crop((left, top, left + side, top + side))


def fit_inside(img, target):
    ratio = target / max(img.size)
    return img.resize(
        (max(1, round(img.width * ratio)), max(1, round(img.height * ratio))), RESAMPLE)


def compose_default(custom_path=None):
    bg = rounded_bg()
    if custom_path:
        subject = fit_inside(crop_square(Image.open(custom_path)), int(BASE * 0.54))
        x = (BASE - subject.width) // 2
        y = (BASE - subject.height) // 2
        bg.alpha_composite(subject, (x, y))
    else:
        bg.alpha_composite(draw_whale_layer())
    return bg


def compose_plain(path):
    return crop_square(Image.open(path)).resize((BASE, BASE), RESAMPLE)


def main():
    args = sys.argv[1:]
    plain = '--plain' in args
    args = [a for a in args if a != '--plain']
    custom = args[0] if args else None
    if custom and not os.path.exists(custom):
        raise SystemExit('找不到图片：' + custom)
    if plain and not custom:
        raise SystemExit('--plain 需要同时提供图片路径')
    master = compose_plain(custom) if plain else compose_default(custom)
    os.makedirs(OUT_DIR, exist_ok=True)
    for size in SIZES:
        master.resize((size, size), RESAMPLE).save(os.path.join(OUT_DIR, 'icon%d.png' % size))
    master.save(os.path.join(OUT_DIR, 'icon512.png'))
    print('图标已生成：' + OUT_DIR)


if __name__ == '__main__':
    main()
