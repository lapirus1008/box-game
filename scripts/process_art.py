#!/usr/bin/env python3
"""scripts/process_art.py — AI로 만든 그림(드리미나 등)을 게임에 넣을 수 있게 다듬습니다.

하는 일
  1. 단색 배경(초록·마젠타 등)을 지워 투명하게 만들기 (테두리에서 이어진 배경색만 지움)
  2. 그림 둘레 여백을 일정하게 맞추고 정사각형으로 자르기
  3. 크기 줄여 WebP로 저장 → public/art/<경로>.webp
  4. public/art/manifest.js 다시 만들기 (그림 목록 + 내용 해시 → 캐시 자동 갱신)

사용법 (필요: Python 3, Pillow, numpy)
  한 장에 한 종:      python3 scripts/process_art.py 받은파일.png ui/gold
  한 장에 4종(2x2):   python3 scripts/process_art.py 받은파일.png --sheet ui/gold,ui/shard,ui/box,ui/golden
                      (왼쪽 위 → 오른쪽 위 → 왼쪽 아래 → 오른쪽 아래 순서)
  배경을 남길 때:     --keep-bg      배경 지우기 민감도: --tol 48 (기본, 크면 더 많이 지움)
  목록만 다시 만들기: python3 scripts/process_art.py --manifest

경로 이름은 docs/ART_PROMPTS.md 표의 "파일" 칸과 같아야 화면에 나옵니다. (ui/… · items/… · lobby/…)
"""
import argparse
import hashlib
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART_DIR = os.path.join(ROOT, 'public', 'art')
SIZES = {'ui': 128, 'items': 256, 'lobby': 256}
MARGIN = 0.06  # 그림 둘레 여백 (한 변의 6%)


def border_color(arr):
    """테두리 픽셀의 중앙값 = 배경색"""
    edges = np.concatenate([arr[0, :, :3], arr[-1, :, :3], arr[:, 0, :3], arr[:, -1, :3]])
    return np.median(edges, axis=0)


def remove_background(img, tol):
    arr = np.asarray(img.convert('RGBA')).astype(np.float32)
    bg = border_color(arr)
    dist = np.sqrt(((arr[:, :, :3] - bg) ** 2).sum(axis=2))

    # 배경과 비슷한 픽셀 중 "테두리에서 이어진" 것만 배경으로 봅니다 (그림 안쪽의 같은 색은 남김)
    near = Image.fromarray(np.where(dist < tol, 255, 0).astype(np.uint8), 'L')
    h, w = dist.shape
    for x in range(0, w, 4):
        for y in (0, h - 1):
            if near.getpixel((x, y)) == 255:
                ImageDraw.floodfill(near, (x, y), 128)
    for y in range(0, h, 4):
        for x in (0, w - 1):
            if near.getpixel((x, y)) == 255:
                ImageDraw.floodfill(near, (x, y), 128)
    # 그림에 둘러싸인 구멍(반지 안쪽 등)도 배경색과 거의 같으면 지웁니다
    bg_mask = (np.asarray(near) == 128) | (dist < tol * 0.6)

    alpha = np.where(bg_mask, 0.0, 1.0)
    # 가장자리 2px: 배경색에 가까울수록 반투명 (계단 현상 줄이기)
    edge = np.asarray(Image.fromarray((bg_mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
    edge &= ~bg_mask
    ramp = np.clip((dist - tol) / tol, 0, 1)
    alpha = np.where(edge, np.minimum(alpha, ramp), alpha)

    # 반투명 가장자리에 남은 배경색 빼기 (초록 테두리 번짐 방지)
    a = np.clip(alpha, 1e-3, 1)[:, :, None]
    rgb = np.clip((arr[:, :, :3] - (1 - a) * bg) / a, 0, 255)
    out = np.dstack([rgb, alpha * arr[:, :, 3]]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def fit_square(img, size):
    box = img.getchannel('A').point(lambda v: 255 if v > 12 else 0).getbbox() or (0, 0, img.width, img.height)
    img = img.crop(box)
    side = int(max(img.size) / (1 - 2 * MARGIN))
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
    return canvas.resize((size, size), Image.LANCZOS)


def save(img, rel, keep_bg, tol):
    group = rel.split('/')[0]
    if group not in SIZES:
        sys.exit(f'경로는 ui/ · items/ · lobby/ 로 시작해야 합니다: {rel}')
    if not keep_bg:
        img = remove_background(img, tol)
    img = fit_square(img.convert('RGBA'), SIZES[group])
    out = os.path.join(ART_DIR, rel + '.webp')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    img.save(out, 'WEBP', quality=88, method=6)
    print(f'저장: public/art/{rel}.webp ({os.path.getsize(out) // 1024}KB)')


def split_sheet(img):
    w, h = img.size
    return [img.crop(b) for b in [(0, 0, w // 2, h // 2), (w // 2, 0, w, h // 2), (0, h // 2, w // 2, h), (w // 2, h // 2, w, h)]]


def write_manifest():
    entries = {}
    for dirpath, _, files in os.walk(ART_DIR):
        for name in files:
            if not name.endswith('.webp'):
                continue
            full = os.path.join(dirpath, name)
            rel = os.path.relpath(full, ART_DIR)[:-5].replace(os.sep, '/')
            with open(full, 'rb') as f:
                entries[rel] = hashlib.sha1(f.read()).hexdigest()[:8]
    body = json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=0)
    with open(os.path.join(ART_DIR, 'manifest.js'), 'w', encoding='utf-8') as f:
        f.write('// public/art/manifest.js — scripts/process_art.py가 자동으로 만듭니다. 직접 고치지 마십시오.\n')
        f.write('// 들어 있는 그림 목록: "경로": "내용 해시"(그림이 바뀌면 해시가 바뀌어 캐시가 새로 받아짐)\n')
        f.write(f'window.ART = {body};\n')
    print(f'manifest.js 갱신: 그림 {len(entries)}개')


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('image', nargs='?')
    p.add_argument('name', nargs='?', help='예: ui/gold, items/rusty_coin, lobby/tree')
    p.add_argument('--sheet', help='2x2 한 장에 4종: 경로 4개를 쉼표로')
    p.add_argument('--keep-bg', action='store_true')
    p.add_argument('--tol', type=float, default=48)
    p.add_argument('--manifest', action='store_true')
    args = p.parse_args()

    if not args.manifest:
        if not args.image or not (args.name or args.sheet):
            p.error('그림 파일과 경로(또는 --sheet)가 필요합니다')
        img = Image.open(args.image).convert('RGBA')
        if args.sheet:
            names = [n.strip() for n in args.sheet.split(',')]
            if len(names) != 4:
                p.error('--sheet 에는 경로 4개가 필요합니다 (비워 둘 칸은 -)')
            for part, rel in zip(split_sheet(img), names):
                if rel != '-':
                    save(part, rel, args.keep_bg, args.tol)
        else:
            save(img, args.name, args.keep_bg, args.tol)
    write_manifest()


if __name__ == '__main__':
    main()
