# Draws the app icons from the same shapes as www/icon.svg.
from PIL import Image, ImageDraw
S = 2; pts = []
def curve(*c):
    (x0, y0), n = pts[-1], 24
    a, b, d = [(x0 + c[i], y0 + c[i + 1]) for i in (0, 2, 4)]
    for i in range(1, n + 1):
        t = i / n; u = 1 - t
        pts.append(tuple(u**3 * p + 3 * u * u * t * q + 3 * u * t * t * r + t**3 * s for p, q, r, s in zip((x0, y0), a, b, d)))
pts.append((302, 246)); curve(0, -46, 50, -74, 89, -50); pts.append((789, 442)); curve(62, 39, 62, 101, 0, 140); pts.append((391, 828))
curve(-39, 24, -89, -4, -89, -50); pts.append((302, 626)); curve(-80, -52, -80, -176, 0, -228)
im = Image.new('RGB', (1024 * S,) * 2, '#1a1613'); d = ImageDraw.Draw(im); z = lambda p: [(x * S, y * S) for x, y in p]
d.polygon(z(pts), fill='#ff5a4e'); d.polygon(z([(430, 392), (626, 512), (430, 632)]), fill='#1a1613'); d.ellipse([746 * S, 192 * S, 854 * S, 300 * S], fill='#ffc24b')
for name, px in {'AppIcon60x60@2x': 120, 'AppIcon60x60@3x': 180, 'AppIcon76x76@2x~ipad': 152, 'AppIcon83.5x83.5@2x~ipad': 167}.items():
    im.resize((px, px), Image.LANCZOS).save(f'ios/icons/{name}.png')
