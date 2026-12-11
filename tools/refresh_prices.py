"""Daily price refresh. Updates prices and the price date in cards.json and catalog.json; changes nothing else.
Prints UPDATED, NEEDS PUBLISH, UNCHANGED or FAILED. On FAILED no file is touched.
Run with --published after a successful publish, so a failed publish is retried next time."""
import json,os,sys,time,datetime,urllib.request as u,concurrent.futures as cf
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def get(url):
    for k in range(4):
        try: return u.urlopen(u.Request(url,headers={'User-Agent':'buylist-tracker/0.1'}),timeout=40).read()
        except Exception as e: err=e; time.sleep(2+3*k)
    raise err
def main():
    C=json.load(open(ROOT+'/cards.json')); K=json.load(open(ROOT+'/catalog.json'))
    stamp=datetime.datetime.strptime(get('https://tcgcsv.com/last-updated.txt').decode().strip()[:10],'%Y-%m-%d')
    asof=stamp.strftime('%b ')+str(stamp.day)+stamp.strftime(', %Y')
    mark=ROOT+'/tools/published.txt'
    if '--published' in sys.argv: open(mark,'w').write(C['asOf']); return print('RECORDED, live app has prices from',C['asOf'])
    if asof==C['asOf'] and '--force' not in sys.argv:
        live=open(mark).read().strip() if os.path.exists(mark) else ''
        return print('UNCHANGED, live app already has prices from',asof) if live==asof else print('NEEDS PUBLISH, files already hold prices from',asof)
    ids={g['name']:g['groupId'] for g in json.loads(get('https://tcgcsv.com/tcgplayer/3/groups'))['results']}
    need=[s[0] for s in K['sets']]; gone=[n for n in need if n not in ids]
    P={}
    def one(n): return json.loads(get(f'https://tcgcsv.com/tcgplayer/3/{ids[n]}/prices'))['results']
    with cf.ThreadPoolExecutor(4) as ex:
        for rs in ex.map(one,[n for n in need if n in ids]):
            for r in rs: P.setdefault(r['productId'],[]).append([r['subTypeName'],r['marketPrice']])
    rank={'Holofoil':0,'Normal':1,'Reverse Holofoil':2}
    pict={c['p'] for c in C['cards']}; old={}; new={}
    for r in K['rows']:
        v=sorted(P.get(r[0],[]),key=lambda a:(a[1] is None,rank.get(a[0],9)))
        if r[0] in pict: old[r[0]]=r[6][0][1] if r[6] else None; new[r[0]]=v[0][1] if v else None
        r[6]=v
    priced=sum(x is not None for x in new.values())
    if priced<.97*len(pict): return print(f'FAILED, only {priced} of {len(pict)} buylist cards came back with a price'),sys.exit(1)
    C['asOf']=asof
    d=lambda o:json.dumps(o,separators=(',',':'),ensure_ascii=False)
    cat='{"sets":'+d(K['sets'])+',"rar":'+d(K['rar'])+',"rows":[\n'+',\n'.join(d(r) for r in K['rows'])+'\n]}'
    for f,t in(('catalog.json',cat),('cards.json',d(C))):
        open(f'{ROOT}/{f}.new','w').write(t)
    for f in('catalog.json','cards.json'): json.load(open(f'{ROOT}/{f}.new')); os.replace(f'{ROOT}/{f}.new',f'{ROOT}/{f}')
    name={r[0]:r[1]+' '+r[2] for r in K['rows']}
    up=[name[p] for p in new if (old[p] or 0)<15<=(new[p] or 0)]; dn=[name[p] for p in new if (new[p] or 0)<15<=(old[p] or 0)]
    print('UPDATED to',asof,f'| {priced} of {len(pict)} priced'); print('Now $15 and up:',up or 'none'); print('Now under $15:',dn or 'none')
    if gone: print('Sets not found upstream:',gone)
try: main()
except SystemExit: raise
except Exception as e: print('FAILED,',type(e).__name__,e); sys.exit(1)
