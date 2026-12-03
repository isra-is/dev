from PIL import Image, ImageDraw
import os

OUT = r"C:\dev\ffmpeg-portable"

SS = 4
W = H = 512 * SS
img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

cx = W // 2
head_cy = H // 2 - 40 * SS   # head center higher; shoulders at bottom

skin = (255, 224, 196, 255)
skin_shade = (240, 200, 170, 255)
hair_main = (86, 60, 42, 255)
hair_shine = (160, 120, 85, 255)
eye_iris = (52, 92, 168, 255)
eye_iris2 = (92, 140, 220, 255)
white = (255, 255, 255, 255)
blush = (255, 150, 140, 130)
mouth = (214, 96, 88, 255)
shirt = (90, 130, 220, 255)

def ell(x1, y1, x2, y2, fill):
    d.ellipse([x1, y1, x2, y2], fill=fill)

# ===== 1. neck + shoulders (bottom-most of the body) =====
ell(cx - 42 * SS, head_cy + 150 * SS, cx + 42 * SS, head_cy + 235 * SS, skin_shade)
d.rounded_rectangle([cx - 205 * SS, head_cy + 205 * SS, cx + 205 * SS, H], radius=95 * SS, fill=shirt)
d.polygon([(cx - 60 * SS, head_cy + 190 * SS), (cx + 60 * SS, head_cy + 190 * SS), (cx + 115 * SS, head_cy + 235 * SS), (cx - 115 * SS, head_cy + 235 * SS)], fill=shirt)

# ===== 2. BACK hair silhouette (behind everything) =====
# big rounded mass slightly larger than head
d.rounded_rectangle([cx - 185 * SS, head_cy - 265 * SS, cx + 185 * SS, head_cy + 120 * SS], radius=140 * SS, fill=hair_main)
# long side tails down past the chin (long bob)
d.rounded_rectangle([cx - 190 * SS, head_cy - 60 * SS, cx - 115 * SS, head_cy + 230 * SS], radius=40 * SS, fill=hair_main)
d.rounded_rectangle([cx + 115 * SS, head_cy - 60 * SS, cx + 190 * SS, head_cy + 230 * SS], radius=40 * SS, fill=hair_main)

# ===== 3. FACE on top of back hair =====
fx1, fy1, fx2, fy2 = cx - 148 * SS, head_cy - 190 * SS, cx + 148 * SS, head_cy + 170 * SS
ell(fx1, fy1, fx2, fy2, skin)
# chin taper: overlay slightly narrower lower ellipse to soften jaw
ell(cx - 118 * SS, head_cy + 40 * SS, cx + 118 * SS, head_cy + 170 * SS, skin)
# ears
ell(cx - 166 * SS, head_cy - 20 * SS, cx - 128 * SS, head_cy + 50 * SS, skin)
ell(cx + 128 * SS, head_cy - 20 * SS, cx + 166 * SS, head_cy + 50 * SS, skin)

# ===== 4. FRINGE: only the top of the forehead =====
# fringe covers roughly from top of head down to just above the brows
ell(cx - 160 * SS, head_cy - 250 * SS, cx + 160 * SS, head_cy - 15 * SS, hair_main)
# scalloped fringe edge (5 bumps ending above eyebrows)
for i in range(5):
    x0 = cx + (i - 2) * 62 * SS - 34 * SS
    ell(x0, head_cy - 95 * SS, x0 + 70 * SS, head_cy - 15 * SS, hair_main)
# thin jagged strands framing the sides of the forehead
d.polygon([(cx - 160 * SS, head_cy - 120 * SS), (cx - 118 * SS, head_cy - 95 * SS), (cx - 152 * SS, head_cy + 40 * SS)], fill=hair_main)
d.polygon([(cx + 160 * SS, head_cy - 120 * SS), (cx + 118 * SS, head_cy - 95 * SS), (cx + 152 * SS, head_cy + 40 * SS)], fill=hair_main)
# shine arcs on fringe
d.arc([cx - 140 * SS, head_cy - 240 * SS, cx + 60 * SS, head_cy - 80 * SS], start=205, end=290, fill=hair_shine, width=9 * SS)
d.arc([cx + 70 * SS, head_cy - 235 * SS, cx + 160 * SS, head_cy - 110 * SS], start=215, end=285, fill=hair_shine, width=6 * SS)

# ===== 5. facial features =====
for sx in (-1, 1):
    ex = cx + sx * 76 * SS
    ey = head_cy + 42 * SS
    d.ellipse([ex - 50 * SS, ey - 33 * SS, ex + 50 * SS, ey + 33 * SS], fill=white)
    ell(ex - 38 * SS, ey - 29 * SS, ex + 38 * SS, ey + 29 * SS, eye_iris)
    ell(ex - 24 * SS, ey - 17 * SS, ex + 24 * SS, ey + 23 * SS, eye_iris2)
    ell(ex - 13 * SS, ey - 9 * SS, ex + 13 * SS, ey + 13 * SS, (20, 30, 60, 255))
    ell(ex - 28 * SS, ey - 22 * SS, ex - 8 * SS, ey - 4 * SS, white)
    ell(ex + 5 * SS, ey + 5 * SS, ex + 18 * SS, ey + 16 * SS, (255, 255, 255, 200))
    d.arc([ex - 54 * SS, ey - 38 * SS, ex + 54 * SS, ey + 28 * SS], start=190, end=350, fill=(40, 30, 25, 255), width=11 * SS)
    d.arc([ex - 46 * SS, ey - 82 * SS, ex + 46 * SS, ey - 22 * SS], start=200, end=340, fill=(70, 50, 35, 255), width=7 * SS)

# nose
d.line([(cx, head_cy + 88 * SS), (cx + 7 * SS, head_cy + 95 * SS)], fill=skin_shade, width=5 * SS)
# blush
ell(cx - 116 * SS, head_cy + 85 * SS, cx - 68 * SS, head_cy + 113 * SS, blush)
ell(cx + 68 * SS, head_cy + 85 * SS, cx + 116 * SS, head_cy + 113 * SS, blush)
# smile
d.arc([cx - 32 * SS, head_cy + 95 * SS, cx + 32 * SS, head_cy + 135 * SS], start=20, end=160, fill=mouth, width=7 * SS)

img = img.resize((512, 512), Image.LANCZOS)
img.save(os.path.join(OUT, "avatar.png"))
print("avatar rewritten")
