# Erzeugt aus den Fontsource-Dateien (OFL) TTFs fuer den PDF-Export und WOFF2 fuer die Oberflaeche.
import base64, os
from fontTools.merge import Merger
from fontTools.ttLib import TTFont
src='node_modules/@fontsource/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-'
cov=None
os.makedirs('build-tmp',exist_ok=True)
for w in (400,600,700):
    parts=[]
    for s in ('latin','latin-ext'):
        f=TTFont(f'{src}{s}-{w}-normal.woff2'); f.flavor=None
        for t in ('GSUB','GPOS','GDEF','STAT','fvar'):
            if t in f: del f[t]
        p=f'build-tmp/{s}-{w}.ttf'; f.save(p); parts.append(p)
    m=Merger().merge(parts)
    c=set(m.getBestCmap()); cov=c if cov is None else cov&c
    if w in (400,700):
        m.save(f'build-tmp/m{w}.ttf')
        b=base64.b64encode(open(f'build-tmp/m{w}.ttf','rb').read()).decode()
        open(f'src/fonts/pdf{w}.ts','w').write(f'// Atkinson Hyperlegible Next {w}, OFL 1.1, erzeugt von scripts/fonts.py\nexport default "{b}";\n')
        print(w,len(b))
r=[]
for c in sorted(cov):
    if r and r[-1][1]==c-1: r[-1][1]=c
    else: r.append([c,c])
open('src/fonts/coverage.ts','w').write('export const COVERAGE: [number, number][] = '+str([tuple(x) for x in r]).replace('(','[').replace(')',']')+';\n')
for ch in 'äößğşıİłčžćńőșțễ–−…·✓●':
    print(ch, ord(ch) in cov, end=' ')
