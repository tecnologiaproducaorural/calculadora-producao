"""Imagens de mentira para o teste do leitor (nada de foto de cliente no repositório):
- brinco SISBOV amarelo (código de barras 2 de 5 entrelaçado, número de 15 dígitos e o manejo grande), num quadro de câmera
  em pé (720x1280), virado vídeo .y4m para a câmera de mentira do Chrome;
- brinco de amostra impresso em papel (cinza na folha branca, número acima das barras, número que não é SISBOV), como foto;
- número marcado a fogo na anca (couro claro, duas linhas de três), como foto.
Uso: python3 testes/imagens_leitor.py <pasta> <sisbov> <anca>"""
import math
import os
import random
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

PASTA, SISBOV, ANCA = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(PASTA, exist_ok=True)
random.seed(5)
NEGRITO = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'
NORMAL = '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'
PAD = {'0': 'nnwwn', '1': 'wnnnw', '2': 'nwnnw', '3': 'wwnnn', '4': 'nnwnw', '5': 'wnwnn', '6': 'nwwnn', '7': 'nnnww', '8': 'wnnwn', '9': 'nwnwn'}


def fonte(caminho, alt, texto, larg_max):
    d = ImageDraw.Draw(Image.new('L', (8, 8)))
    for t in range(6, 400):
        f = ImageFont.truetype(caminho, t)
        b = d.textbbox((0, 0), texto, font=f)
        if b[3] - b[1] >= alt or b[2] - b[0] >= larg_max:
            return f
    return f


def centro(d, cx, y, texto, f, cor):
    b = d.textbbox((0, 0), texto, font=f)
    d.text((cx - (b[2] - b[0]) / 2 - b[0], y - b[1]), texto, font=f, fill=cor)


def barras(d, x0, y0, x1, y1, dig):
    if len(dig) % 2:
        dig = '0' + dig
    seq = 'nnnn' + ''.join(PAD[dig[i]][k] + PAD[dig[i + 1]][k] for i in range(0, len(dig), 2) for k in range(5)) + 'wnn'
    un = sum(3 if c == 'w' else 1 for c in seq)
    x, e = x0, (x1 - x0) / un
    for i, c in enumerate(seq):
        larg = (3 if c == 'w' else 1) * e
        if i % 2 == 0:
            d.rectangle([x, y0, x + larg - 0.5, y1], fill=(15, 15, 15))
        x += larg


def fundo(w, h, base):
    im = Image.new('RGB', (w, h), base)
    d = ImageDraw.Draw(im)
    for _ in range(int(w * h / 700)):
        x, y, a, l = random.randrange(w), random.randrange(h), random.uniform(0, math.pi), random.randint(6, 22)
        c = random.randint(-30, 30)
        d.line([x, y, x + l * math.cos(a), y + l * math.sin(a)], fill=tuple(max(0, min(255, v + c)) for v in base), width=1)
    return im


# brinco SISBOV
tag = Image.new('RGBA', (440, 500), (0, 0, 0, 0))
d = ImageDraw.Draw(tag)
amarelo = (246, 214, 12, 255)
d.rounded_rectangle([0, 60, 439, 499], radius=60, fill=amarelo)
d.ellipse([150, 0, 290, 140], fill=amarelo)
d.ellipse([206, 36, 234, 64], fill=(0, 0, 0, 0))
centro(d, 220, 92, 'SISBOV', fonte(NEGRITO, 32, 'SISBOV', 300), (15, 15, 15, 255))
barras(d, 36, 146, 404, 236, SISBOV)
grupos = SISBOV[:3] + ' ' + SISBOV[3:7] + ' ' + SISBOV[7:11] + ' ' + SISBOV[11:]
centro(d, 220, 250, grupos, fonte(NORMAL, 27, grupos, 400), (15, 15, 15, 255))
manejo = SISBOV[9:15] if SISBOV.startswith('076') else SISBOV[8:14]
centro(d, 220, 312, manejo, fonte(NEGRITO, 122, manejo, 410), (15, 15, 15, 255))
tag = tag.rotate(4, expand=True, resample=Image.BICUBIC)
quadro = fundo(720, 1280, (92, 72, 50))
quadro.paste(tag, ((720 - tag.size[0]) // 2, 575 - tag.size[1] // 2), tag)
quadro = quadro.filter(ImageFilter.GaussianBlur(0.6))
quadro.save(os.path.join(PASTA, 'brinco.png'))
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-i', os.path.join(PASTA, 'brinco.png'), '-t', '2', '-r', '10',
                '-pix_fmt', 'yuv420p', os.path.join(PASTA, 'brinco.y4m')], check=True)

# brinco de amostra impresso em papel (como os catálogos): brinco cinza na folha branca, número comprido ACIMA do código de
# barras, número grande embaixo; número de amostra, que não começa com 076 nem 105 (o grande é do 9º ao 14º algarismo)
AMOSTRA = '123456789012049'
papel = Image.new('RGB', (1500, 1300), (238, 238, 236))
da = ImageDraw.Draw(papel)
cinza = (178, 178, 176)
da.rounded_rectangle([330, 380, 1170, 1150], radius=50, fill=cinza)
da.rounded_rectangle([600, 140, 900, 470], radius=130, fill=cinza)
da.ellipse([690, 190, 810, 310], fill=(150, 150, 148))
centro(da, 750, 470, 'SISBOV', fonte(NORMAL, 62, 'SISBOV', 500), (25, 25, 25))
centro(da, 750, 560, AMOSTRA, fonte(NORMAL, 64, AMOSTRA, 780), (25, 25, 25))
barras(da, 380, 650, 1120, 760, AMOSTRA)
centro(da, 750, 790, AMOSTRA[8:14], fonte(NEGRITO, 300, AMOSTRA[8:14], 800), (20, 20, 20))
papel = papel.rotate(-2, resample=Image.BICUBIC, fillcolor=(238, 238, 236)).filter(ImageFilter.GaussianBlur(1.0))
papel.save(os.path.join(PASTA, 'amostra-papel.jpg'), quality=88)

# anca: couro claro, número marcado a fogo (cicatriz escura, borda borrada), duas linhas de três
anca = fundo(900, 640, (206, 202, 192))
m = Image.new('L', anca.size, 0)
dm = ImageDraw.Draw(m)
f = fonte(NEGRITO, 210, ANCA[:3], 700)
centro(dm, 450, 70, ANCA[:3], f, 255)
centro(dm, 450, 350, ANCA[3:], f, 255)
m = m.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(2.2))
cicatriz = Image.new('RGB', anca.size, (96, 88, 80))
anca = Image.composite(cicatriz, anca, m.point(lambda v: int(v * 0.85)))
anca = anca.rotate(-3, resample=Image.BICUBIC, fillcolor=(206, 202, 192)).filter(ImageFilter.GaussianBlur(0.8))
anca.save(os.path.join(PASTA, 'anca.jpg'), quality=90)
print('imagens do leitor em', PASTA)
