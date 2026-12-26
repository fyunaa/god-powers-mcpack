import os
import struct
import zipfile
import zlib

BP_DIR = "src/GodPowers_BP"
RP_DIR = "src/GodPowers_RP"
OUT_FILE = "build/GodPowers.mcaddon"


def png_bytes(width, height, pixels):
    def chunk(tag, data):
        body = tag + data
        return (
            struct.pack(">I", len(data))
            + body
            + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)
        )

    raw = bytearray()
    for y in range(height):
        raw.append(0)
        for x in range(width):
            r, g, b, a = pixels[y][x]
            raw.extend((r, g, b, a))

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )


def blank(width, height):
    return [[(0, 0, 0, 0) for _ in range(width)] for _ in range(height)]


def lerp(a, b, t):
    return int(round(a + (b - a) * t))


def crystal_color(t):
    # t is 0 at the center of the gem and 1 at its edge
    white = (224, 250, 255)
    sky = (56, 189, 248)
    violet = (168, 85, 247)
    if t < 0.4:
        k = t / 0.4
        return (
            lerp(white[0], sky[0], k),
            lerp(white[1], sky[1], k),
            lerp(white[2], sky[2], k),
            255,
        )
    k = (t - 0.4) / 0.6
    return (
        lerp(sky[0], violet[0], k),
        lerp(sky[1], violet[1], k),
        lerp(sky[2], violet[2], k),
        255,
    )


def stamp_crystal(pixels, cx, cy, radius, thickness):
    height = len(pixels)
    width = len(pixels[0])
    for y in range(height):
        for x in range(width):
            d = abs(x - cx) + abs(y - cy) * 0.82
            if d <= radius:
                pixels[y][x] = crystal_color(d / radius)
            elif d <= radius + thickness:
                pixels[y][x] = (30, 27, 75, 255)

    # shiny highlight near the top-left of the gem
    hx = int(round(cx - radius * 0.30))
    hy = int(round(cy - radius * 0.35))
    for dx, dy in ((0, 0), (1, 0), (0, 1), (-1, 0)):
        x = hx + dx
        y = hy + dy
        if 0 <= x < width and 0 <= y < height:
            if abs(x - cx) + abs(y - cy) * 0.82 <= radius:
                pixels[y][x] = (255, 255, 255, 255)


def crystal_icon(size):
    pixels = blank(size, size)
    c = (size - 1) / 2.0
    stamp_crystal(pixels, c, c, size * 0.36, max(1.0, size * 0.06))
    return pixels


def pack_icon(size=64):
    pixels = blank(size, size)
    top = (30, 27, 75)
    bottom = (76, 29, 149)
    for y in range(size):
        k = y / (size - 1)
        color = (
            lerp(top[0], bottom[0], k),
            lerp(top[1], bottom[1], k),
            lerp(top[2], bottom[2], k),
            255,
        )
        for x in range(size):
            pixels[y][x] = color

    stars = [
        (8, 9),
        (54, 12),
        (11, 51),
        (52, 52),
        (13, 22),
        (50, 30),
        (22, 8),
        (40, 56),
    ]
    for sx, sy in stars:
        if 0 <= sx < size and 0 <= sy < size:
            pixels[sy][sx] = (255, 255, 255, 255)

    stamp_crystal(pixels, (size - 1) / 2.0, (size - 1) / 2.0, size * 0.30, size * 0.04)
    return pixels


def main():
    os.makedirs("build", exist_ok=True)

    bp_name = os.path.basename(BP_DIR)
    rp_name = os.path.basename(RP_DIR)

    generated = {
        bp_name + "/pack_icon.png": png_bytes(64, 64, pack_icon(64)),
        rp_name + "/pack_icon.png": png_bytes(64, 64, pack_icon(64)),
        rp_name + "/textures/items/power_crystal.png": png_bytes(16, 16, crystal_icon(16)),
    }

    with zipfile.ZipFile(OUT_FILE, "w", zipfile.ZIP_DEFLATED) as z:
        for pack_dir in (BP_DIR, RP_DIR):
            pack_name = os.path.basename(pack_dir)
            for root, dirs, files in os.walk(pack_dir):
                for name in files:
                    full = os.path.join(root, name)
                    arcname = os.path.join(
                        pack_name, os.path.relpath(full, pack_dir)
                    ).replace(os.sep, "/")
                    z.write(full, arcname)
                    print("added", arcname)
        for arcname, data in generated.items():
            z.writestr(arcname, data)
            print("generated", arcname)

    print("built", OUT_FILE)


if __name__ == "__main__":
    main()
