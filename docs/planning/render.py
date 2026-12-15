"""Render the plan or run with --check to validate checked-in views. Python 3.10+."""
from pathlib import Path
import json, sys, argparse
from collections import Counter
root=Path(__file__).resolve().parent
data=json.loads((root/'plan.json').read_text(encoding='utf-8'))
steps=data['steps']
def require(ok,msg):
    if not ok: raise ValueError(msg)
def join(xs): return ', '.join(xs) or '—'
ids=[s['step'] for s in steps]
require(ids==[f'{i:03}' for i in range(1,129)],'step order')
require(Counter(s['role'] for s in steps)==dict(D=63,H=15,E=40,P=8,N=2),'roles')
require([s['phase'] for s in steps]==sorted(s['phase'] for s in steps) and len(data['phases'])==12,'phase order')
uses={}
road=['# Learning path','', 'Generated from [plan.json](plan.json). Read [the guide](README.md) before choosing work. Each row specifies a planned observation. See [dependencies](capabilities.md).','']
for i,phase in enumerate(data['phases'],1):
    road += [f'## {i:02} · {phase}','','| Step | Role | Demonstration or milestone | Tags | Acceptance |','|---|---|---|---|---|']
    group=[s for s in steps if s['phase']==i]
    require(group,phase)
    for s in group:
        n,k=s['step'],s['code']
        require(len(set(s['requires']))==len(s['requires']) and set(s['sources'])<=data['sourceIndex'].keys(), k)
        if s['role'] in 'DHE': require(s['capability'].strip(),k)
        require(k not in uses and s['accept'].strip() and s['title'].strip(),k)
        for dep in s['requires']:
            require(dep in uses,(n,dep))
            uses[dep].append(n)
        require(all(t in ids and t<n for t in s['checks']),n)
        uses[k]=[]
        road.append(f"| {n} | {s['role']} · {k} | {s['title']} | {join(s['tags'])} | {s['accept']} |")
    road.append('')
require(sum(map(len,uses.values()))==301,'direct dependency count')
cap=['# Capability and consumer index','','Generated from [plan.json](plan.json). See [roles and evidence](README.md) and [acceptance](roadmap.md). Uses are derived from direct requirements.','','| Code | Role | Capability or purpose | Step and first exercise | Requires | Used by | Prior milestone checks | Origins |','|---|---|---|---|---|---|---|---|']
for s in steps:
    cap.append('| '+' | '.join([s['code'],s['role'],s.get('capability','External consumer'),s['step']+' '+s['title'],join(s['requires']),join(uses[s['code']]),join(s['checks']),join(s['sources'])])+' |')
for name,count,title in [('sourceIndex',104,'Historical reference index'),('legacy',96,'Earlier 96-step plan')]:
    index=data[name]
    require(len(index)==count,name)
    cap+=['','## '+title,'','| Origin | Related steps |','|---|---|']
    for key,values in index.items():
        require(values and set(values)<=set(ids),key)
        cap.append(f'| {key} | {join(values)} |')
parser=argparse.ArgumentParser(description="Render the planning views or read one step without changing files.")
mode=parser.add_mutually_exclusive_group()
mode.add_argument('--check',action='store_true',help='Check both generated views without writing.')
mode.add_argument('--step',metavar='ID',help='Show one step, its direct prerequisites and consumers.')
args=parser.parse_args()
if args.step is not None:
    if hasattr(sys.stdout,'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    by_id={s['step']:s for s in steps}
    by_code={s['code']:s for s in steps}
    if args.step not in by_id: parser.error('Use a three-digit step from 001 to 128.')
    s=by_id[args.step]
    print(s['step'],s['title'],'/',s['role'],s['code'])
    print(s.get('capability','External milestone in a separate repository'))
    print('Acceptance:',s['accept'])
    print('Requires:',join([dep+' ('+by_code[dep]['step']+')' for dep in s['requires']]))
    print('Direct consumers:',join(uses[s['code']]))
    if s['checks']: print('Prior checks:',join(s['checks']))
    sys.exit(0)
for filename,lines in [('roadmap.md',road),('capabilities.md',cap)]:
    path=root/filename
    result='\n'.join(lines).rstrip()+'\n'
    if args.check: require(path.read_text(encoding='utf-8')==result,filename+' needs regeneration')
    else: path.write_text(result,encoding='utf-8')
print('Plan OK: 128 steps, 301 dependencies, 104 source entries, 96 earlier steps')
