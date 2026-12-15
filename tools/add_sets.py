"""Adds sets and cards the public TCGplayer catalog has but the app does not, from Sun & Moon on, English only.
Keeps every card already in the app as it is. Adds new rows to catalog.json and scanner fingerprints to prints.json.
Run: python3 tools/add_sets.py            (shows what it would add)
     python3 tools/add_sets.py --write    (adds it)"""
import sys; sys.path.insert(0, '/Users/dakotacoppola/Library/Python/3.9/lib/python/site-packages')
import json, io, os, re, base64, time, urllib.request as u, concurrent.futures as cf
import numpy as np
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {'User-Agent': 'Mozilla/5.0 (compatible; buylist-tracker/0.1)'}


def get(url, tries=4):
    for k in range(tries):
        try: return u.urlopen(u.Request(url, headers=UA), timeout=40).read()
        except Exception as e:
            if getattr(e, 'code', 0) in (403, 404): raise
            err = e; time.sleep(1 + 2 * k)
    raise err


def kind(e):   # same as tools/build.py
    t = e.get('Card Type', '')
    if re.search('Support|Stadium', t) or t == 'Trainer': return 'T'
    if re.search('Item|Tool', t): return 'I'
    if 'Energy' in t: return 'E'
    return 'P'


def vec(im):   # same as tools/source/match.py
    a = np.asarray(im.convert('RGB').resize((20, 28), Image.BILINEAR), dtype=np.float32)[1:-1, 1:-1]
    v = (a - a.mean((0, 1))) / (a.std((0, 1)) + 8)
    return v.ravel() / np.linalg.norm(v)


K = json.load(open(ROOT + '/catalog.json')); P = json.load(open(ROOT + '/prints.json'))
have = {r[0] for r in K['rows']}; setidx = {s[0]: i for i, s in enumerate(K['sets'])}
G = json.loads(get('https://tcgcsv.com/tcgplayer/3/groups'))['results']
NOSET = re.compile("^(EX Trainer Kit|POP Series|Jumbo Cards|World Championship Decks|McDonald's|Battle Academy|Prize Pack Series|Trick or Trade|League & Championship|First Partner Pack|Blister Exclusives|Miscellaneous)|Trainer Kit|30th Celebration", re.I)   # sets that never count in $0.90 to $10 mode: stamped, oversized or not pack cards (app.js knows them by this flag)
FOREIGN = re.compile(r'japan|\bJP\b|chinese|korean|asia', re.I)   # same English-only rule as the original build
want = [g for g in G if g['publishedOn'][:10] >= '2016-12-01' and not FOREIGN.search(g['name'])]


def fetch(g):
    p = json.loads(get(f"https://tcgcsv.com/tcgplayer/3/{g['groupId']}/products"))['results']
    pr = json.loads(get(f"https://tcgcsv.com/tcgplayer/3/{g['groupId']}/prices"))['results']
    return g, p, pr


with cf.ThreadPoolExecutor(6) as ex: got = list(ex.map(fetch, want))
new = []
for g, prods, prices in got:
    pr = {}
    for r in prices: pr.setdefault(r['productId'], []).append([r['subTypeName'], r['marketPrice']])
    for p in prods:
        e = {x['name']: x['value'] for x in p.get('extendedData', [])}; i = p['productId']
        if i in have or 'Number' not in e or FOREIGN.search(p['name'] + ' ' + g['name']): continue
        n = re.sub(r' - [A-Z]*\d+[a-z]?/[A-Z]*\d+', '', p['name']).replace('  ', ' ').strip()
        v = sorted(pr.get(i, []), key=lambda a: (a[1] is None, ['Holofoil', 'Normal', 'Reverse Holofoil'].index(a[0]) if a[0] in ('Holofoil', 'Normal', 'Reverse Holofoil') else 9))
        new.append(dict(g=g, i=i, n=n, no=e['Number'], r=e.get('Rarity', ''), k=kind(e), v=v, img=p.get('imageUrl'), st='Stadium' in e.get('Card Type', '')))
by = {}
for c in new: by.setdefault(c['g']['name'], []).append(c)
print('cards to add:', len(new))
for s, cs in sorted(by.items(), key=lambda x: x[1][0]['g']['publishedOn']): print(f"  {cs[0]['g']['publishedOn'][:10]}  {len(cs):4}  {s}{'' if s in setidx else '  (new set)'}")
if '--write' not in sys.argv: sys.exit(0)

# Fingerprints for the scanner, made with the scanner's existing basis so the old ones stay valid.
DIM, KK = 18 * 26 * 3, P['k']
B = np.frombuffer(base64.b64decode(P['basis']), dtype='<i2').reshape(KK, DIM).astype(np.float64).T * np.array(P['bscale'])
def one(c):
    if not c['img']: return c['i'], None
    try: return c['i'], vec(Image.open(io.BytesIO(get(c['img']))))
    except Exception: return c['i'], None
with cf.ThreadPoolExecutor(10) as ex: V = dict(ex.map(one, new))
for c in new:
    s = c['g']['name']
    if s not in setidx: setidx[s] = len(K['sets']); K['sets'].append([s, 0, 0 if NOSET.search(s) else 1, c['g']['publishedOn'][:10]])
    if c['r'] not in K['rar']: K['rar'].append(c['r'])
    K['rows'].append([c['i'], c['n'], c['no'], setidx[s], K['rar'].index(c['r']), c['k'], c['v']] + ([1] if c['st'] else []))   # 1 marks a stadium
ids = [i for i in V if V[i] is not None]
if ids:
    Pj = np.stack([V[i] for i in ids]) @ B; Pj /= np.linalg.norm(Pj, axis=1, keepdims=True)
    q = np.clip(np.round(Pj / np.array(P['scale'])), -127, 127).astype(np.int8)
    P['prints'] = base64.b64encode(base64.b64decode(P['prints']) + q.tobytes()).decode(); P['ids'] += ids
d = lambda o: json.dumps(o, separators=(',', ':'), ensure_ascii=False)
open(ROOT + '/catalog.json', 'w').write('{"sets":' + d(K['sets']) + ',"rar":' + d(K['rar']) + ',"rows":[\n' + ',\n'.join(d(r) for r in K['rows']) + '\n]}')
open(ROOT + '/prints.json', 'w').write(d(P))
print('added', len(new), 'cards;', len(ids), 'can be scanned,', len(new) - len(ids), 'have no picture upstream (search still finds them)')
