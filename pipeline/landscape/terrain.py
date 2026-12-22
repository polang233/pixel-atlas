"""Paint a one-pixel-per-cell basemap from geography and regional biomes."""

import numpy as np
from PIL import Image
from scipy import interpolate, ndimage

from geography import noise
from world import REGIONS


def mix(a, b, amount):
    return a + (b - a) * amount[..., None]


def palette(hexes):
    return np.array([tuple(bytes.fromhex(color)) for color in hexes.split()], dtype=np.float32)


def paint(regions, anchors):
    rng = np.random.default_rng(72913)
    shape = regions.shape
    land = regions != 255
    shore = ndimage.distance_transform_edt(land).astype(np.float32)
    broad = noise(shape, 192, rng)
    folds = noise(shape, 67, rng)
    patches = noise(shape, 24, rng)
    detail = noise(shape, 8, rng)
    ripple = noise(shape, 3, rng)
    y, x = np.indices(shape, dtype=np.int32)
    height = 0.55 + broad * 0.39 + folds * 0.20 + patches * 0.09 + detail * 0.045
    height -= 0.19 * np.exp(-shore / 58)
    elevation = np.clip(height * 8, 0, 7.99).astype(np.uint8)
    west = height - np.roll(height, 4, axis=1)
    north = height - np.roll(height, 4, axis=0)
    exposure = np.clip(np.rint((west + north) * 120) * 1.2, -12, 12)
    rgba = np.zeros((*shape, 4), dtype=np.uint8)
    coast_palettes = {
        "reef": "283c45 477e78 75a39a b0b99b",
        "marsh": "34444d 466a69 6d8175 9a9781",
        "ridge": "363e4f 4e6875 74898d a1a39a",
        "works": "313c46 455c65 698184 98a194",
        "city": "343b50 4d6675 7c9398 a8a9a0",
        "badlands": "483b4a 66535a 978578 bc9b7c",
    }
    default_coast = "3e4a4c 5b786f 8c9c84 b9aa86"
    for rid, (region, (ax, ay)) in enumerate(zip(REGIONS, anchors)):
        at = regions == rid
        low, mid, high, feature, dark = palette(region.colors)
        steps = np.vstack((
            np.linspace(low, mid, 5)[:-1],
            np.linspace(mid, high, 4),
        ))
        h, f, p, d = height[at], folds[at], patches[at], detail[at]
        px, py = x[at], y[at]
        color = steps[elevation[at]]
        color += exposure[at, None]
        light = np.clip(np.floor((p + d * 0.75) * 6), -5, 5)
        color += light[:, None] * 1.35
        color = biome_color(region.biome, color, h, f, p, d, px, py, ax, ay, feature, dark)
        beach = palette(coast_palettes.get(region.biome, default_coast))
        edge = shore[at]
        tidal = edge + (p * 3 + d * 1.8) * np.clip(edge - 1, 0, 1)
        shelf = 6 + 5 * np.clip(0.5 + f, 0, 1)
        surf = np.select([tidal < 1.45, tidal < 3.4, tidal < 5.1], [0, 1, 2], default=3)
        coast = beach[surf] + (np.rint(d * 4) + np.rint(ripple[at] * 3))[:, None]
        amount = np.clip((shelf + 2 - tidal) / 4, 0, 1)
        color = mix(color, coast, np.rint(amount * 4) / 4)
        rgba[at, :3] = np.clip(color, 0, 255).astype(np.uint8)
    soften_borders(rgba, regions, land)
    paint_routes(rgba, shore, ripple)
    decorate(rgba, regions, shore, height, patches, anchors, rng)
    rgba[land, 3] = 255
    return Image.fromarray(rgba)


def biome_color(biome, color, h, f, p, d, x, y, ax, ay, feature, dark):
    if biome in ("ridge", "badlands"):
        spine = np.abs(f + 0.06 + p * 0.22)
        ravine = (h > 0.34) & (spine < 0.12)
        ledges = (np.mod(h * (19 if biome == "badlands" else 15), 1) < 0.12) & (h > 0.38)
        color = mix(color, dark, np.where(ravine | ledges, 0.22, 0))
        peak = (h > (0.65 if biome == "ridge" else 0.70)) & (d + f > -0.18)
        return mix(color, feature, np.where(peak, np.floor(np.clip((h - 0.54) * 2.2, 0, 0.66) * 8) / 8, 0))
    if biome in ("forest", "orchard"):
        canopy = p + 0.63 * f > -0.13 + d * 0.10
        furrows = ((x + y // 3) % 8 == 0) & (p > 0.32) & (biome == "orchard")
        color = mix(color, dark, np.where(canopy, 0.20, 0))
        return mix(color, feature, np.where(furrows, 0.19, 0))
    if biome in ("fields", "city", "works", "walls"):
        # Rotate the local plots without breaking the pixel grid.
        side = 34 if biome in ("city", "works") else 49
        gx = (x - ax + (y - ay) // 5) % side
        gy = (y - ay - (x - ax) // 5) % (side * 3 // 4)
        plot = (p + f * 0.35 > 0.22) & (h > 0.31)
        edge = plot & ((gx <= 1) | (gy <= 1))
        inside = plot & (gx > 4) & (gy > 4)
        color = mix(color, dark, np.where(edge, 0.33, 0))
        color = mix(color, feature, np.where(inside, 0.12, 0))
        lines = inside & ((x + y // 5) % (5 if biome == "fields" else 9) < 2)
        return mix(color, feature, np.where(lines, 0.14, 0))
    if biome in ("marsh", "reef"):
        pool = h + p * 0.12 < (0.47 if biome == "marsh" else 0.54)
        streak = pool & ((y + (d * 6).astype(int)) % 7 == 0)
        color = mix(color, dark, np.where(pool, 0.30, 0))
        return mix(color, feature, np.where(streak, 0.16, 0))
    fleck = (p > 0.25) & (f > -0.12)
    return mix(color, feature, np.where(fleck, 0.10, 0))


def soften_borders(rgba, regions, land):
    # Sample across jagged borders and quantize the blend into small steps.
    # Coast pixels keep their painted tidal bands.
    rgb = rgba[..., :3]
    boundary = (regions != np.roll(regions, 1, axis=0)) | (regions != np.roll(regions, 1, axis=1))
    boundary &= land & np.roll(land, 1, axis=0) & np.roll(land, 1, axis=1)
    band = ndimage.maximum_filter(boundary, size=15) & land
    band &= ndimage.minimum_filter(land, size=13)
    if not band.any():
        return
    y, x = np.nonzero(band)
    blur = ndimage.gaussian_filter(rgb, sigma=(4.4, 4.4, 0), output=np.float32)
    rgb[y, x] = np.clip(np.rint(0.55 * blur[y, x] + 0.45 * rgb[y, x]), 0, 255)


# Waypoints use the half-scale chart so they are easy to place on an overview.
# Watercourses are inland terrain. The sea around them stays transparent.
RIVERS = (
    ((239, 445), (228, 460), (208, 470), (187, 479), (173, 494),
     (149, 498), (132, 513), (114, 520), (92, 516), (68, 524), (33, 511)),
    ((135, 445), (149, 453), (158, 466), (177, 481), (187, 479)),
    ((623, 414), (613, 427), (597, 437), (587, 454), (569, 469), (563, 492),
     (554, 508), (551, 532), (532, 545), (524, 568), (514, 580), (518, 603),
     (507, 618), (510, 636), (496, 653), (490, 681)),
    ((412, 459), (434, 464), (452, 480), (476, 484), (494, 498),
     (521, 495), (542, 506), (554, 508)),
)
ROADS = (
    ((116, 183), (140, 183), (160, 169), (192, 160), (212, 145),
     (240, 131), (268, 136), (288, 128), (309, 133), (334, 106)),
    ((240, 131), (248, 150), (268, 163), (286, 184), (321, 190),
     (339, 211), (350, 236), (344, 252), (358, 272)),
    ((691, 214), (720, 215), (738, 195), (765, 191), (784, 176),
     (801, 157), (812, 155), (835, 168), (855, 174), (881, 165), (928, 168)),
    ((718, 216), (744, 237), (773, 241), (794, 258), (821, 251),
     (849, 254), (871, 264), (896, 270), (932, 264), (955, 268)),
    ((812, 486), (832, 478), (848, 461), (871, 468), (893, 461), (915, 463),
     (934, 449), (952, 444), (972, 434), (994, 426), (1020, 430)),
    ((848, 461), (845, 486), (853, 511), (837, 534), (838, 559),
     (862, 579), (882, 580), (905, 599), (928, 613), (952, 604),
     (977, 598), (993, 586), (1015, 582), (1036, 574), (1066, 576)),
)


def paint_routes(rgba, coast, detail):
    for paths, water in ((ROADS, False), (RIVERS, True)):
        for points in paths:
            p = np.array(points) * 2
            x0, y0 = p.min(axis=0) - 12
            x1, y1 = p.max(axis=0) + 13
            p -= (x0, y0)
            t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
            samples = np.linspace(0, t[-1], int(2 * t[-1]))
            x, y = np.rint(interpolate.PchipInterpolator(t, p)(samples)).astype(int).T
            stamp = np.zeros((y1 - y0, x1 - x0), dtype=bool)
            stamp[y, x] = True
            distance = ndimage.distance_transform_edt(~stamp)
            local_detail = detail[y0:y1, x0:x1]
            shore = coast[y0:y1, x0:x1]
            width = 2.3 + 2.6 * y / stamp.shape[0] if water else 1.55
            size = np.full(stamp.shape, 1.55, dtype=np.float32)
            size[y, x] = width
            if water:
                nearest = ndimage.distance_transform_edt(~stamp, return_distances=False, return_indices=True)
                size = size[tuple(nearest)]
            distance += local_detail * 0.55
            core = (distance <= size) & (shore > (1.5 if water else 10))
            bank = (distance <= size + 2.2) & (shore > 5) & ~core
            rgb = rgba[y0:y1, x0:x1, :3]
            bank_ink, line_ink = ((52, 66, 63), (75, 112, 111)) if water else (
                (79, 62, 63), (172, 149, 114)
            )
            rgb[bank] = 0.76 * rgb[bank] + 0.24 * np.array(bank_ink)
            rgb[core] = 0.41 * rgb[core] + 0.59 * np.array(line_ink)


GLYPHS = {
    "forest": ("..+..", ".+#+.", ".+##.", "+####", "..#.."),
    "orchard": ("..+..", ".++#.", "+####", ".###.", "..#.."),
    "ridge": ("...+...", "..++#..", ".++###.", "+######", "..####."),
    "badlands": ("..+++..", ".+####.", ".+####.", "#######"),
    "marsh": (".+...+.", ".#+.+..", "..##...", ".####.."),
    "reef": ("..+...+", ".#.+.+.", ".###.+.", "..#####"),
    "walls": ("..++++.", ".+####.", ".+#.##.", "###.###"),
    "works": ("..+....", "..#+.+.", ".+##+#.", ".######", "..####."),
    "city": ("..++...", "..###..", ".+###..", ".#####.", ".##.##."),
    "runes": ("...+...", "..+#+..", ".+.#.+.", "+..#..+", ".#####."),
    "fields": (".+...+.", "..+...+", ".#+..+.", ".##...#"),
    "meadow": ("..+....", ".+.#.+.", "..#.+..", ".#...#."),
}


def decorate(rgba, regions, shore, height, patches, anchors, rng):
    h, w = regions.shape
    for grid_y in range(10, h - 14, 13):
        for grid_x in range(10, w - 14, 13):
            x, y = grid_x + rng.integers(0, 11), grid_y + rng.integers(0, 11)
            if shore[y, x] < 12:
                continue
            rid = regions[y, x]
            region = REGIONS[rid]
            ax, ay = anchors[rid]
            patch = patches[y, x]
            rate = 0.17 + patch * 0.16
            if region.biome == "forest":
                rate = 0.36 + patch * 0.28
            elif region.biome == "ridge":
                rate = 0.20 + (height[y, x] - 0.45) * 1.9
            elif region.biome in ("walls", "city", "works"):
                rate = 0.12 + 0.36 * np.exp(-((x - ax) ** 2 + (y - ay) ** 2) / 8500)
            if rng.random() > rate:
                continue
            _, _, _, light, dark = palette(region.colors)
            for dy, row in enumerate(GLYPHS[region.biome]):
                for dx, pixel in enumerate(row):
                    if pixel == "." or regions[y + dy, x + dx] != rid:
                        continue
                    value = rgba[y + dy, x + dx, :3]
                    ink = light if pixel == "+" else dark
                    rgba[y + dy, x + dx, :3] = np.rint(0.59 * value + 0.41 * ink)
