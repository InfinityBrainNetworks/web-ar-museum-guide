"""
Edge-pad the textures inside .glb files.

Packed texture atlases leave black between the UV islands. Mipmapping and
filtering blend that black into small parts (fingers, bangles), which then
show dark streaks on phones. This grows each island's colour outward into the
empty space, then writes the GLB back with the new image bytes.

    python tools/pad_glb_textures.py assets/content/*.glb
"""
import json, struct, sys
import cv2
import numpy as np

PAD = 24          # pixels of padding grown around every island
EMPTY = 24        # a pixel this dark in every channel counts as empty (JPEG lifts the black)


def pad(img):
    empty = (img.max(axis=2) <= EMPTY).astype(np.uint8)
    out = img.copy()
    kernel = np.ones((3, 3), np.uint8)
    filled = 1 - empty
    for _ in range(PAD):
        grown = cv2.dilate(filled, kernel)
        ring = (grown == 1) & (filled == 0)
        if not ring.any():
            break
        # Each ring pixel takes the average of its filled neighbours.
        w = cv2.blur(filled.astype(np.float32), (3, 3))
        acc = cv2.blur(out.astype(np.float32) * filled[..., None], (3, 3))
        avg = acc / np.maximum(w, 1e-6)[..., None]
        out[ring] = np.clip(avg[ring], 0, 255).astype(np.uint8)
        filled = grown
    return out


def process(path):
    b = open(path, 'rb').read()
    jlen = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jlen])
    bin_start = 20 + jlen + 8
    blen = struct.unpack('<I', b[20 + jlen:24 + jlen])[0]
    binary = b[bin_start:bin_start + blen]

    views = j['bufferViews']
    chunks = [binary[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in views]
    for im in j.get('images', []):
        i = im['bufferView']
        mime = im.get('mimeType', 'image/jpeg')
        img = cv2.imdecode(np.frombuffer(chunks[i], np.uint8), cv2.IMREAD_COLOR)
        if img is None:
            continue
        ext = '.png' if mime == 'image/png' else '.jpg'
        params = [cv2.IMWRITE_JPEG_QUALITY, 90] if ext == '.jpg' else []
        chunks[i] = cv2.imencode(ext, pad(img), params)[1].tobytes()

    out = bytearray()
    for v, c in zip(views, chunks):
        while len(out) % 4:
            out.append(0)
        v['byteOffset'] = len(out)
        v['byteLength'] = len(c)
        out += c
    while len(out) % 4:
        out.append(0)
    j['buffers'][0]['byteLength'] = len(out)

    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    glb = struct.pack('<III', 0x46546C67, 2, total) + struct.pack('<II', len(js), 0x4E4F534A) + js \
        + struct.pack('<II', len(out), 0x004E4942) + bytes(out)
    open(path, 'wb').write(glb)
    print(path, len(b), '->', len(glb))


for p in sys.argv[1:]:
    process(p)
