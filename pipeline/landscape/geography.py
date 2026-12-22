"""Match authored coastlines and capacity-constrained regions to the corpus."""

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage, optimize
from scipy.sparse.csgraph import shortest_path

from world import COASTLINES, CONTINENTS, HEIGHT, WIDTH


def noise(shape, period, rng):
    """Smooth seeded value noise at a given cell scale."""
    h, w = shape
    lattice = rng.normal(0, 0.5, (max(3, h // period + 3), max(3, w // period + 3)))
    field = Image.fromarray(lattice.astype(np.float32))
    return np.array(field.resize((w, h), Image.Resampling.BICUBIC))


def coastline(shape, polygons, count, rng):
    height, width = shape
    drawing = Image.new("1", (width, height))
    draw = ImageDraw.Draw(drawing)
    for polygon in polygons:
        vertices = [tuple(map(float, point.split(","))) for point in polygon.split()]
        draw.polygon([(x * width / 100, y * height / 100) for x, y in vertices], fill=1)
    mask = np.asarray(drawing)
    distance = (ndimage.distance_transform_edt(mask) -
                ndimage.distance_transform_edt(~mask)).astype(np.float32)
    # Scale the outline first so the exact cell quota only moves the shoreline
    # a short distance. This preserves channels and the authored offshore gaps.
    scale = np.clip(np.sqrt(count / mask.sum()), 0.83, 1.14)
    yy, xx = np.indices(shape, dtype=np.float32)
    midx, midy = width * 0.5, height * 0.5
    xx = (xx - midx) / scale + midx
    yy = (yy - midy) / scale + midy
    for period, amplitude in ((130, 28), (47, 14), (18, 6), (6, 2.8)):
        xx += amplitude * noise(shape, period, rng)
        yy += amplitude * noise(shape, period, rng)
    field = ndimage.map_coordinates(distance, (yy, xx), order=1, mode="nearest")
    field += 1.3 * noise(shape, 5, rng)
    # Keep the map transparent at the edges and between neighboring continents.
    margin = 5
    field[:margin] = field[-margin:] = -np.inf
    field[:, :margin] = field[:, -margin:] = -np.inf
    if np.isfinite(field).sum() < count:
        raise ValueError(f"Coastline box {shape} cannot fit {count} land cells")
    selected = np.argpartition(field.ravel(), -count)[-count:]
    land = np.zeros(height * width, dtype=bool)
    land[selected] = True
    return land.reshape(shape)


def power_regions(cost, quota):
    """Fit a weighted Voronoi diagram and repair integer rounding at its borders."""
    def dual(weights, values, shares):
        weights = np.r_[weights, 0]
        adjusted = values - weights.astype(np.float32)
        assigned = adjusted.argmin(axis=1)
        areas = np.bincount(assigned, minlength=len(weights)) / len(values)
        score = adjusted[np.arange(len(values)), assigned].mean(dtype=np.float64)
        return -(score + weights @ shares), (areas - shares)[:-1]

    shares = quota / quota.sum()
    start = optimize.minimize(
        dual, np.zeros(len(quota) - 1), args=(cost[::11], shares),
        method="L-BFGS-B", jac=True, options={"gtol": 2e-5, "ftol": 1e-12},
    )
    fit = optimize.minimize(
        dual, start.x, args=(cost, shares), method="L-BFGS-B", jac=True,
        options={"gtol": 1e-6, "ftol": 1e-14},
    )
    adjusted = cost - np.r_[fit.x, 0].astype(np.float32)
    assignment = adjusted.argmin(axis=1)
    difference = np.bincount(assignment, minlength=len(quota)) - quota
    if np.max(np.abs(difference)) > 0.005 * quota.sum():
        raise ValueError(f"Region area fit did not converge: {difference}")
    while np.any(difference):
        # Route surplus across neighboring borders when a direct move would
        # place a detached cell inside a distant region.
        members = [np.flatnonzero(assignment == r) for r in range(len(quota))]
        move_cost = np.full((len(quota), len(quota)), np.inf)
        for a, ids in enumerate(members):
            delta = adjusted[ids] - adjusted[ids, a, None]
            move_cost[a] = np.maximum(0, delta.min(axis=0)) + 1e-10
        distance, predecessor = shortest_path(move_cost, directed=True, return_predecessors=True)
        sources = np.flatnonzero(difference > 0)
        sinks = np.flatnonzero(difference < 0)
        i, j = np.unravel_index(distance[np.ix_(sources, sinks)].argmin(), (len(sources), len(sinks)))
        source, sink = sources[i], sinks[j]
        count = min(difference[source], -difference[sink])
        node = sink
        while node != source:
            prior = predecessor[source, node]
            candidates = members[prior]
            extra = adjusted[candidates, node] - adjusted[candidates, prior]
            chosen = candidates[np.argsort(extra, kind="stable")[:count]]
            if len(chosen) != count:
                raise ValueError("Too few cells for exact region repair")
            assignment[chosen] = node
            node = prior
        difference[source] -= count
        difference[sink] += count
    return assignment


def make_world(counts):
    regions = np.full((HEIGHT, WIDTH), 255, dtype=np.uint8)
    anchors = []
    offset = 0
    for index, (continent, (box, polygons)) in enumerate(zip(CONTINENTS, COASTLINES)):
        x0, y0, x1, y1 = box
        shape = (y1 - y0, x1 - x0)
        quota = counts[offset:offset + len(continent)]
        rng = np.random.default_rng(5207 + index)
        land = coastline(shape, polygons, int(quota.sum()), rng)
        y, x = np.nonzero(land)
        wx = x + 70 * noise(shape, 190, rng)[land] + 19 * noise(shape, 53, rng)[land]
        wy = y + 70 * noise(shape, 190, rng)[land] + 19 * noise(shape, 53, rng)[land]
        seeds = np.asarray([region.seed for region in continent]) * np.asarray(shape[::-1]) / 100
        cost = (((wx[:, None] - seeds[:, 0]) ** 2 + (wy[:, None] - seeds[:, 1]) ** 2)
                / max(shape) ** 2).astype(np.float32)
        ids = power_regions(cost, quota)
        window = regions[y0:y1, x0:x1]
        if np.any(window[land] != 255):
            raise ValueError("Continents overlap")
        window[land] = ids + offset
        yy, xx = np.ogrid[:shape[0], :shape[1]]
        for i, (sx, sy) in enumerate(seeds):
            interior = ndimage.distance_transform_edt(window == offset + i)
            merit = interior - 0.17 * np.hypot(xx - sx, yy - sy)
            ay, ax = np.unravel_index(merit.argmax(), shape)
            if window[ay, ax] != offset + i:
                raise ValueError("Region anchor must be on its own land")
            anchors.append((int(x0 + ax), int(y0 + ay)))
        offset += len(continent)
    return regions, anchors
