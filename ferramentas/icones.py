"""Gera os ícones da Calculadora Produção: o símbolo da logo da Produção (dois círculos verdes),
redesenhado em alta resolução, com três teclas de calculadora (+ − =).
Uso: python3 ferramentas/icones.py <pasta_de_saida>
"""
import os
import sys

from PIL import Image, ImageDraw

CREME = (246, 243, 236)       # #F6F3EC fundo claro da marca
VERDE_CLARO = (131, 185, 41)  # #83B929 círculo claro da logo
VERDE = (90, 114, 36)         # #5A7224 verde da marca (círculo escuro)
LARANJA = (201, 115, 28)      # #C9731C laranja de atenção
BRANCO = (255, 253, 248)      # #FFFDF8

S = 2048  # desenha grande e reduz, para as bordas ficarem suaves


def circulo(d, cx, cy, r, cor):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=cor)


def barra(d, cx, cy, w, h, cor):
    d.rounded_rectangle([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], radius=h / 2, fill=cor)


def desenha(fundo=CREME):
    im = Image.new('RGB', (S, S), fundo)
    d = ImageDraw.Draw(im)
    # símbolo: medidas tiradas da logo (raio externo R, furo 0,54R, centros a 1,0R, folga 0,13R)
    R = 0.2 * S
    mx, my = S / 2, 0.4 * S
    cl = (mx - 0.5 * R, my)  # círculo claro (esquerda, por cima)
    ce = (mx + 0.5 * R, my)  # círculo escuro (direita, por baixo)
    circulo(d, *ce, R, VERDE)
    circulo(d, *ce, 0.56 * R, fundo)
    circulo(d, *cl, R + 0.13 * R, fundo)  # recorte em volta do círculo claro
    circulo(d, *cl, R, VERDE_CLARO)
    circulo(d, *cl, 0.54 * R, fundo)
    # teclas da calculadora: +  −  =
    k, g = 0.15 * S, 0.037 * S
    topo = 0.65 * S
    x0 = S / 2 - (3 * k + 2 * g) / 2
    for i, cor in enumerate([VERDE, VERDE, LARANJA]):
        x = x0 + i * (k + g)
        d.rounded_rectangle([x, topo, x + k, topo + k], radius=0.24 * k, fill=cor)
        cx, cy = x + k / 2, topo + k / 2
        L, T = 0.5 * k, 0.12 * k
        if i == 0:
            barra(d, cx, cy, L, T, BRANCO)
            barra(d, cx, cy, T, L, BRANCO)
        elif i == 1:
            barra(d, cx, cy, L, T, BRANCO)
        else:
            barra(d, cx, cy - 0.11 * k, L, T, BRANCO)
            barra(d, cx, cy + 0.11 * k, L, T, BRANCO)
    return im


def main(pasta):
    os.makedirs(pasta, exist_ok=True)
    base = desenha()
    tamanhos = [('icon-512.png', 512), ('icon-192.png', 192), ('icon-maskable-512.png', 512),
                ('apple-touch-icon.png', 180), ('favicon-32.png', 32)]
    for nome, tam in tamanhos:
        base.resize((tam, tam), Image.LANCZOS).save(os.path.join(pasta, nome), optimize=True)
    print('ícones gerados:', ', '.join(n for n, _ in tamanhos))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
