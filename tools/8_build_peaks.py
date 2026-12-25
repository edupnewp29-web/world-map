"""peaks.txt、ranges.txt → data/peaks.js"""
import json, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
rd = lambda f: [l.strip().split('|') for l in open('tools/' + f, encoding='utf8') if l.strip() and l[0] != '#']
P = [[a, b, float(x), float(y), int(h)] for a, b, x, y, h in rd('peaks.txt')]; P.sort(key=lambda p: -p[4]); R = [[a, b, float(x), float(y), float(w)] for a, b, x, y, w in rd('ranges.txt')]
open('data/peaks.js', 'w', encoding='utf8').write('window.PEAK=' + json.dumps(P, ensure_ascii=False) + ';\nwindow.RANGE=' + json.dumps(R, ensure_ascii=False) + ';')
print(len(P), len(R))
