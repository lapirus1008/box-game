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
                      (빈칸 - 로 시작하면 --sheet=-,-,lobby/lotus,- 처럼 = 로 붙여 씀)
                      (왼쪽 위 → 오른쪽 위 → 왼쪽 아래 → 오른쪽 아래 순서)
  배경을 남길 때:     --keep-bg      배경 지우기 민감도: --tol 48 (기본, 크면 더 많이 지움)
  배경색 계열 그림자도 지웁니다. 물체가 배경과 같은 색 계열이면(분홍 배경 위 연꽃) --no-shade
  물체 안쪽에 갇힌 배경색 틈(덩굴 사이 등)이 남으면 --holes
  워터마크가 물체에 붙어 있으면 그 부분만 배경색으로 덮은 사본을 만들어 처리
  그림과 떨어진 작은 잡티는 자동으로 지웁니다. 남기려면 --keep-islands
  (워터마크도 그림과 떨어져 있으면 함께 지워짐. 문제가 생기면 유료 원본으로 교체 — docs/DEVLOG.md)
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
SIZES = {'ui': 128, 'items': 256, 'lobby': 256, 'chest': 400}
MARGIN = 0.06  # 그림 둘레 여백 (한 변의 6%)


def border_color(arr):
    """테두리 픽셀의 중앙값 = 배경색"""
    edges = np.concatenate([arr[0, :, :3], arr[-1, :, :3], arr[:, 0, :3], arr[:, -1, :3]])
    return np.median(edges, axis=0)


def remove_background(img, tol, shade_key=True, holes=False):
    arr = np.asarray(img.convert('RGBA')).astype(np.float32)
    bg = border_color(arr)
    dist = np.sqrt(((arr[:, :, :3] - bg) ** 2).sum(axis=2))

    # 배경과 비슷한 픽셀 중 "테두리에서 이어진" 것만 배경으로 봅니다 (그림 안쪽의 같은 색은 남김)
    # .copy(): 배열에서 바로 만든 이미지는 floodfill이 반영되지 않는 경우가 있어 복사본에 칠합니다
    # 배경색의 그림자(같은 색 계열로 어두운 부분)도 배경으로 봅니다. 테두리에서 이어진 곳만 지우므로
    # 외곽선 안쪽의 분홍 꽃잎 같은 물체 색은 남습니다.
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    if bg[1] > bg[0] + 80 and bg[1] > bg[2] + 80:      # 초록 배경
        shade = (g - r > 50) & (g - b > 50)
    elif bg[0] > bg[1] + 80 and bg[2] > bg[1] + 80:    # 마젠타 배경
        shade = (r - g > 50) & (b - g > 50) & (np.abs(r - b) < 90)
    else:
        shade = np.zeros_like(dist, dtype=bool)
    if not shade_key:  # 배경과 같은 색 계열 물체(분홍 배경 위 분홍 꽃 등)는 그림자 지우기를 끔
        shade = np.zeros_like(dist, dtype=bool)
    near = Image.fromarray(np.where((dist < tol) | shade, 255, 0).astype(np.uint8), 'L').copy()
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
    if holes:  # 물체 안쪽에 갇힌 배경색 틈(덩굴 사이 등)도 지움. 물체에 배경과 같은 색이 없을 때만
        bg_mask |= shade

    alpha = np.where(bg_mask, 0.0, 1.0)
    # 가장자리 2px: 배경색에 가까울수록 반투명 (계단 현상 줄이기)
    edge = np.asarray(Image.fromarray((bg_mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
    edge &= ~bg_mask
    ramp = np.clip((dist - tol) / tol, 0, 1)
    alpha = np.where(edge, np.minimum(alpha, ramp), alpha)

    # 반투명 가장자리에 남은 배경색 빼기 (초록 테두리 번짐 방지)
    a = np.clip(alpha, 1e-3, 1)[:, :, None]
    rgb = np.clip((arr[:, :, :3] - (1 - a) * bg) / a, 0, 255)
    # 초록 배경일 때: 유리·반사면에 비친 초록빛 빼기 (초록 배경 묶음엔 초록 물체를 넣지 않으므로 안전)
    if bg[1] > bg[0] + 80 and bg[1] > bg[2] + 80:
        rgb[:, :, 1] = np.minimum(rgb[:, :, 1], np.maximum(rgb[:, :, 0], rgb[:, :, 2]) + 6)
    out = np.dstack([rgb, alpha * arr[:, :, 3]]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def remove_islands(img, keep_ratio=0.04):
    """그림과 떨어진 작은 조각(잡티)을 지웁니다.
    가장 큰 덩어리의 keep_ratio(기본 4%)보다 작은 덩어리는 버립니다."""
    alpha = np.asarray(img.getchannel('A'))
    mask = Image.fromarray(np.where(alpha > 24, 255, 0).astype(np.uint8), 'L')
    # 이웃 1px 틈은 같은 덩어리로 보도록 살짝 넓혀서 덩어리를 셉니다
    grown = mask.filter(ImageFilter.MaxFilter(3))
    labels = np.asarray(grown).copy()
    areas = {}
    label = 1
    while label < 255:
        ys, xs = np.nonzero(labels == 255)
        if len(ys) == 0:
            break
        work = Image.fromarray(labels, 'L').copy()
        ImageDraw.floodfill(work, (int(xs[0]), int(ys[0])), label)
        labels = np.asarray(work).copy()
        areas[label] = int((labels == label).sum())
        label += 1
    if not areas:
        return img
    biggest = max(areas.values())
    keep = [k for k, a in areas.items() if a >= biggest * keep_ratio]
    keep_mask = np.isin(labels, keep)
    arr = np.asarray(img).copy()
    arr[:, :, 3] = np.where(keep_mask, arr[:, :, 3], 0)
    removed = len(areas) - len(keep)
    if removed:
        print(f'  떨어진 작은 조각 {removed}개 지움')
    return Image.fromarray(arr, 'RGBA')


def fit_square(img, size):
    box = img.getchannel('A').point(lambda v: 255 if v > 12 else 0).getbbox() or (0, 0, img.width, img.height)
    img = img.crop(box)
    side = int(max(img.size) / (1 - 2 * MARGIN))
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
    return canvas.resize((size, size), Image.LANCZOS)


def save(img, rel, keep_bg, tol, keep_islands=False, shade_key=True, holes=False):
    group = rel.split('/')[0]
    if group not in SIZES:
        sys.exit(f'경로는 ui/ · items/ · lobby/ · chest/ 로 시작해야 합니다: {rel}')
    if not keep_bg:
        img = remove_background(img, tol, shade_key, holes)
        if not keep_islands:
            img = remove_islands(img)
    if group == 'chest':
        # 홈 상자는 닫힘·열림 그림을 번갈아 보여 주므로 칸마다 따로 자르지 않고 칸 전체를 같은 비율로 줄입니다
        # (따로 자르면 열린 상자의 빛 때문에 상자 크기·위치가 달라짐)
        img = img.convert('RGBA').resize((SIZES[group], SIZES[group]), Image.LANCZOS)
        # 금색·나무색 상자라 초록이 있을 수 없음: 초록 배경이 비친 연두빛(반짝이 등)을 금빛으로
        a = np.asarray(img).astype(np.float32)
        a[:, :, 1] = np.minimum(a[:, :, 1], np.maximum(a[:, :, 0] * 0.93, a[:, :, 2]))
        img = Image.fromarray(a.astype(np.uint8), 'RGBA')
    else:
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
    p.add_argument('--holes', action='store_true', help='물체 안쪽에 갇힌 배경색 틈도 지우기')
    p.add_argument('--no-shade', action='store_true', help='배경색 계열 그림자 지우기 끄기 (배경과 비슷한 색 물체)')
    p.add_argument('--keep-islands', action='store_true', help='떨어진 작은 조각(반짝이 등)도 남기기')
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
                    save(part, rel, args.keep_bg, args.tol, args.keep_islands, not args.no_shade, args.holes)
        else:
            save(img, args.name, args.keep_bg, args.tol, args.keep_islands, not args.no_shade, args.holes)
    write_manifest()


if __name__ == '__main__':
    main()
