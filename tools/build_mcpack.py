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


def read_png_rgba(path):
    with open(path, "rb") as f:
        data = f.read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a png")

    pos = 8
    width = height = bit_depth = color_type = None
    idat = b""
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos : pos + 4])
        tag = data[pos + 4 : pos + 8]
        chunk_data = data[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if tag == b"IHDR":
            width, height, bit_depth, color_type = struct.unpack(">IIBB", chunk_data[:10])
        elif tag == b"IDAT":
            idat += chunk_data
        elif tag == b"IEND":
            break

    if bit_depth != 8 or color_type not in (2, 6):
        raise ValueError("unsupported png format")

    bpp = 4 if color_type == 6 else 3
    stride = width * bpp
    raw = zlib.decompress(idat)

    rows = []
    prev = bytearray(stride)
    p = 0
    for _ in range(height):
        ftype = raw[p]
        p += 1
        line = bytearray(raw[p : p + stride])
        p += stride
        if ftype == 1:
            for i in range(bpp, stride):
                line[i] = (line[i] + line[i - bpp]) & 255
        elif ftype == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 255
        elif ftype == 3:
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 255
        elif ftype == 4:
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                pa = abs(b - c)
                pb = abs(a - c)
                pc = abs(a + b - 2 * c)
                if pa <= pb and pa <= pc:
                    pr = a
                elif pb <= pc:
                    pr = b
                else:
                    pr = c
                line[i] = (line[i] + pr) & 255
        rows.append(line)
        prev = line

    pixels = []
    for y in range(height):
        row = []
        for x in range(width):
            i = x * bpp
            if bpp == 4:
                row.append(tuple(rows[y][i : i + 4]))
            else:
                row.append((rows[y][i], rows[y][i + 1], rows[y][i + 2], 255))
        pixels.append(row)
    return width, height, pixels


def herobrine_texture():
    # Start from the classic Steve skin and paint the eyes solid white
    width, height, pixels = read_png_rgba("tools/assets/steve.png")
    if width >= 16 and height >= 16:
        for ex in (9, 10, 13, 14):
            pixels[12][ex] = (255, 255, 255, 255)
    return png_bytes(width, height, pixels)


def blade_icon():
    size = 16
    px = blank(size, size)
    white = (236, 248, 255, 255)
    cyan = (56, 189, 248, 255)
    deep = (37, 99, 235, 255)
    gold = (250, 204, 21, 255)
    brown = (120, 72, 40, 255)
    dark = (80, 45, 25, 255)

    px[0][7] = white
    px[0][8] = cyan
    for y in range(1, 11):
        px[y][7] = white
        px[y][8] = cyan if y < 8 else deep
    for x in range(4, 12):
        px[11][x] = gold
    for y in range(12, 15):
        px[y][7] = brown
        px[y][8] = dark
    px[15][7] = gold
    px[15][8] = gold
    return px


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

    try:
        herobrine_png = herobrine_texture()
    except Exception as err:  # keep building even if the base skin cannot be edited
        print("warning: could not edit steve.png:", err)
        with open("tools/assets/steve.png", "rb") as f:
            herobrine_png = f.read()

    generated = {
        bp_name + "/pack_icon.png": png_bytes(64, 64, pack_icon(64)),
        rp_name + "/pack_icon.png": png_bytes(64, 64, pack_icon(64)),
        rp_name + "/textures/items/power_crystal.png": png_bytes(16, 16, crystal_icon(16)),
        rp_name + "/textures/items/gravity_blade.png": png_bytes(16, 16, blade_icon()),
        rp_name + "/textures/entity/herobrine.png": herobrine_png,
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
