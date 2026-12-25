"""Turn content/*.txt + open dictionaries into the JSON the site loads.

    pip install jieba pypinyin
    python tools/build_data.py

Needs vendor/cedict.json (npm: cedict-json) and vendor/hsk-complete.json
(github.com/drkameleon/complete-hsk-vocabulary); tools/fetch_vendor.sh gets both.
"""
import json, re, sys
from pathlib import Path
import jieba, logging
from pypinyin import lazy_pinyin, Style
jieba.setLogLevel(logging.ERROR)

ROOT = Path(__file__).resolve().parent.parent
C, V, OUT = ROOT/'content', ROOT/'vendor', ROOT/'site'/'data'
OUT.mkdir(parents=True, exist_ok=True)

MARKS = {'a':'āáǎà','e':'ēéěè','i':'īíǐì','o':'ōóǒò','u':'ūúǔù','ü':'ǖǘǚǜ'}
def tone(s):
    """ni3 -> nǐ"""
    m = re.fullmatch(r"([A-Za-zü:]+)([1-5])", s)
    if not m: return s
    b, t = m[1].replace('u:','ü').replace('U:','Ü').replace('v','ü'), int(m[2])
    if t == 5: return b
    low = b.lower()
    i = low.find('a')
    if i < 0: i = low.find('e')
    if i < 0 and 'ou' in low: i = low.find('o')
    if i < 0: i = max((low.rfind(c) for c in 'iouü'), default=-1)
    if i < 0: return b
    ch = MARKS[low[i]][t-1]
    return b[:i] + (ch.upper() if b[i].isupper() else ch) + b[i+1:]
def py(s): return ' '.join(tone(x) for x in s.split())

ced = {}
for e in json.loads((V/'cedict.json').read_text('utf8')):
    ced.setdefault(e['simplified'], []).append(e)
def rank(e):
    d = e['english'][0] if e['english'] else ''
    return (e['pinyin'][:1].isupper(), d.startswith(('variant of','old variant','surname','see ','used in','erhua')), -len(e['english']))
def look(w):
    es = ced.get(w)
    return sorted(es, key=rank)[0] if es else None
def clean(d):
    d = re.sub(r'\s*\(CL:[^)]*\)|\s*CL:.*$', '', d)                       # measure-word notes
    d = re.sub(r'(\S+)\|(\S+?)(\[|\b)', lambda m: m[2]+m[3], d)       # trad|simp -> simp
    d = re.sub(r'\[([a-zA-Z0-9: ,·]+)\]', lambda m: ' ('+py(m[1])+')', d)
    return re.sub(r'\s+', ' ', d).strip()
def defs(e, n=3, cap=130):
    ds = [clean(d) for d in e['english'] if not d.startswith(('CL:','Taiwan pr','also written'))]
    s = re.sub(r'\(idiom\) ?', '', '; '.join([d for d in ds if 'also pr.' not in d][:n]))
    s = re.sub(r' ([;,])', r'\1', s)
    return s if len(s) <= cap else s[:cap].rsplit(' ',1)[0].rstrip(' ;,(')+'…'

# ---- HSK lists (the 2025 revision; "newest" in the source data) ----
hsk, level = json.loads((V/'hsk-complete.json').read_text('utf8')), {}
for w in hsk:
    for l in w['level']:
        if l.startswith('newest-'): level[w['simplified']] = int(l[-1])
for w in list(ced):
    if w in level: jieba.add_word(w)

# ---- hand-written deck ----
SHORT = {'钞能力':'solving problems by throwing money at them','麒麟臂':'one hugely powerful arm','黄昏恋':'love between elderly people',
 '割韭菜':'to fleece small investors or fans again and again','酒池肉林':'wild, decadent luxury','狗带':'to be done for (said as a joke)',
 '一手遮天':'to abuse power and hide the truth from everyone','守身如玉':'to stay chaste or untainted','望子成龙':'to want one\'s child to succeed',
 '锲而不舍':'to persevere, chipping away at something','讹人':'to extort or scam someone','夺嫡':'to fight for the position of heir',
 '夜不能寐':'unable to sleep at night','搅动风云':'to cause upheaval on a big stage','忍辱负重':'to endure humiliation for a greater cause'}
# CC-CEDICT lists another sense first, or only points elsewhere, so the study page leaves its line out
NO_DICT = {'敷衍','忽悠','无可厚非','机不可失','狗带','格局'}
OVERRIDE = {'天选之子':'tiān xuǎn zhī zǐ','大难临头':'dà nàn lín tóu','讹人':'é rén','噱头':'xué tóu','抠门':'kōu mén','梭哈':'suō hā','相看两厌':'xiāng kàn liǎng yàn',
 '命不久矣':'mìng bù jiǔ yǐ','有的放矢':'yǒu dì fàng shǐ','不了了之':'bù liǎo liǎo zhī','为富不仁':'wéi fù bù rén','至死方休':'zhì sǐ fāng xiū'}
def pinyin(w):
    if w in OVERRIDE: return OVERRIDE[w]
    e = look(w)
    if e and len(e['pinyin'].split()) == len(w): return py(e['pinyin']).lower()
    return ' '.join(lazy_pinyin(w, style=Style.TONE))

src = {}
for line in (C/'sources.tsv').read_text('utf8').splitlines():
    k, v, t = line.split('\t'); src[k] = {'v': v, 't': t}

def parse(fn):
    for block in re.split(r'^# ', (C/fn).read_text('utf8'), flags=re.M)[1:]:
        head, *rest = block.strip().splitlines()
        w, _, k = (x.strip() for x in head.partition('|'))
        f = {l[0]: l[3:].strip() for l in rest if l.strip()}
        yield w, k, f

# ---- glosses for the tappable words: hand-checked readings first, then the dictionary ----
cuts = {c.replace('|', ''): c.split('|') for c in (C/'cuts.txt').read_text('utf8').split()}
fixed, spots = {}, []
for line in (C/'glosses.txt').read_text('utf8').splitlines():
    if not line.strip() or line[0] == '#': continue
    k, p, d = line.split('|', 2)
    m = re.fullmatch(r'(.*)\[(.+)\](.*)', k)
    if m: spots.append((m[1], m[2], m[3], [p, d]))
    else: fixed[k] = [p, d]
known = lambda t: t in fixed or t in ced
gloss, variants, unsure, used, cut_used = {}, {}, {}, set(), set()

def cut_words(part):
    """Forced cuts first, then jieba, then longest dictionary match for anything still unknown."""
    pat = '|'.join(map(re.escape, sorted(cuts, key=len, reverse=True)))
    for piece in re.split(f'({pat})', part):
        if piece in cuts: cut_used.add(piece); yield from cuts[piece]; continue
        for t in jieba.cut(piece):
            if known(t) or not re.search(r'[\u4e00-\u9fff]', t) or len(t) == 1: yield t; continue
            j = 0
            while j < len(t):
                n = next((n for n in range(len(t)-j, 1, -1) if known(t[j:j+n])), 1)
                yield t[j:j+n]; j += n

def read(t, before, after):
    """[pinyin, meaning] of a word where it stands."""
    for a, w, b, g in spots:
        if w == t and before.endswith(a) and after.startswith(b): used.add((a, w, b)); return g
    if t in fixed: return fixed[t]
    es = ced.get(t)
    if not es: return None
    if len({e['pinyin'].lower() for e in es}) > 1: unsure.setdefault(t, []).append(before[-4:]+'['+t+']'+after[:4])
    e = look(t)
    return [py(e['pinyin']), defs(e, 3, 90)]

def toks(s, w):
    out, pos = [], 0
    for i, part in enumerate(s.split(w)):
        if i: out.append(w); pos += len(w)
        for t in cut_words(part):
            assert s.startswith(t, pos), (s, t)
            g = read(t, s[:pos], s[pos+len(t):]); pos += len(t)
            if g:                                    # a second reading of the same word gets its own key: 还~1
                v = variants.setdefault(t, [])
                if g not in v: v.append(g)
                k = t if v.index(g) == 0 else f'{t}~{v.index(g)}'
                gloss[k] = g; t = k
            out.append(t)
    return '|'.join(out)

# practice sentences: new situations that never appear on the study page
drill = {}
for fn in sorted(C.glob('practice-*.txt')):
    for block in re.split(r'^# ', fn.read_text('utf8'), flags=re.M)[1:]:
        w, *ls = block.strip().splitlines()
        drill[w.strip()] = {m: [[x.strip() for x in l[1:].split('||')] for l in ls if l[:1] == m] for m in '+-'}

deck, errs = [], []
def pair(s): a, b = s.split('||'); return a.strip(), b.strip()
for fn in ('deck-channel.txt', 'deck-hsk.txt', 'deck-two.txt'):
    for w, k, f in parse(fn):
        zh, en = pair(f['s']); ten, tzh = pair(f['t']); bad, why = pair(f['b'])
        xs = [x.strip().split('=') for x in f['x'].split(';')]
        sents = [x.strip() for x in re.findall(r'[^。！？]+[。！？]?[”’]?', f['p'])]
        q, b = drill.get(w, {'+': [], '-': []}).values()
        for ok, m in ((zh.count(w)==1,'sentence'),(any(w in x for x in sents),'paragraph'),(len(q)==3 and all(len(x)==2 and x[0].count(w)==1 for x in q),'practice sentences'),(len(b)==3 and all(len(x)==2 and w in x[0] for x in b),'practice misuses'),(len({x[0] for x in q+b}|{zh,tzh,bad})==9 and not any(x[0] in f['p'] for x in q),'repeated sentence'),(w in tzh,'model'),(w in bad,'misuse'),(len(xs)==3,'lookalikes'),(not k or k in src,'source')):
            if not ok: errs.append(f'{w}: {m}')
        e = look(w)
        deck.append({'w': w, 'p': pinyin(w), 'tr': e['traditional'] if e else '', 'g': SHORT.get(w) or f['d'].split(';')[0].strip(), 'd': f['d'],
            'dict': defs(e, 4, 200) if e and w not in NO_DICT else '', 'n': f['n'], 's': toks(zh, w), 'e': en, 'para': toks(f['p'], w), 'q': q, 'b': b,
            'te': ten, 'tz': tzh, 'x': xs, 'bad': bad, 'why': why, 'src': src.get(k), 'l': level.get(w, 0), 'k': 'ch' if k else 'hsk'})
stale = [f'{a}[{w}]{b}' for a, w, b, _ in spots if (a, w, b) not in used]
if unsure: print('Words with more than one reading and no entry in glosses.txt:', unsure)
if '-v' in sys.argv and set(cuts) - cut_used: print('Unused cuts:', set(cuts) - cut_used)
if stale and '-v' in sys.argv: print('Unused context rules:', stale)
errs += [f'{w}: not in any deck' for w in drill if w not in {d['w'] for d in deck}]
if errs: sys.exit('Deck problems:\n'+'\n'.join(errs))
# channel and exam phrases, long and short, take turns, so sorting opens mixed
def turns(*ls):
    ls = [l for l in ls if l]; total = sum(map(len, ls))
    order = sorted(((i+.5)/len(l), k, i) for k, l in enumerate(ls) for i in range(len(l)))
    return [ls[k][i] for _, k, i in order]
short = lambda d: len(d['w']) == 2
deck = turns(*[[d for d in deck if d['k']==k and short(d)==t] for k in ('ch','hsk') for t in (False, True)])
inDeck = {d['w'] for d in deck}

# ---- word bank: every HSK 6 and 7-9 entry not already in the deck ----
freq = {w['simplified']: w.get('frequency') or 99999 for w in hsk}
bank = []
fix = {l.split('|')[0]: l.split('|')[1:] for l in (C/'bank.txt').read_text('utf8').splitlines() if l and l[0] != '#'}
for w, l in level.items():
    if l < 6 or w in inDeck or len(w) < 2: continue
    e = look(w)
    if not e: continue
    p, d = fix.get(w) or (pinyin(w), defs(e, 3, 110))
    bank.append([w, p, d, l])
bank.sort(key=lambda b: freq.get(b[0], 99999))
# The commonest words are likely known already, so they go last. Long and two-character words alternate.
long = [b for b in bank if len(b[0]) > 3] + [b for b in bank if len(b[0]) == 3]
two = [b for b in bank if len(b[0]) == 2 and b[3] == 7]
rest = two[:700] + [b for b in bank if len(b[0]) == 2 and b[3] == 6]
two = two[700:]
n = len(long) * 2
bank = turns(long, two[:n]) + two[n:] + rest

# ---- dictionary for the transcript reader ----
JF = jieba.dt.FREQ
dic = []
for w, es in ced.items():
    if not re.fullmatch(r'[\u4e00-\u9fff]{2,8}', w): continue
    e = look(w)
    if len(w) < 4 and not JF.get(w) and w not in level: continue
    p, d = fix.get(w) or fixed.get(w) or (py(e['pinyin']), defs(e, 2, 70))
    dic.append([w, p, d, JF.get(w, 0) or 0, level.get(w, 0), int(e['pinyin'][:1].isupper())])

def dump(name, rows):
    (OUT/name).write_text('[\n'+',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',',':')) for r in rows)+'\n]\n', 'utf8')
dump('deck.json', deck); dump('bank.json', bank); dump('dict.json', dic)
dump('gloss.json', [[k]+v for k, v in gloss.items()])
print(len(deck),'deck |',len(bank),'bank |',len(gloss),'glosses |',len(dic),'dictionary')
if '-v' in sys.argv:
    for d in deck: print(d['w'], '|', d['p'], '|', d['g'])
