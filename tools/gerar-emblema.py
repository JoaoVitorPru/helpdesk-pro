#!/usr/bin/env python3
"""Gera favicon, ícones PWA, splash iOS e imagem de e-mail do emblema.

O emblema é o headset cheio do ícone do app (pedido do Jota, 25/12/2026),
nas cores originais do ícone: ladrilho navy, headset branco e
microfone azul #3b82f6 — o azul que virou a cor principal do site
(um tom abaixo no claro, #2563eb, para contraste AA). A mesma geometria (grade 48×48) vive no SVG inline de
`MarcaIcone` (src/componentes.tsx) e em public/icones/emblema.svg — se
mudar um, mude os três e rode este script de novo.

Uso: python3 tools/gerar-emblema.py   (requer Pillow)
"""
from pathlib import Path

from PIL import Image, ImageDraw

RAIZ = Path(__file__).resolve().parent.parent
NAVY = (16, 28, 44, 255)           # ladrilho original #101c2c
BRANCO = (255, 255, 255, 255)      # headset
AZUL_MICROFONE = (59, 130, 246, 255)  # #3b82f6, cor principal do site
FUNDO = (246, 244, 238, 255)       # --fundo #f6f4ee (splash)
SS = 4                             # supersampling


def desenhar_headset(d: ImageDraw.ImageDraw, caixa, headset=BRANCO, microfone=AZUL_MICROFONE):
    """Headset cheio na grade 48×48 mapeada para `caixa` (x0, y0, x1, y1)."""
    x0, y0, x1, y1 = caixa
    u = (x1 - x0) / 48.0

    def p(x, y):
        return (x0 + x * u, y0 + y * u)

    # Arco da tiara + hastes até as almofadas.
    d.arc([p(11, 11), p(37, 37)], start=180, end=360, fill=headset, width=round(5.2 * u))
    for x in (11, 37):
        d.line([p(x, 23), p(x, 27.5)], fill=headset, width=round(5.2 * u))
    # Almofadas.
    for x in (6.5, 35):
        d.rounded_rectangle(
            [p(x, 22.5), p(x + 6.5, 32.5)], radius=min(3.2 * u, 3.25 * u - 1), fill=headset
        )
    # Haste do microfone (Bézier quadrática amostrada) + ponta.
    ini, ctrl, fim = (38.5, 34), (38.2, 41), (31.8, 43.4)
    pontos = []
    for i in range(41):
        t = i / 40
        x = (1 - t) ** 2 * ini[0] + 2 * (1 - t) * t * ctrl[0] + t**2 * fim[0]
        y = (1 - t) ** 2 * ini[1] + 2 * (1 - t) * t * ctrl[1] + t**2 * fim[1]
        pontos.append(p(x, y))
    # Círculos ao longo da curva: a linha com joint do Pillow risca a junção.
    r_haste = 2.2 * u
    for cx, cy in pontos:
        d.ellipse([cx - r_haste, cy - r_haste, cx + r_haste, cy + r_haste], fill=microfone)
    cx, cy = p(30.8, 43.8)
    r = 2.9 * u
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=microfone)


def ladrilho(tamanho, margem=0.04, raio=0.22, fundo_transparente=True):
    """Ladrilho navy arredondado com o headset dentro."""
    n = tamanho * SS
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0) if fundo_transparente else NAVY)
    d = ImageDraw.Draw(img)
    if fundo_transparente:
        d.rounded_rectangle([0, 0, n - 1, n - 1], radius=raio * n, fill=NAVY)
    m = margem * n
    desenhar_headset(d, (m, m, n - m, n - m))
    return img.resize((tamanho, tamanho), Image.LANCZOS)


def splash(largura, altura):
    img = Image.new("RGBA", (largura * SS, altura * SS), FUNDO)
    d = ImageDraw.Draw(img)
    lado = round(min(largura, altura) * 0.34) * SS
    x0 = (largura * SS - lado) // 2
    y0 = (altura * SS - lado) // 2
    d.rounded_rectangle([x0, y0, x0 + lado, y0 + lado], radius=0.22 * lado, fill=NAVY)
    m = 0.04 * lado
    desenhar_headset(d, (x0 + m, y0 + m, x0 + lado - m, y0 + lado - m))
    return img.resize((largura, altura), Image.LANCZOS)


def salvar(img, caminho):
    caminho.parent.mkdir(parents=True, exist_ok=True)
    img.save(caminho)
    print(caminho.relative_to(RAIZ), img.size)


icones = RAIZ / "public" / "icones"
salvar(ladrilho(512), icones / "icone-512.png")
salvar(ladrilho(192), icones / "icone-192.png")
# Maskable: fundo cheio e emblema dentro da zona segura (80% centrais).
salvar(ladrilho(512, margem=0.17, fundo_transparente=False), icones / "icone-maskable-512.png")
salvar(ladrilho(180), icones / "apple-touch-icon.png")
salvar(ladrilho(64), icones / "favicon-64.png")
salvar(ladrilho(32), icones / "favicon-32.png")
# E-mail: exibido a 40px, gerado a 160px para telas retina.
salvar(ladrilho(160), icones / "emblema-email.png")

for nome, (l, a) in {
    "iphone-1179x2556.png": (1179, 2556),
    "iphone-1170x2532.png": (1170, 2532),
    "iphone-750x1334.png": (750, 1334),
    "ipad-1536x2048.png": (1536, 2048),
}.items():
    salvar(splash(l, a), RAIZ / "public" / "splash" / nome)
