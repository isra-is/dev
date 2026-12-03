from PIL import Image, ImageDraw, ImageOps
import os

OUT = r"C:\dev\ffmpeg-portable"

# circular avatar badge: avatar on soft blue background + white ring
S = 512
av = Image.open(os.path.join(OUT, "avatar.png")).convert("RGBA")

bg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(bg)
d.ellipse([0, 0, S, S], fill=(214, 230, 252, 255))  # soft blue circle bg

# paste avatar scaled to fill circle (zoom in a bit so head fills nicely)
z = 1.15
aw = int(S * z)
avz = av.resize((aw, aw), Image.LANCZOS)
bg.alpha_composite(avz, ((S - aw) // 2, (S - aw) // 2 - 20))

# circular mask
mask = Image.new("L", (S, S), 0)
md = ImageDraw.Draw(mask)
md.ellipse([0, 0, S, S], fill=255)
bg.putalpha(mask)

# white ring border
ring = Image.new("RGBA", (S, S), (0, 0, 0, 0))
rd = ImageDraw.Draw(ring)
rd.ellipse([6, 6, S - 6, S - 6], outline=(255, 255, 255, 255), width=18)
ring.putalpha(Image.composite(ring.split()[3], Image.new("L", (S, S), 0), mask))
bg.alpha_composite(ring)

bg.save(os.path.join(OUT, "avatar_circle.png"))
print("avatar_circle.png written")

# regenerate title card embedding fixed avatar
TC_W, TC_H = 1182, 1034
tc = Image.new("RGB", (TC_W, TC_H), (255, 253, 248))
td = ImageDraw.Draw(tc)

def get_font(size, bold=True):
    from PIL import ImageFont
    cands = [
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
    ]
    for c in cands:
        if os.path.exists(c):
            try: return ImageFont.truetype(c, size)
            except: pass
    return ImageFont.load_default()

for (dx, dy, r, col) in [(120, 160, 90, (235, 242, 255)), (1020, 220, 140, (232, 248, 240)), (180, 870, 120, (255, 240, 223)), (1030, 820, 80, (235, 242, 255))]:
    td.ellipse([dx - r, dy - r, dx + r, dy + r], fill=col)

avc = Image.open(os.path.join(OUT, "avatar_circle.png")).resize((300, 300), Image.LANCZOS)
tc.paste(avc, (TC_W // 2 - 150, 80), avc)

def center_text(y, text, font, fill):
    from PIL import ImageFont
    w = td.textbbox((0, 0), text, font=font)[2]
    td.text(((TC_W - w) // 2, y), text, font=font, fill=fill)

center_text(430, "SecureVote", get_font(76, True), (23, 105, 232))
center_text(540, "How to vote — demo", get_font(42, True), (16, 42, 67))
center_text(650, "Login  •  Face check  •  Choose candidate", get_font(30, False), (98, 115, 152))
center_text(700, "Review vote  •  Blockchain receipt", get_font(30, False), (98, 115, 152))
center_text(870, "Academic prototype — not affiliated with the Election Commission of India", get_font(22, False), (150, 160, 175))

tc.save(os.path.join(OUT, "title_card.png"))
print("title_card.png rewritten")
