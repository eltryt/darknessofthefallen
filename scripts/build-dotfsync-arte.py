"""Imágenes de la ventana de DotFSync: addons/DotFSync/Media/Arte y los retratos redondos de Media/Jefes.

Uso: python scripts/build-dotfsync-arte.py   (necesita Pillow)
Un jefe nuevo con retrato en public/assets/bosses entra solo: los que nombra Botin.lua (npc = …).
"""
import re
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

RAIZ = Path(__file__).resolve().parent.parent
MEDIA = RAIZ / 'addons/DotFSync/Media'
ARTE = MEDIA / 'Arte'
JEFES = MEDIA / 'Jefes'
ARTE.mkdir(exist_ok=True)
N = 8  # se dibuja a 8 veces el tamaño y se reduce: bordes suaves

LADO = (16, 13, 17)  # fondo de la columna de raids
MARCO = {'esquina': (44, 38, 46), 'esquina-roja': (123, 42, 54)}


def guardar(im, nombre):
    im.save(ARTE / f'{nombre}.tga')


def blanco(alfa):
    im = Image.new('RGBA', alfa.size, (255, 255, 255, 0))
    im.putalpha(alfa)
    return im


def circulo(t):
    a = Image.new('L', (t * N, t * N), 0)
    ImageDraw.Draw(a).ellipse((0, 0, t * N - 1, t * N - 1), fill=255)
    return a.resize((t, t), Image.LANCZOS)


# Redondeos y puntos, en blanco: el addon les pone el color
guardar(blanco(circulo(16)), 'circulo')
guardar(blanco(circulo(64)), 'circulo-64')
# Degradados: opaco a la izquierda; opaco abajo
g = Image.linear_gradient('L')
guardar(blanco(g.rotate(-90).resize((256, 8))), 'degradado-h')
guardar(blanco(g.resize((8, 64))), 'degradado-v')

# Esquina superior izquierda de un recuadro con foto: fondo por fuera, línea en el arco
for nombre, color in MARCO.items():
    t, r = 16 * N, 10 * N
    fuera = Image.new('L', (t, t), 0)
    ImageDraw.Draw(fuera).rectangle((0, 0, r, r), fill=255)
    ImageDraw.Draw(fuera).ellipse((0, 0, 2 * r, 2 * r), fill=0)
    arco = Image.new('L', (t, t), 0)
    ImageDraw.Draw(arco).ellipse((0, 0, 2 * r, 2 * r), outline=255, width=2 * N)
    ImageDraw.Draw(arco).rectangle((r, 0, t, t), fill=0)
    ImageDraw.Draw(arco).rectangle((0, r, t, t), fill=0)
    im = Image.new('RGBA', (t, t), (*color, 0))
    im.paste((*LADO, 255), (0, 0), fuera)
    im.paste((*color, 255), (0, 0), arco)
    guardar(im.resize((16, 16), Image.LANCZOS), nombre)

# Cabecera: carmesí que se apaga hacia la derecha, con las esquinas de arriba redondas
ancho, alto = 1024, 64
cab = Image.new('RGB', (ancho, 1))
paradas = [(0, (58, 15, 25)), (0.38, (28, 18, 23)), (1, (21, 18, 22))]
for x in range(ancho):
    p = x / (ancho - 1)
    (a, ca), (b, cb) = (paradas[0], paradas[1]) if p < paradas[1][0] else (paradas[1], paradas[2])
    k = (p - a) / (b - a)
    cab.putpixel((x, 0), tuple(round(i + (j - i) * k) for i, j in zip(ca, cb)))
forma = Image.new('L', (ancho * 4, alto * 4), 0)
ImageDraw.Draw(forma).rounded_rectangle((0, 0, ancho * 4 - 1, alto * 8), 7 * 4, fill=255)
cab = cab.resize((ancho, alto)).convert('RGBA')
cab.putalpha(forma.resize((ancho, alto), Image.LANCZOS))
guardar(cab, 'cabecera')

# Las raids, en franjas de 4:1: (archivo, a qué altura se corta)
for raid, (archivo, y) in {'barrow': ('raid-barrow-deeps', 0.45), 'hyjal': ('raid-hyjal-summit', 0.32), 'onyxia': ('onyxia', 0.3)}.items():
    im = Image.open(RAIZ / f'public/assets/art/{archivo}.webp').convert('RGB')
    h = im.width // 4
    y0 = round((im.height - h) * y)
    guardar(im.crop((0, y0, im.width, y0 + h)).resize((512, 128), Image.LANCZOS).convert('RGBA'), raid)

# Retratos: el jefe dentro de un círculo negro
for npc in sorted(set(re.findall(r'npc = (\d+)', (RAIZ / 'addons/DotFSync/Botin.lua').read_text(encoding='utf-8')))):
    foto = RAIZ / f'public/assets/bosses/{npc}.webp'
    if not foto.exists():
        print('Sin retrato:', npc)
        continue
    im = Image.new('RGBA', (64, 64), (8, 6, 9, 255))
    im.alpha_composite(Image.open(foto).convert('RGBA').resize((64, 64), Image.LANCZOS))
    im.putalpha(ImageChops.multiply(im.getchannel('A'), circulo(64)))
    im.save(JEFES / f'{npc}.tga')

for f in sorted(ARTE.iterdir()):
    print(f.name, f.stat().st_size // 1024, 'KB', Image.open(f).size)
