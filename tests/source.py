"""Verify the measured current exercise and the illustrative polar projection."""
import datetime as dt
import hashlib
import json
import math
import subprocess
import sys
import urllib.request
from pathlib import Path

url = ("https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=currents"
       "&application=TackReach&begin_date=20250701%2000:00&end_date=20250701%2001:06"
       "&station=ca0101&time_zone=gmt&units=metric&format=json")
raw = Path('evidence/ca0101.json').read_bytes()
if hashlib.sha256(raw).hexdigest() != 'a938dfb554f88fc5d8e5f2f111d6eee9b599fd37269a9d381dabe50242abe523':
    sys.exit("Snapshot changed")
snapshot = json.loads(raw)
if '--online' in sys.argv:
    fresh = json.loads(urllib.request.urlopen(url, timeout=30).read(50000))
    if fresh['data'] != snapshot['data'] or fresh['metadata']['id'] != 'ca0101':
        sys.exit('NOAA records differ. Review possible revisions.')

    alternate = url.replace('units=metric', 'units=english')
    knots = json.loads(urllib.request.urlopen(alternate, timeout=30).read(50000))['data']
    for a, b in zip(snapshot['data'], knots, strict=True):
        if any(a[k] != b[k] for k in ('b','t','d')) or abs(float(a['s'])-float(b['s'])*1852/36) > .08:
            sys.exit('Inconsistent units or station fields')

def vector(speed, degrees):
    a = math.radians(degrees)
    return [round(speed*f(a)) for f in (math.cos, math.sin)]

flow = []
for i, row in enumerate(snapshot['data']):
    timestamp = dt.datetime(2025, 7, 1, 0, 2) + dt.timedelta(minutes=6*i)
    if row['b'] != '14' or row['t'] != timestamp.strftime('%Y-%m-%d %H:%M'):
        sys.exit('Unexpected bin or cadence')
    flow.append([360, *vector(float(row['s']), int(row['d']))])
modes = []
for angle, knots in [(-45, 6), (45, 6), (90, 8.1), (-90, 8.1),
                     (-160, 7), (160, 7), (180, 5)]:
    modes.append(vector(knots*1852/36, angle))
d = json.loads(subprocess.check_output(['node', 'cli.mjs', '--current']))
if len(flow) != 11 or flow != d['flow'] or modes != d['modes']:
    sys.exit('Derived input mismatch')
print(json.dumps(dict(url=url, bin=14, records=len(flow), modes=len(modes)), indent=2))
