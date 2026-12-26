import os
import zipfile

PACK_DIR = "src/GodPowers_BP"
OUT_FILE = "build/GodlikePowers.mcpack"


def main():
    os.makedirs("build", exist_ok=True)
    with zipfile.ZipFile(OUT_FILE, "w", zipfile.ZIP_DEFLATED) as z:
        for root, dirs, files in os.walk(PACK_DIR):
            for name in files:
                full = os.path.join(root, name)
                arcname = os.path.relpath(full, PACK_DIR)
                z.write(full, arcname)
                print("added", arcname)
    print("built", OUT_FILE)


if __name__ == "__main__":
    main()
