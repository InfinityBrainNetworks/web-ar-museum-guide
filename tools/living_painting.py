"""Put a video from an AI video tool (Google Flow) back into its painting.

    python living_painting.py PAINTING.png FLOW.mp4 OUT.mp4 --box X Y W H [--strip BOTTOM] [--still X Y W H]...

The tool's video shows the painting, or only its upper strip, somewhere in a
16:9 frame: --box is where, in fractions of that frame. --strip says how much
of the painting's height it covers (1 = all of it); a strip fades into the
still painting along its lower edge. --still marks an area, in fractions of the
painting, that must not move.

The video must start and end on the painting. Wherever nothing moves, the
result IS the painting, so it lies exactly on the print and never shimmers.
Needs opencv-python, numpy and ffmpeg.
"""
import argparse, subprocess
import cv2
import numpy as np

a = argparse.ArgumentParser()
a.add_argument('painting'); a.add_argument('video'); a.add_argument('out')
a.add_argument('--box', nargs=4, type=float, required=True)
a.add_argument('--strip', type=float, default=1.0)
a.add_argument('--still', nargs=4, type=float, action='append', default=[])
a = a.parse_args()
blur = lambda i, s: cv2.GaussianBlur(i, (0, 0), s)

art = cv2.imread(a.painting).astype(np.float32)
H, W = art.shape[:2]
h = round(H * a.strip)
part = art[:h]

cap = cv2.VideoCapture(a.video)
fps = cap.get(cv2.CAP_PROP_FPS)
frames = []
while True:
    ok, f = cap.read()
    if not ok:
        break
    fh, fw = f.shape[:2]
    x, y, w, bh = a.box
    # Sampled at sub-pixel places: a rounded crop would sit a pixel off.
    m = np.float32([[w * fw / W, 0, x * fw + w * fw / W / 2 - .5], [0, bh * fh / h, y * fh + bh * fh / h / 2 - .5]])
    frames.append(cv2.warpAffine(f, m, (W, h), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE))

first = frames[0].astype(np.float32)
tint = blur(part - first, 12)                    # the tool shifts the colours a little

allowed = np.ones((h, W), np.float32)
if a.strip < 1:
    edge = int(h * .14)
    allowed[h - edge:] = np.linspace(1, 0, edge)[:, None]
for x, y, w, bh in a.still:
    allowed[int(y * H):int((y + bh) * H), int(x * W):int((x + w) * W)] = 0
if a.still:
    allowed = np.minimum(allowed, blur(allowed, 9))

pipe = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(fps), '-i', '-',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-threads', '4', '-preset', 'slow', '-crf', '21', '-g', '48',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', '-an', a.out], stdin=subprocess.PIPE)
moved = np.zeros((h, W), np.float32)
n = len(frames)
for i, f in enumerate(frames):
    f = f.astype(np.float32)
    d = blur(np.abs(f - first).max(2), 2.5)
    now = cv2.dilate(np.clip((d - 7) / 10, 0, 1), np.ones((9, 9)))
    moved = moved * .6 + now * .4                # no flicker at the border of a movement
    t = blur(moved, 4) * allowed * min(1, (n - 1 - i) / 10)      # and back to the painting at the end
    t = t[..., None]
    whole = art.copy()
    whole[:h] = part * (1 - t) + (f + tint) * t
    pipe.stdin.write(np.clip(whole, 0, 255).astype(np.uint8).tobytes())
pipe.stdin.close()
pipe.wait()
print(a.out, n, 'frames')
