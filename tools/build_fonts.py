"""Cut LXGW WenKai (OFL) down to the characters the site shows large.
Usage: python tools/build_fonts.py <lxgw-wenkai-webfont package dir>"""
import json, re, sys, io, glob, tempfile, os
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools import subset, merge
ROOT = Path(__file__).resolve().parent.parent
pkg, D, F = Path(sys.argv[1]), ROOT/'site/data', ROOT/'site/fonts'
han = lambda s: set(re.findall(r'[\u4e00-\u9fff]', s))
deck = json.loads((D/'deck.json').read_text('utf8'))
core = han(''.join(d['w']+''.join(x[0] for x in d['x']) for d in deck)) | han('对错再来正认填辨打用今天练习发现词库添加')
rest = han(''.join(b[0] for b in json.loads((D/'bank.json').read_text('utf8')))) - core
def cut(chars, name):
    tmp, parts, left = tempfile.mkdtemp(), [], set(map(ord, chars))
    for f in sorted(glob.glob(str(pkg/'files/lxgwwenkai-regular-*.woff2'))):
        t = TTFont(f); hit = left & set(t.getBestCmap())
        if not hit: continue
        left -= hit
        o = subset.Options(); o.layout_features = []; o.hinting = False; o.notdef_outline = True; o.drop_tables += ['GSUB','GPOS','GDEF','vhea','vmtx','VORG','BASE']
        s = subset.Subsetter(o); s.populate(unicodes=hit); s.subset(t); t.flavor = None
        p = os.path.join(tmp, f'{len(parts)}.ttf'); t.save(p); parts.append(p)
    m = merge.Merger().merge(parts); m.flavor = 'woff2'; m.save(F/name)
    print(name, len(chars), 'chars', (F/name).stat().st_size//1024, 'KB', 'missing', ''.join(map(chr, left)))
    return ','.join('U+%X' % ord(c) for c in sorted(chars))
a, b = cut(core, 'kai-core.woff2'), cut(rest, 'kai-bank.woff2')
face = "@font-face{font-family:Kai;src:url(%s) format('woff2');font-display:swap;unicode-range:%s}\n"
(F/'fonts.css').write_text(face % ('kai-core.woff2', a) + face % ('kai-bank.woff2', b) +
 "@font-face{font-family:Onest;src:url(onest-latin.woff2) format('woff2');font-weight:100 900;font-display:swap;unicode-range:U+0-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212}\n"
 "@font-face{font-family:Onest;src:url(onest-latin-ext.woff2) format('woff2');font-weight:100 900;font-display:swap;unicode-range:U+100-130,U+132-151,U+154-2BA,U+1E00-1E9F}\n", 'utf8')
