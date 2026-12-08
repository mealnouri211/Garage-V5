"""Creates the small picture/video files the upload tests need (so no binaries live in the repo)."""
import os, random, subprocess
from PIL import Image, ImageDraw
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures')
os.makedirs(D, exist_ok=True)
random.seed(7)
def photo(path, w, h, seed):
    im = Image.new('RGB', (w, h)); d = ImageDraw.Draw(im)
    for y in range(0, h, 8):
        d.rectangle([0, y, w, y + 8], fill=(40 + (y * seed) % 160, 60 + (y * 3) % 120, 90 + (y * 5) % 100))
    for _ in range(60):
        x, y = random.randint(0, w), random.randint(0, h)
        d.ellipse([x, y, x + random.randint(40, 300), y + random.randint(40, 300)], fill=tuple(random.randint(0, 255) for _ in range(3)))
    im.save(path, quality=60)
if not os.path.exists(os.path.join(D, 's1.jpg')): photo(os.path.join(D, 's1.jpg'), 2400, 1800, 3)
if not os.path.exists(os.path.join(D, 's2.jpg')): photo(os.path.join(D, 's2.jpg'), 800, 600, 5)
if not os.path.exists(os.path.join(D, 's3.jpg')): photo(os.path.join(D, 's3.jpg'), 800, 600, 7)
if not os.path.exists(os.path.join(D, 'p1.png')): Image.new('RGB', (900, 900), (200, 30, 30)).save(os.path.join(D, 'p1.png'))
if not os.path.exists(os.path.join(D, 't.mp4')):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=10:duration=1',
                    '-pix_fmt', 'yuv420p', os.path.join(D, 't.mp4')], check=True)
print('fixtures ready in', D)
