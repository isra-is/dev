from PIL import Image

frame = Image.open(r"C:\dev\ffmpeg-portable\frames\full_t60_face.png").convert("RGBA")
av = Image.open(r"C:\dev\ffmpeg-portable\avatar_circle.png").convert("RGBA")

# video: 516x1032. Camera circle measured on frame: x 113-340, y 170-400
# => center (226.5, 285), diameter ~227
size = 228
av_s = av.resize((size, size), Image.LANCZOS)

out = frame.copy()
out.alpha_composite(av_s, (int(226.5 - size / 2), int(285 - size / 2)))
out.convert("RGB").save(r"C:\dev\ffmpeg-portable\test_overlay.png")
print("overlay test written", frame.size)
