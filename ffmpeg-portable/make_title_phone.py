from PIL import Image, ImageDraw, ImageFont
import os

OUT = r"C:\dev\ffmpeg-portable"
W, H = 516, 1032
tc = Image.new("RGB", (W, H), (255, 253, 248))
td = ImageDraw.Draw(tc)

def get_font(size, bold=True):
    cands = [
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
    ]
    for c in cands:
        if os.path.exists(c):
            try: return ImageFont.truetype(c, size)
            except: pass
    return ImageFont.load_default()

# decorative circles
for (dx, dy, r, col) in [(80, 130, 70, (235, 242, 255)), (450, 200, 110, (232, 248, 240)),
                         (100, 900, 95, (255, 240, 223)), (430, 860, 65, (235, 242, 255))]:
    td.ellipse([dx - r, dy - r, dx + r, dy + r], fill=col)

avc = Image.open(os.path.join(OUT, "avatar_circle.png")).resize((220, 220), Image.LANCZOS)
tc.paste(avc, (W // 2 - 110, 100), avc)

def center_text(y, text, font, fill):
    w = td.textbbox((0, 0), text, font=font)[2]
    td.text(((W - w) // 2, y), text, font=font, fill=fill)

center_text(360, "SecureVote", get_font(58, True), (23, 105, 232))
center_text(440, "How to vote — demo", get_font(34, True), (16, 42, 67))
center_text(545, "Login  •  Face check", get_font(25, False), (98, 115, 152))
center_text(585, "Choose  •  Review  •  Cast", get_font(25, False), (98, 115, 152))
center_text(640, "Voice guided in 7 languages", get_font(22, False), (98, 115, 152))
center_text(930, "Academic prototype", get_font(18, False), (150, 160, 175))
center_text(958, "Not affiliated with the Election Commission of India", get_font(16, False), (150, 160, 175))

tc.save(os.path.join(OUT, "title_phone.png"))
print("title_phone.png written")
