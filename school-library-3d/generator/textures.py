"""Every texture in the library, drawn from code. No photographs, no downloads."""
import sys, os, json, math, glob
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(11)


def font(name, size):
    for root in ("/usr/share/fonts", "/usr/local/share/fonts", os.path.expanduser("~/.fonts")):
        hit = glob.glob(f"{root}/**/{name}.*tf", recursive=True)
        if hit:
            return ImageFont.truetype(hit[0], size)
    return ImageFont.truetype("DejaVuSerif.ttf", size)


def noise(h, w, fy, fx, slope=1.0, seed=0):
    """Tileable noise: white noise shaped in frequency space. fy/fx = feature frequency per tile."""
    r = np.random.default_rng(seed)
    f = np.fft.rfft2(r.standard_normal((h, w)))
    ky = np.fft.fftfreq(h)[:, None] * h / fy
    kx = np.fft.rfftfreq(w)[None] * w / fx
    k = np.sqrt(ky**2 + kx**2)
    n = np.fft.irfft2(f * np.exp(-(k**2)) + f * 0.15 * slope / (1 + k**2) , s=(h, w))
    n -= n.mean()
    return n / n.std()


def save(name, a, q=90):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{OUT}/{name}.jpg", quality=q, subsampling=0)


def normal(name, hgt, strength):
    dx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * strength
    dy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * strength
    n = np.stack([-dx, dy, np.ones_like(dx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    save(name, n * 0.5 + 0.5, 92)


def mix(a, b, t):
    return np.asarray(a) * (1 - t[..., None]) + np.asarray(b) * t[..., None]


# ---- oak: growth rings warped by slow noise, plus fine pores. Grain runs along +U
def oak_field(n, seed):
    v = np.linspace(0, 1, n, endpoint=False)[:, None]
    warp = noise(n, n, 3, 1.2, 0.2, seed) * 0.05 + noise(n, n, 9, 2.5, .2, seed + 1) * 0.012
    rings = 0.5 + 0.5 * np.sin(2 * np.pi * (v * 22 + warp * 22))
    rings = rings**2.2
    streak = noise(n, n, 260, 5, 0, seed + 2)
    pores = np.clip(noise(n, n, 420, 16, 0, seed + 3) - 1.25, 0, 1.5) / 1.5
    cloud = noise(n, n, 5, 2, 0.3, seed + 4)
    return rings, streak, pores, cloud


def oak(n, seed, light=(.80, .69, .555), dark=(.61, .485, .355)):
    rings, streak, pores, cloud = oak_field(n, seed)
    t = np.clip(0.30 * rings + 0.07 * streak + 0.09 * cloud + 0.28, 0, 1)
    col = mix(light, dark, t) * (1 - 0.34 * pores)[..., None]
    return col, rings * 0.15 + pores * -1.0


col, h = oak(1024, 3)
save("oak", col)
normal("oak_n", h, 0.22)

# ---- floor: 4 m tile, 25 staggered planks
N = 2048
src, sh = oak(N, 40, (.72, .61, .49), (.51, .41, .315))
floor, fh = np.zeros((N, N, 3)), np.zeros((N, N))
rows = 24
ys = np.linspace(0, N, rows + 1).astype(int)
for r in range(rows):
    a, b = ys[r], ys[r + 1]
    off = int(rng.integers(N))
    for j in range(2):
        x0 = off + j * N // 2
        idx = np.arange(x0, x0 + N // 2) % N
        sy, sx = rng.integers(N, size=2)
        ry = (np.arange(b - a) + sy) % N
        rx = (np.arange(N // 2) + sx) % N
        tone = 1 + rng.normal(0, 0.075)
        warm = np.array([1, 1 + rng.normal(0, .012), 1 + rng.normal(0, .03)])
        piece = src[np.ix_(ry, rx)] * tone * warm
        hh = sh[np.ix_(ry, rx)] * 1.0 + rng.normal(0, .15)
        gap = np.ones((b - a, N // 2))
        gap[0], gap[:, 0] = 0.42, 0.42
        gap[1], gap[:, 1] = 0.8, 0.8
        floor[a:b, idx] = piece * gap[..., None]
        fh[a:b, idx] = hh - (1 - gap) * 5
save("floor", floor, 88)
normal("floor_n", fh, 0.16)

# ---- plaster / fabric / cork
p = noise(512, 512, 40, 40, 1, 60) * .6 + noise(512, 512, 7, 7, 1, 61)
normal("plaster_n", p, 0.09)
save("plaster", np.repeat((0.965 + 0.012 * noise(512, 512, 6, 6, 1, 62))[..., None], 3, 2))
yy, xx = np.mgrid[0:512, 0:512] / 512 * 2 * np.pi
weave = np.where((np.floor(xx / np.pi * 32) + np.floor(yy / np.pi * 32)) % 2 == 0, np.abs(np.sin(xx * 32)), np.abs(np.sin(yy * 32)))
fz = noise(512, 512, 120, 120, 0, 63)
save("fabric", np.repeat((0.80 + 0.13 * weave + 0.045 * fz)[..., None], 3, 2))
normal("fabric_n", weave + .15 * fz, 0.5)

# ---- book spines: 128 designs, 64 x 512 px each, 32 columns x 4 rows
BOOKS = """Pride and Prejudice|Austen;Emma|Austen;Persuasion|Austen;Jane Eyre|C. Brontë;Wuthering Heights|E. Brontë;Great Expectations|Dickens;Oliver Twist|Dickens;Bleak House|Dickens;David Copperfield|Dickens;Middlemarch|George Eliot;Frankenstein|Shelley;Dracula|Stoker;Treasure Island|Stevenson;Kidnapped|Stevenson;The Time Machine|H. G. Wells;The Invisible Man|H. G. Wells;The War of the Worlds|H. G. Wells;Moby-Dick|Melville;Walden|Thoreau;Little Women|Alcott;The Jungle Book|Kipling;Kim|Kipling;Peter Pan|Barrie;The Secret Garden|Burnett;A Little Princess|Burnett;Black Beauty|Sewell;Heidi|Spyri;Anne of Green Gables|Montgomery;The Railway Children|Nesbit;Five Children and It|Nesbit;The Wind in the Willows|Grahame;Alice in Wonderland|Carroll;Through the Looking-Glass|Carroll;Around the World in 80 Days|Verne;Twenty Thousand Leagues|Verne;Journey to the Centre|Verne;The Odyssey|Homer;The Iliad|Homer;The Aeneid|Virgil;Metamorphoses|Ovid;Hamlet|Shakespeare;Macbeth|Shakespeare;The Tempest|Shakespeare;Twelfth Night|Shakespeare;King Lear|Shakespeare;Sonnets|Shakespeare;Don Quixote|Cervantes;Candide|Voltaire;Les Misérables|Hugo;The Three Musketeers|Dumas;War and Peace|Tolstoy;Anna Karenina|Tolstoy;Fathers and Sons|Turgenev;The Idiot|Dostoevsky;Tom Sawyer|Twain;Huckleberry Finn|Twain;The Call of the Wild|London;White Fang|London;Sherlock Holmes|Conan Doyle;The Lost World|Conan Doyle;The Moonstone|Collins;The Woman in White|Collins;Leaves of Grass|Whitman;Poems|Dickinson;Poems|Keats;Songs of Innocence|Blake;Paradise Lost|Milton;The Canterbury Tales|Chaucer;Beowulf|Anon.;Aesop's Fables|Aesop;Grimm's Fairy Tales|Grimm;Fairy Tales|Andersen;Arabian Nights|Lane;Gulliver's Travels|Swift;Robinson Crusoe|Defoe;The Prince|Machiavelli;The Republic|Plato;Meditations|Marcus Aurelius;Elements|Euclid;Opticks|Newton;Origin of Species|Darwin;Voyage of the Beagle|Darwin;Micrographia|Hooke;Relativity|Einstein;Flatland|Abbott;Ivanhoe|Scott;Rob Roy|Scott;Silas Marner|George Eliot;Cranford|Gaskell;North and South|Gaskell;Vanity Fair|Thackeray;Lorna Doone|Blackmore""".split(";")
REF = ["World Atlas", "Biology", "Chemistry", "Physics", "Algebra", "Geometry", "Astronomy", "Oceans", "Rainforests", "Volcanoes", "Ancient Egypt", "Ancient Greece", "The Romans", "Dinosaurs", "Birds", "Insects", "Trees", "The Human Body", "Music", "Architecture", "Drawing", "Painting", "French Dictionary", "Spanish Dictionary", "English Dictionary", "Encyclopedia A–C", "Encyclopedia D–F", "Encyclopedia G–K", "Encyclopedia L–P", "Encyclopedia Q–S", "Encyclopedia T–Z", "Geology", "Weather", "Machines", "Electricity", "Computing", "Statistics", "Economics", "Philosophy", "Mythology"]
titles = [b.split("|") for b in BOOKS] + [[t, ""] for t in REF]
rng.shuffle(titles)
titles = titles[:128]
PAL = [(28, 45, 66), (120, 32, 30), (24, 66, 52), (196, 148, 52), (225, 215, 194), (58, 40, 34), (66, 98, 122), (180, 84, 44), (90, 104, 68), (40, 40, 44), (205, 196, 180), (138, 62, 72), (46, 88, 96), (222, 186, 120), (84, 62, 100), (238, 234, 224), (160, 40, 36), (32, 78, 110), (206, 108, 60), (118, 132, 120)]
FONTS = ["Caladea-Bold", "Caladea-Regular", "Carlito-Bold", "DejaVuSerif-Bold", "FreeSerifBold", "Inter-SemiBold", "InterDisplay-Medium", "FreeSans", "FreeSerifItalic", "Inter-ExtraBold"]
sheet = Image.new("RGB", (2048, 2048))
for i, (t, au) in enumerate(titles):
    c = PAL[int(rng.integers(len(PAL)))]
    lum = sum(c) / 3
    ink = (238, 220, 170) if lum < 120 else (40, 34, 32)
    if rng.random() < .3 and lum < 120:
        ink = (240, 238, 232)
    W, H, S = 128, 1024, 2
    im = Image.new("RGB", (H, W), c)          # drawn sideways, then rotated
    d = ImageDraw.Draw(im)
    style = int(rng.integers(5))
    c2 = PAL[int(rng.integers(len(PAL)))]
    if style == 0:
        for x in (50, 62, 800, 812):
            d.rectangle([x, 0, x + 4, W], fill=ink)
    elif style == 1:
        d.rectangle([0, 0, 130, W], fill=c2)
    elif style == 2:
        d.rectangle([40, 0, 46, W], fill=ink)
    elif style == 3:
        d.rectangle([700, 0, 830, W], fill=c2)
    size = int(rng.integers(50, 76))
    fn = FONTS[int(rng.integers(len(FONTS)))]
    while font(fn, size).getlength(t) > 540:
        size -= 2
    d.text((150, W // 2), t, font=font(fn, size), fill=ink, anchor="lm")
    if au and font(fn, 34).getlength(au) < 125 and style != 3:
        d.text((795, W // 2), au, font=font(fn, 32), fill=ink, anchor="rm")
    # the call-number sticker every school library puts on
    if rng.random() < .82:
        d.rectangle([862, 10, 975, W - 10], fill=(244, 242, 235))
        lab = Image.new("RGB", (W - 20, 113), (244, 242, 235))
        ld = ImageDraw.Draw(lab)
        ld.text((54, 32), "F" if au else str(int(rng.integers(100, 999))), font=font("Carlito-Bold", 42), fill=(30, 30, 30), anchor="mm")
        ld.text((54, 78), (au or t)[:3].upper(), font=font("Carlito-Bold", 42), fill=(30, 30, 30), anchor="mm")
        im.paste(lab.rotate(90, expand=True), (862, 10))
    a = np.asarray(im).astype(float) / 255
    a *= (1 + .035 * noise(W, H, 60, 60, 1, 100 + i))[..., None]
    a[:, :10] *= 0.86
    a[:, -10:] *= 0.86
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).rotate(-90, expand=True).resize((64, 512), Image.LANCZOS)
    sheet.paste(im, (i % 32 * 64, i // 32 * 512))
sheet.save(f"{OUT}/spines.jpg", quality=90, subsampling=0)

# ---- printed things, packed into one 2048 sheet
prints = {}
GREEN, CREAM, INK, OCHRE, BRICK = (30, 62, 52), (240, 233, 217), (32, 34, 38), (214, 158, 58), (176, 74, 46)


def new(name, w, h, bg):
    im = Image.new("RGB", (w, h), bg)
    prints[name] = im
    return im, ImageDraw.Draw(im)


im, d = new("quote", 2048, 100, GREEN)
d.text((1024, 48), "I have always imagined that Paradise will be a kind of library.   Jorge Luis Borges", font=font("Caladea-Italic", 54), fill=CREAM, anchor="mm")
SIGNS = [("000", "Knowledge"), ("300", "Society"), ("500", "Science"), ("700", "Arts"), ("800", "Literature"), ("900", "History")]
for i, (n, t) in enumerate(SIGNS):
    im, d = new(f"sign{i}", 220, 300, GREEN)
    d.text((22, 60), n, font=font("InterDisplay-Bold", 86), fill=CREAM, anchor="lm")
    d.rectangle([22, 122, 198, 126], fill=OCHRE)
    d.text((22, 168), t, font=font("InterDisplay-Medium", 38), fill=CREAM, anchor="lm")
    d.text((22, 262), f"Row {i + 1}", font=font("Inter-Regular", 24), fill=(190, 200, 188), anchor="lm")

# poster: solar system
im, d = new("p_solar", 440, 600, (22, 32, 54))
for _ in range(240):
    x, y = rng.integers(440), rng.integers(600)
    d.point((x, y), fill=(200, 205, 220))
cx, cy = 220, 640
for k, (r, s, c) in enumerate([(130, 7, (190, 180, 170)), (180, 11, (226, 188, 120)), (232, 12, (90, 150, 200)), (282, 9, (196, 90, 60)), (360, 34, (214, 170, 130)), (450, 27, (226, 200, 150)), (525, 18, (150, 206, 214)), (585, 17, (80, 110, 200))]):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(84, 98, 130), width=2)
    an = -1.57 + [0.55, -.5, .2, -.32, .36, -.22, .12, -.3][k]
    x, y = cx + r * math.cos(an), cy + r * math.sin(an)
    if k == 5:
        d.ellipse([x - 48, y - 9, x + 48, y + 9], outline=(230, 214, 170), width=4)
    d.ellipse([x - s, y - s, x + s, y + s], fill=c)
d.ellipse([cx - 90, cy - 90, cx + 90, cy + 90], fill=(238, 178, 70))
# poster: fern
im, d = new("p_fern", 440, 600, CREAM)
for i in range(26):
    t = i / 26
    x, y = 220 + 34 * math.sin(t * 2.2), 540 - t * 470
    L = 160 * math.sin(math.pi * (0.16 + 0.82 * t)) ** .9
    for sgn in (-1, 1):
        ex, ey = x + sgn * L, y - 46 * (1 - t * .5)
        d.polygon([(x, y), (x + sgn * L * .5, y - 40 * (1 - t * .4)), (ex, ey), (x + sgn * L * .55, y - 10)], fill=(52 + i * 2, 96 + i, 66))
d.line([(220 + 34 * math.sin(i / 40 * 2.2), 560 - i / 40 * 490) for i in range(41)], fill=(40, 70, 50), width=5)
# poster: moon phases
im, d = new("p_moon", 440, 600, OCHRE)
for i in range(12):
    x, y, r = 85 + (i % 3) * 135, 95 + (i // 3) * 135, 50
    yy, xx = np.mgrid[0:101, 0:101] / 50 - 1
    disc = xx**2 + yy**2 <= 1
    ph = i / 12 * 2
    e = np.sqrt(np.clip(1 - yy**2, 0, 1))
    lit = xx > e * math.cos(ph * math.pi) if ph <= 1 else xx < -e * math.cos(ph * math.pi)
    a = np.where((lit & disc)[..., None], (246, 238, 216), (44, 48, 60)).astype(np.uint8)
    im.paste(Image.fromarray(a), (x - 50, y - 50), Image.fromarray((disc * 255).astype(np.uint8)))
# clock dial
im, d = new("clock", 400, 400, (244, 241, 232))
for k in range(60):
    a = k / 60 * 2 * math.pi
    r0 = 150 if k % 5 == 0 else 172
    d.line([200 + r0 * math.sin(a), 200 - r0 * math.cos(a), 200 + 184 * math.sin(a), 200 - 184 * math.cos(a)], fill=INK, width=10 if k % 5 == 0 else 3)
# open page
im, d = new("page", 300, 420, (246, 241, 228))
y = 40
d.text((36, y), "Chapter One", font=font("Caladea-Bold", 24), fill=(60, 56, 52), anchor="lm")
for k in range(24):
    y = 74 + k * 13.5
    d.line([36, y, 264 - (90 if k % 7 == 6 else rng.integers(10)), y], fill=(138, 132, 124), width=3)
# screen
im, d = new("screen", 480, 300, (238, 240, 238))
d.rectangle([0, 0, 480, 44], fill=GREEN)
d.text((18, 22), "Library catalogue", font=font("Inter-SemiBold", 20), fill=CREAM, anchor="lm")
d.rounded_rectangle([18, 60, 462, 92], 8, fill=(255, 255, 255), outline=(190, 194, 190))
d.text((32, 76), "Search by title, author or subject", font=font("Inter-Regular", 15), fill=(120, 124, 122), anchor="lm")
for k in range(6):
    x = 18 + k * 75
    d.rectangle([x, 112, x + 64, 206], fill=PAL[k * 3 % 20])
    d.rectangle([x, 216, x + 52, 222], fill=(110, 116, 114))
    d.rectangle([x, 230, x + 38, 235], fill=(180, 184, 182))
# cork board with pinned notices
im, d = new("cork", 1000, 420, (190, 146, 98))
a = np.asarray(im).astype(float) + 14 * noise(420, 1000, 100, 240, 1, 90)[..., None]
im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
prints["cork"] = im
d = ImageDraw.Draw(im)
NOTES = [("Book club", "Thursday, lunchtime", BRICK), ("Quiet please", "Study floor upstairs", GREEN), ("New arrivals", "See the front desk", (52, 92, 128)), ("Chess club", "Mondays after school", INK), ("Homework help", "Every day until 5", (110, 70, 110)), ("Poetry slam", "Sign up with staff", (190, 120, 30))]
for k, (t, s, c) in enumerate(NOTES):
    x, y = 28 + (k % 3) * 326, 24 + (k // 3) * 196
    w, h = 290, 172
    n = Image.new("RGB", (w, h), (248, 244, 234))
    nd = ImageDraw.Draw(n)
    nd.rectangle([0, 0, w, 58], fill=c)
    nd.text((16, 30), t, font=font("InterDisplay-Bold", 32), fill=(250, 246, 236), anchor="lm")
    nd.text((16, 86), s, font=font("Inter-Medium", 21), fill=INK, anchor="lm")
    for q in range(3):
        nd.rectangle([16, 112 + q * 16, 250 - q * 40, 117 + q * 16], fill=(190, 186, 176))
    d.rectangle([x + 5, y + 6, x + w + 5, y + h + 6], fill=(120, 88, 56))
    im.paste(n, (x, y))
    d.ellipse([x + w / 2 - 8, y - 2, x + w / 2 + 8, y + 14], fill=(200, 50, 40))
# exit sign
im, d = new("exit", 260, 100, (22, 122, 74))
d.text((130, 50), "EXIT", font=font("InterDisplay-Bold", 66), fill=(244, 250, 244), anchor="mm")
# globe map, coastlines as coarse lon/lat polygons
im, d = new("globe", 1024, 512, (92, 142, 164))
LAND = {
 "na": [(-168, 66), (-140, 70), (-95, 72), (-80, 68), (-94, 58), (-80, 52), (-78, 62), (-64, 60), (-56, 52), (-66, 45), (-76, 36), (-81, 26), (-90, 30), (-97, 26), (-95, 18), (-87, 21), (-83, 10), (-78, 8), (-92, 14), (-105, 20), (-112, 30), (-124, 40), (-130, 54), (-150, 60), (-164, 56)],
 "gl": [(-55, 60), (-44, 60), (-22, 70), (-20, 82), (-60, 82), (-68, 76)],
 "sa": [(-78, 8), (-62, 10), (-50, 0), (-35, -7), (-40, -22), (-56, -36), (-66, -46), (-69, -54), (-74, -48), (-71, -20), (-81, -5)],
 "af": [(-16, 14), (-16, 26), (-6, 35), (10, 37), (32, 31), (43, 12), (51, 11), (40, -8), (35, -24), (27, -34), (18, -34), (12, -16), (9, 4), (-8, 5)],
 "eu": [(-9, 37), (-9, 43), (-1, 44), (-4, 48), (8, 54), (8, 58), (5, 62), (24, 71), (45, 67), (70, 73), (105, 78), (140, 73), (180, 69), (178, 62), (162, 56), (156, 51), (150, 60), (136, 54), (140, 46), (127, 38), (121, 38), (122, 30), (108, 20), (109, 11), (103, 2), (98, 9), (97, 17), (90, 22), (80, 15), (77, 8), (72, 20), (60, 25), (48, 30), (56, 24), (52, 16), (43, 13), (35, 28), (36, 36), (27, 37), (22, 37), (14, 45), (18, 40), (12, 42), (4, 43)],
 "uk": [(-5, 50), (1, 51), (-2, 57), (-6, 58)], "jp": [(131, 32), (140, 35), (143, 43), (138, 37)],
 "au": [(114, -22), (131, -12), (137, -15), (142, -11), (153, -27), (149, -38), (138, -35), (116, -35)],
 "mg": [(44, -24), (49, -13), (47, -25)], "id": [(96, 5), (106, -6), (116, -9), (118, 4), (108, 1)], "ng": [(131, -1), (150, -8), (138, -8)], "nz": [(167, -46), (174, -36), (178, -38)],
 "an": [(-180, -72), (-60, -66), (60, -67), (180, -70), (180, -90), (-180, -90)]}
for k, poly in enumerate(LAND.values()):
    d.polygon([((lo + 180) / 360 * 1024, (90 - la) / 180 * 512) for lo, la in poly], fill=[(222, 196, 130), (232, 236, 232), (170, 186, 116), (214, 150, 92), (196, 200, 136)][k % 5], outline=(120, 104, 78))
for k in range(0, 1024, 85):
    d.line([k, 0, k, 512], fill=(120, 160, 176))
for k in range(0, 512, 85):
    d.line([0, k, 1024, k], fill=(120, 160, 176))
im, d = new("white", 32, 32, (255, 255, 255))

atlas, rects = Image.new("RGB", (2048, 2048), (128, 128, 128)), {}
x = y = rowh = 0
for name, im in sorted(prints.items(), key=lambda kv: -kv[1].height if kv[0] != "quote" else -9999):
    w, h = im.size
    if x + w > 2048:
        x, y, rowh = 0, y + rowh + 4, 0
    atlas.paste(im, (x, y))
    rects[name] = [(x + .5) / 2048, 1 - (y + h - .5) / 2048, (x + w - .5) / 2048, 1 - (y + .5) / 2048]
    x, rowh = x + w + 4, max(rowh, h)
assert y + rowh <= 2048
atlas.save(f"{OUT}/prints.jpg", quality=92, subsampling=0)
json.dump(rects, open(f"{OUT}/prints.json", "w"))

# ---- sky, equirectangular, linear float
H, W = 512, 1024
el = np.linspace(math.pi / 2, -math.pi / 2, H)[:, None]
s = np.clip(np.sin(el), 0, 1)
sky = mix((.92, .95, 1.0), (.26, .48, .92), np.broadcast_to(s**.55, (H, W)))
c = noise(H, W, 14, 14, 1.5, 200) + .6 * noise(H, W, 40, 44, 1, 201)
c = np.clip((c - .35) * .7, 0, 1) * np.clip(np.sin(el) * 5, 0, 1)
sky = mix((0, 0, 0), (1.25, 1.22, 1.18), c) + sky * (1 - c)[..., None]
sky[el[:, 0] < 0] = (.24, .27, .17)
np.save(f"{OUT}/sky.npy", sky.astype(np.float32))
