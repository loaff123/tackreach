"""Independent exact reference. Run with python3 -B tests/oracle.py."""
from collections import Counter
from copy import deepcopy
from fractions import Fraction as Q
from itertools import combinations, combinations_with_replacement, permutations
import json
import math
from pathlib import Path
import random
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SEED = 278153
DIST_TOL = 1e-7
TIME_TOL = 1e-9


# A triple (a,b,c) evaluates to a*s + b*t + c, where s is turn start
# and t is arrival time. Equations require zero, inequalities require <= 0.
def vertices(equations, inequalities):
    """Enumerate active pairs of lines for a bounded two-variable LP."""
    if any(not (a or b) and c for a, b, c in equations):
        return
    if any(not (a or b) and c > 0 for a, b, c in inequalities):
        return
    eq = [e for e in equations if e[0] or e[1]]
    le = [e for e in inequalities if e[0] or e[1]]
    # Any nonconstant equality is active at every vertex. This still
    # enumerates segment endpoints when the equations are dependent.
    pairs = (((eq[0], f) for f in eq[1:] + le) if eq else combinations(le, 2))
    for (a, b, c), (d, e, f) in pairs:
        det = a*e - b*d
        if det:
            s, t = Q(b*f-e*c, det), Q(c*d-a*f, det)
            if all(x*s+y*t+z == 0 for x, y, z in eq) and all(
                    x*s+y*t+z <= 0 for x, y, z in le):
                yield t, s


def tile(case, i, j, phases, bins):
    """Integrate affine increments for one ordering of current and helm events."""
    a, b, c = bins  # phases containing turn start, turn end and arrival
    m = case["min"]
    pause = case["turn"] if j is not None else 0
    left = max(m, phases[a][0], phases[b][0]-pause)
    right = min(phases[a][1], phases[b][1]-pause,
                phases[c][1]-pause-(m if j is not None else 0))
    if left > right:
        return
    edges = [(-1, 0, left), (1, 0, -right), (0, -1, phases[c][0]), (0, 1, -phases[c][1])]
    events = [(c, (0, 1, 0), (0, 0))]
    if j is not None:
        edges.append((1, -1, m+pause))
        events = [(a, (1, 0, 0), (0, 0)), (b, (1, 0, pause), case["modes"][j])] + events
    position = [[0, 0, 0], [0, 0, 0]]
    previous = (0, 0, 0)
    own = case["modes"][i]
    walls = []
    for k in range(c+1):
        _, end, current = phases[k]
        stops = [(u, v) for phase, u, v in events if phase == k]
        if k != c:
            stops.append(((0, 0, end), None))
        for time, change in stops:
            for axis in (0, 1):
                for index in range(3):
                    position[axis][index] += ((time[index]-previous[index])
                                              * (current[axis]+own[axis]))
            for sign in (-1, 1):
                x, y, z = position[1]
                walls.append((sign*x, sign*y, sign*z-100*case["width"]))
            previous = time
            if change is not None:
                own = change
    position[0][2] -= 100*case["distance"]
    if j is None:
        position.append((1, -1, 0))
    return position, edges, walls


def optimise(case):
    phases = []
    now = 0
    for duration, x, y in case["flow"]:
        phases.append((now, now+duration, (x, y)))
        now += duration
    modes = range(len(case["modes"]))
    indices = range(len(phases))
    plans, free = [], []
    for i, j in [(i, None) for i in modes] + list(permutations(modes, 2)):
        tiles = (((k, k, k) for k in indices) if j is None else
                 combinations_with_replacement(indices, 3))
        restricted, relaxed = [], []
        for bins in tiles:
            region = tile(case, i, j, phases, bins)
            if region is None:
                continue
            eq, edges, walls = region
            points = list(vertices(eq, edges))
            if not points:
                continue
            relaxed.extend(points)
            restricted.extend(vertices(eq, edges+walls))
        if restricted:
            plans.append((*min(restricted), i, j))
        if relaxed:
            free.append((*min(relaxed), i, j))

    def key(plan):
        t, s, i, j = plan
        return t, j is not None, i, j, s

    return sorted(plans, key=key), min(free, key=key, default=None)


def trajectory(case, plan):
    """Closed-form replay by intersecting each interval with [0, u]."""
    t, s, i, j = plan
    markers = {Q(0), s, t}
    if j is not None:
        markers.add(s + case["turn"])
    phases, start = [], 0
    for length, x, y in case["flow"]:
        phases.append((start, start+length, (x, y)))
        start += length
        if start < t:
            markers.add(Q(start))
    for u in sorted(markers):
        coords = []
        for k in (0, 1):
            pos = case["modes"][i][k] * min(s, u)
            if j is not None:
                pos += case["modes"][j][k] * max(0, u-s-case["turn"])
            pos += sum(v[k] * max(0, min(u, end)-begin) for begin, end, v in phases)
            coords.append(Q(pos, 100))
        yield u, *coords


def verify(case, report, solution):
    plans, free = solution
    err = [0., 0.]

    def close(got, expected, axis=1):
        assert type(got) in (int, float) and math.isfinite(got)
        delta = float(abs(Q(got)-expected))
        assert delta <= (DIST_TOL if axis else TIME_TOL), (got, expected)
        err[axis] = max(err[axis], delta)

    def witness(got, plan, bounded=True):
        if plan is None:
            assert got is None
            return
        t, s, i, j = plan
        assert got and (got["i"], got["j"]) == (i, j), (got, plan)
        assert got["exact"] == [f"{x.numerator}/{x.denominator}" for x in (s, t)], (got, plan)
        close(got["s"], s, 0)
        close(got["t"], t, 0)
        assert s >= case["min"]
        assert (s == t if j is None else t-s-case["turn"] >= case["min"])
        path = list(trajectory(case, plan))
        assert path[-1] == (t, case["distance"], 0)
        peak = max(abs(y) for _, _, y in path)
        assert not bounded or peak <= case["width"]
        close(got["peak"], peak)
        assert len(got["path"]) == len(path)
        for point, expected in zip(got["path"], path, strict=True):
            assert len(point) == 3
            close(point[0], expected[0], 0)
            close(point[1], expected[1])
            close(point[2], expected[2])

    assert report["input"] == case
    assert len(report["options"]) == len(plans), (len(report["options"]), plans)
    for actual, optimum in zip(report["options"], plans, strict=True):
        witness(actual, optimum)
    assert report["best"] == (report["options"][0] if plans else None)
    witness(report["free"], free, False)
    return err


def design(distance, width, modes, flow, turn=0, minimum=1):
    return dict(distance=distance, width=width, turn=turn, min=minimum, modes=modes, flow=flow)


def corpus():
    angles = [[100, 100], [100, -100]]
    yield "touch", design(100, 50, angles, [[100, 0, 0]])
    yield "one_m_short", design(100, 49, angles, [[100, 0, 0]])
    yield "minimum", design(99, 50, angles, [[100, 0, 0]], minimum=50)
    yield "direct", design(100, 0, [[100, 0]], [[100, 0, 0]], minimum=100)
    yield "drift", design(100, 50, angles, [[50, 0, 0], [10, 0, 100], [50, 0, -20]], 10)
    yield "singular", design(30, 7, [[175, 175], [100, 100]],
                             [[10, 0, -100], [10, 0, -200], [60, 0, 0]])
    yield "stall", design(120, 0, [[200, 0], [100, 0]], [[80, 0, 0], [30, -100, 0]], minimum=40)
    yield "reversal", design(35, 1, [[100, 0]], [[10, 0, -110], [10, 0, 110], [20, 0, 0]])
    yield "arrival_plateau", design(10, 0, [[100, 0]], [[10, 0, 0], [100, -100, 0]], minimum=40)
    yield "long", design(100000, 50000, [[2000, 2000], [2000, -2000], [1800, 0]],
                         [[7200, -1700, 100*(-1)**k] for k in range(12)], 600, 3600)
    rng = random.Random(SEED)
    for n in range(264):
        family = n % 4
        minimum, turn = rng.randint(1, 8), rng.choice([0, 2, 5, 8, 13])
        distance, width = rng.randint(4, 85), rng.randint(1, 36)
        flow = [[rng.randint(7, 30), rng.randint(-60, 60), rng.randint(-70, 70)]
                for _ in range(rng.randint(1, 4))]
        modes = [[rng.randint(60, 220), rng.randint(25, 185)],
                 [rng.randint(60, 220), -rng.randint(25, 185)], [rng.randint(25, 165), 0]]
        if family == 1:
            for phase in flow:
                phase[2] = 0
            modes = [[50, 0], [80, 0], [125, 0]]
            width = 0
        elif family == 2:
            flow = [[10, 0, -100], [10, 0, -200], [60, 0, 0]]
            modes = [[x, x] for x in rng.sample(range(65, 235), 3)]
            distance, width = 30, rng.randint(0, 15)
        elif family == 3:
            modes.append([-rng.randint(10, 200), rng.randint(-90, 90)])
            flow.append([40, 10, -10])
        yield ["varied", "axial", "collinear", "backward"][family], design(
            distance, width, modes, flow, turn, minimum)


def main():
    if not __debug__:
        raise RuntimeError("Run without Python optimisation")
    data = list(corpus())
    presets = subprocess.check_output(["node", "--input-type=module", "-e",
        "import * as cases from './cases.mjs'; console.log(JSON.stringify(cases))"], cwd=ROOT)
    data.extend(("preset_"+name, case) for name, case in sorted(json.loads(presets).items()))
    counts = Counter()
    rejected = False
    errors = [0., 0.]
    for offset in range(0, len(data), 40):
        chunk = data[offset:offset+40]
        out = subprocess.check_output(["node", "cli.mjs", "--batch"], cwd=ROOT,
                                      input=json.dumps([c for _, c in chunk]), text=True, timeout=30)
        for index, ((name, case), report) in enumerate(zip(chunk, json.loads(out), strict=True), offset):
            solution = optimise(case)
            plans, free = solution
            try:
                observed = verify(case, report, solution)
            except AssertionError as e:
                raise AssertionError((index, name, case, e)) from e
            errors = list(map(max, errors, observed))
            counts["mode_choices_checked"] += len(case["modes"])**2
            counts["feasible_choices"] += len(plans)
            if not plans:
                counts["corridor_blocked" if free else "no_arrival"] += 1
            else:
                counts["direct" if plans[0][3] is None else "two_legs"] += 1
                counts["corridor_slower"] += plans[0][0] > free[0]
            if name == "touch":
                assert plans[0][:2] == (100, 50)
                bad = deepcopy(report)
                bad["options"][0]["path"][1][2] += .01
                bad["best"] = deepcopy(bad["options"][0])
                try:
                    verify(case, bad, solution)
                except AssertionError:
                    rejected = True
    assert rejected and len(data) >= 250
    print(json.dumps(dict(seed=SEED, cases=len(data), families=Counter(n for n, _ in data),
                          results=counts, rejected_1cm_error=rejected,
                          max_time_error_s=errors[0], max_distance_error_m=errors[1]),
                     indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
