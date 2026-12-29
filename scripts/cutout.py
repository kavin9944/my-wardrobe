"""Clean edge-connected white-background removal for flat-lay garment cutouts."""
import sys
from collections import deque
from PIL import Image

def remove_white_bg(src_path: str, dst_path: str, threshold: int = 238, soft_band: int = 26, max_dim: int = 900):
    img = Image.open(src_path).convert("RGBA")
    w, h = img.size
    if max(w, h) > max_dim:
        scale = max_dim / max(w, h)
        img = img.resize((int(w * scale), int(h * scale)), Image.Resampling.LANCZOS)
        w, h = img.size

    px = img.load()
    visited = [[False] * w for _ in range(h)]
    q = deque()

    def is_bg_seed(r, g, b):
        # near-white neutral studio background
        mx = max(r, g, b)
        mn = min(r, g, b)
        return mx >= threshold and (mx - mn) <= 22

    # Seed from all 4 border edges
    for x in range(w):
        for y in (0, h - 1):
            r, g, b, a = px[x, y]
            if is_bg_seed(r, g, b):
                visited[y][x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not visited[y][x]:
                r, g, b, a = px[x, y]
                if is_bg_seed(r, g, b):
                    visited[y][x] = True
                    q.append((x, y))

    # Flood fill contiguous background
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                r, g, b, a = px[nx, ny]
                mx, mn = max(r, g, b), min(r, g, b)
                if mx >= threshold - soft_band and (mx - mn) <= 28:
                    visited[ny][nx] = True
                    q.append((nx, ny))

    # Make visited pixels transparent & feather immediate boundary
    for y in range(h):
        for x in range(w):
            if visited[y][x]:
                r, g, b, _ = px[x, y]
                lum = (r + g + b) / 3.0
                if lum >= threshold - 4:
                    px[x, y] = (r, g, b, 0)
                else:
                    # soft shadow/edge feather
                    alpha = max(0, min(255, int((threshold - lum) / soft_band * 255)))
                    px[x, y] = (r, g, b, alpha)

    # Auto-crop transparent padding leaving a clean 5% breathing margin
    bbox = img.getbbox()
    if bbox:
        cropped = img.crop(bbox)
        pad = int(max(cropped.size) * 0.05)
        canvas = Image.new("RGBA", (cropped.width + pad * 2, cropped.height + pad * 2), (0, 0, 0, 0))
        canvas.paste(cropped, (pad, pad))
        img = canvas

    img.save(dst_path, "PNG", optimize=True)
    print(f"Cutout saved: {dst_path} {img.size}")

if __name__ == "__main__":
    remove_white_bg(sys.argv[1], sys.argv[2])
