"""由 Electron 从 icon-master.svg 渲染出的 1024 透明 PNG 生成托盘与多尺寸 ICO。

运行顺序：
    electron scripts/render-icon.cjs
    python scripts/finish-icon.py
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"

source = Image.open(ASSETS / "icon.png").convert("RGBA")
if source.size != (1024, 1024):
    raise SystemExit(f"icon.png 必须为 1024×1024，实际为 {source.size}")
if source.getpixel((0, 0))[3] != 0:
    raise SystemExit("icon.png 四角应透明，请检查 SVG 渲染背景")

# 16 / 24 / 32 / 48 / 64 / 128 / 256 多尺寸 Windows 图标。
sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
source.save(ASSETS / "icon.ico", format="ICO", sizes=sizes)

# 托盘使用 64px，在 Windows 200% 缩放下仍保持清楚。
source.resize((64, 64), Image.Resampling.LANCZOS).save(ASSETS / "tray.png", optimize=True)

print("icon.png → icon.ico（7 个尺寸）与 tray.png（64×64）")
