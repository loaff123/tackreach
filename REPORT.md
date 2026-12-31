# What a turn costs

The default exercise changes from M1 → M2 to M1 → M4 when the side limit falls below 475 m in whole metres. During the first plan's 40-second turn the boat drifts another 34 m sideways. Testing only the start of that turn would understate its peak offset.

## Inputs, use and rights

[OpenCPN Tactics](https://opencpn-manuals.github.io/main/tactics/index.html) discusses target boat speeds by wind angle. Figure 8 of [Software for Polar Performance Diagrams](https://www.ipv.uni-rostock.de/storages/uni-rostock/Alle_MNF/Mathematik/Struktur/Lehrstuehle/Geometrie/Dateien/SoftwareForPolarPerformanceDiagrams.pdf) illustrates velocity combinations on a convex hull. Combining velocities gives a useful average in steady conditions. It does not by itself constrain the intermediate path. Here a class can examine which order remains feasible when a current changes or a turn takes time. Educational usefulness is a hypothesis. No classroom trial has been run.

The **NOAA currents** exercise uses [CO-OPS current observations](evidence/ca0101.json) at ca0101, Cape Cod Canal, West End, bin 14. The [exact request](evidence/source.json) starts on 1 July 2025 UTC. The 11 readings span 00:02–01:02, six minutes apart. Interpret speed in cm/s and bearing clockwise from true north, pointing with the flow. Project onto north and east, round to integer cm/s, and hold each value for 360 s. Holding the last sample until 01:08 is an assumption. A sensor at one location and depth cannot describe a whole sea area. Records may be revised. The [CO-OPS disclaimer](https://tidesandcurrents.noaa.gov/disclaimers.html) describes usage and public-domain status. No endorsement is implied.

For a hypothetical wind from the north, the four positive speeds at 45°, 90°, 160° and 180° in the [OpenCPN conversion example](https://opencpn-manuals.github.io/plugins/weather_routing/polar_file_conversion.html) at 10 knots of wind are 6, 8.1, 7 and 5 knots. Multiply by 1852/36, project with cosine and signed sine and round. Mirroring except at 180° gives seven choices. Only the numeric facts are used. No real boat performance or wind at the station is claimed. This is an invented open-water geometry using historical flow, never a route through the canal. Other presets are simulated.

The offline source check verifies the snapshot digest, timestamps, bin, projections and exercise input. Its optional online check compares readings and a second request in knots. The largest speed discrepancy on conversion was 0.02089 cm/s, consistent with reported precision. Original software uses the MIT license. Playwright and playwright-core are Apache-2.0, axe-core MPL-2.0 and optional fsevents MIT. They are test dependencies only. Python uses the standard library.

## Model and solution

Work in centimetres and seconds. The target is P = (100 × distance, 0). On each possible arrival phase the cumulative current displacement has the form C(t) = c + u t. Let s be time under mode A, h the turn duration and t the finish. From s to s+h only the current moves the boat. With second mode B, the endpoint equation is

```
(A − B) s + (B + u) t = P − c + B h
s ≥ min             t − s ≥ h + min
```

1. For each ordered pair, visit arrival phases in chronological order, including both endpoints. A nonzero determinant gives one candidate via Cramer's rule. For a single mode, solve (A + u)t = P − c instead. A stationary interval at the target contributes its earliest eligible instant. A cumulative corridor violation cannot be repaired by finishing later on that same single-mode track.
2. For dependent equations, reject inconsistent rows. Since the modes differ, at least one component of A − B is nonzero. Use that row to express s = (k + m t)/q with q positive. Clip the time interval by both leg lengths. Try the earliest solution. If s is constant, later times share its prefix. Otherwise split the possible s range wherever s or s+h crosses a current boundary. Within each piece, the lateral offset at each event is affine in s. Substitute s(t) and intersect the interval with the two linear side inequalities per event. Each nonempty closed interval contributes its earliest point.
3. Ground velocity is constant between consecutive events. Absolute lateral displacement therefore peaks at an event. Check the start, every phase change, turn start and end and finish. Events on boundaries agree from both sides, including zero-length turns. This checks the whole path even when the boat goes backward. There is no along-track boundary, extra waiting, angular interpolation or third leg.
4. Keep one earliest feasible plan per order. Repeating with only endpoint and timing constraints yields the relaxed comparator, recorded during the same search. Ties prefer one mode, then lower first and second indices and finally earlier turn start. Equality of time implies no preference for the smaller peak. In the NOAA case the second tied route has more lateral clearance.

All feasibility tests and time comparisons use BigInt cross products. The exact result applies to integer inputs after projection. Rounding the source and holding a sampled current can matter more than solving the model precisely. The report gives reduced rational first-leg and arrival times under exact. Numeric seconds, metres and the SVG are display approximations. JSON mode indices start at zero. A direct plan has null j and s = t. Path tuples give [second, along metres, right metres]. CSV uses one-based mode numbers and blank second mode for a direct passage. The CSV includes all feasible options and no relaxed preview. A blocked report has null best and may still have free. UTF-8 JSON files allow 16 MiB, unique keys and plain integers for designs. Batch mode allows up to 100 inputs totalling 8,192 mode choices, counting the square of each menu size. Verification compares parsed data against deterministic replay and cannot authenticate provenance.

For M modes and K current phases there are M² orders counting direct passages. A conservative bound is O(M² K³ log(K+1)) arithmetic operations for singular clipping and event sorting plus O(M² log(M+1)) for ranking. Output storage is O(M² K). The small caps keep exhaustive enumeration practical.

## Validation

[Independent reference](tests/oracle.py) uses Python fractions. It enumerates the current phases containing the three events, integrates successive increments, and enumerates active constraint intersections in the bounded (s,t) plane. A second replay integrates time overlaps. Seed 278153 covers 264 generated cases, ten hand checks and five presets. These include collinear families, phase boundaries, upstream motion, stalled ground velocity, exact contact and a one-metre failure.

- 279 inputs and 2,986 choices. The two implementations agreed on all 642 feasible choices, exact times, ranking and the unconstrained winner. Maximum discrepancies were under 3.64 × 10⁻¹³ m and 2.43 × 10⁻¹² s, against 10⁻⁷ m and 10⁻⁹ s limits.
- A one-centimetre waypoint alteration fails both independent verification and a separate CLI replay test. Another 41 malformed inputs or excessive requests were rejected. Mirror and time-splitting checks cover eight examples.
- Review caught a drift-end label error when adding rounded event times. Tests now check both sides of a current change with turns of 158 and 164 s. The interface uses the stored path event nearest the calculated end.

### Baselines

[Seed 849115](evidence/baseline.json) uses the same 240 synthetic exercises, one CPU process, the same full mode menu, horizon, drift, minimum legs and width for every method. Positive along-ground speed while sailing makes the final along crossing unique. The grid tries every legal multiple of 30 seconds for the switch and solves the finish continuously. The stronger version also bisects lateral sign changes between valid adjacent samples for up to 45 iterations, allowing 10⁻⁶ cm numeric residual. No timeouts or speed advantage are claimed.

| 80 cases each | Exact feasible | Grid hits | Grid matches optimum | Refined matches within 1 µs | Grid within 10 m |
| --- | ---: | ---: | ---: | ---: | ---: |
| Aligned, still water | 60 | 60 | 60 | 60 | 60 |
| Reversing cross-current | 63 | 1 | 0 | 63 | 61 |
| Axial current | 70 | 64 | 22 | 70 | 67 |

The last column considers only exact-feasible cases and allows ten metres of lateral miss at the target distance. This changes the task. Plain grid performance depends strongly on tolerance. **Refinement matched all 193 feasible optima** on this corpus. It can still miss short windows. In the 75 m README exercise, switching at 60 s leaves only 15 s under the second mode, less than the required 30 s. No eligible adjacent samples bracket 37.5 s. A 5 s grid with refinement succeeds. The example is deliberately separate from the random results. Relaxing the corridor permits all 240 finishes, including 47 otherwise blocked. In 79 other cases the corridor increases time.

### Reproduction limits

[Stress measurements](evidence/bench.json) use 30 solves with 32 modes and 12 phases, cycling through mixed directions, collinear modes with all 1,024 choices feasible, and dependent equations with lateral restrictions. Nearest-rank p95 for solve plus JSON serialisation was 53.035 ms, Linux process peak RSS about 110 MiB. Budgets were 1,000 ms and 400 MiB. These are measurements on one CPU environment, excluding rendering and input generation.

[Chromium checks](evidence/browser.txt) covered 1280, 390 and 320 CSS pixels at the project subpath with refresh, both languages, keyboard motion, changes to settings, invalid edits, import, CSV, 15 JSON download replays, seven byte-matched resources and 30 automated axe scans. Emulated viewports do not establish physical device, screen reader or other engine compatibility.
