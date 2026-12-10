#!/usr/bin/env python3
"""
plc2st.py - Chuyen file HTML ladder (Mitsubishi, kieu GX Works export) sang
Structured Text IEC 61131-3 (CODESYS).

Dung:
    python plc2st.py AUTO.html -o AUTO.st --gvl GVL_Devices.st [--il AUTO.csv]

--il : file CSV danh sach lenh (IL) cua cung chuong trinh, dung de kiem tra
       tu dong (so sanh logic tung cuon day bang bang chan tri).

Cach hieu ma tran:
  * moi <td> la 1 o, moi hau to UP/DOWN trong ten anh la doan day doc o MEP TRAI cua o
  * cot 0 la thanh cai trai
  * nut = mep trai cua o (hang r, cot c); day doc noi cac nut cung cot
  * gia tri nut cot c+1 = OR cua (gia tri nut ben trai AND tiep diem/day) -> lan truyen theo cot
"""
import re, sys, csv, html, argparse, itertools, random
from collections import OrderedDict

T_UNIT_MS = 100          # FX5U: OUT Tn Kx -> don vi 100 ms
NCOL = 12
BOOL_PREFIX = ('X', 'Y', 'M', 'L', 'S', 'B', 'F', 'SM', 'SB')
INT_PREFIX = ('D', 'W', 'R', 'SD', 'SW')

# ---------------------------------------------------------------- bieu thuc
TRUE, FALSE = ('c', True), ('c', False)
def V(n): return ('v', n)
def NOT(x):
    if x == TRUE: return FALSE
    if x == FALSE: return TRUE
    t = x[0]
    if t == 'not': return x[1]
    if t == 'and': return OR(*[NOT(y) for y in x[1]])
    if t == 'or': return AND(*[NOT(y) for y in x[1]])
    return ('not', x)
def _flat(kind, xs, absorb, ident):
    out = []
    for x in xs:
        if x == absorb: return absorb
        if x == ident: continue
        for y in (x[1] if x[0] == kind else [x]):
            if y not in out: out.append(y)
    if not out: return ident
    return out[0] if len(out) == 1 else (kind, out)
def AND(*xs): return _flat('and', xs, FALSE, TRUE)
def OR(*xs): return _flat('or', xs, TRUE, FALSE)

def ev(x, env):
    t = x[0]
    if t == 'c': return x[1]
    if t == 'v': return env[x[1]]
    if t == 'not': return not ev(x[1], env)
    if t == 'and': return all(ev(y, env) for y in x[1])
    return any(ev(y, env) for y in x[1])
def vars_of(x, s):
    if x[0] == 'v': s.add(x[1])
    elif x[0] == 'not': vars_of(x[1], s)
    elif x[0] in ('and', 'or'):
        for y in x[1]: vars_of(y, s)
    return s
def equivalent(a, b):
    vs = sorted(vars_of(a, set()) | vars_of(b, set()))
    if len(vs) <= 16: combos = itertools.product([False, True], repeat=len(vs))
    else: combos = ([random.random() < .5 for _ in vs] for _ in range(1 << 16))
    return all(ev(a, dict(zip(vs, c))) == ev(b, dict(zip(vs, c))) for c in combos)

RELOPS = ('=', '<>', '>=', '<=', '>', '<')
RELRE = re.compile(r'^(LD|AND|OR)(=|<>|>=|<=|>|<)$')
def cmp_var(rel, a, b): return V('CMP:%s:%s:%s' % (rel, a, b))

# ---------------------------------------------------------------- doc HTML
BASES = ['HLINE', 'BLANK', 'LDI', 'LDP', 'LDF', 'LD', 'INV', 'COIL', 'COMMAND',
         'ARG', 'END', 'MCNAME', 'MCNESTNO']
def split_img(name):
    for b in BASES:
        if name.startswith(b):
            rest = name[len(b):]
            return b, ('UP' in rest), ('DOWN' in rest)
    raise ValueError('ten anh la: ' + name)

def load_html(path):
    h = open(path, encoding='utf-8-sig').read()
    items, cur, warn = [], None, []
    for rc, body in re.findall(r'<tr(?: class="([^"]*)")?>(.*?)</tr>', h, re.S):
        if rc == 'trInitial': continue
        if rc == 'trNote':
            m = re.search(r'title="([^"]*)"', body)
            items.append(('note', html.unescape(m.group(1)) if m else ''))
            continue
        step, row = None, []
        for cls, inner in re.findall(r'<td class="([A-Z_]+)"[^>]*>(.*?)</td>', body, re.S):
            if cls == 'POINTER': continue
            if cls == 'STEPNO':
                m = re.search(r'class="step">([^<]*)', inner); step = m.group(1) if m else None
                continue
            img = re.search(r'data-symbol="([A-Z]+)"', inner) or re.search(r'img/([A-Z]+)\.png', inner)
            dev = re.search(r'<span class="device_\w+">([^<]*)', inner)
            cmd = re.search(r'class="Command">([^<]*)', inner)
            if cmd: cmd = re.match('(.*)', html.unescape(cmd.group(1)), re.S)
            com = re.search(r'class="comment" title="([^"]*)"', inner)
            row.append((img.group(1) if img else cls, dev.group(1) if dev else None,
                        cmd.group(1) if cmd else None,
                        html.unescape(com.group(1)) if com else ''))
        if step:
            cur = {'step': step, 'rows': []}; items.append(('rung', cur))
        if len(row) == NCOL:
            if cur is not None: cur['rows'].append(row)
        elif not any(c[0].startswith('MCN') for c in row):
            warn.append('hang co %d o (bo qua): %s' % (len(row), [c[0] for c in row][:4]))
    return items, warn

def solve_rung(rows):
    """tra ve danh sach dau ra [(kind, dev, args, expr)] theo thu tu hang->cot"""
    R, par = len(rows), {}
    def f(x):
        par.setdefault(x, x)
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    def u(a, b): par[f(a)] = f(b)
    edges, outs = [], []
    for r, row in enumerate(rows):
        for c, (nm, dev, cmd, _) in enumerate(row):
            base, up, dn = split_img(nm)
            if c == 0: u((r, 0), (0, 0))           # thanh cai trai
            else:
                if up and r > 0: u((r, c), (r - 1, c))
                if dn and r < R - 1: u((r, c), (r + 1, c))
            if base == 'HLINE': edges.append((c, (r, c), (r, c + 1), ('w',)))
            elif base == 'LD': edges.append((c, (r, c), (r, c + 1), ('x', V(dev))))
            elif base == 'LDI': edges.append((c, (r, c), (r, c + 1), ('x', NOT(V(dev)))))
            elif base == 'LDP': edges.append((c, (r, c), (r, c + 1), ('x', V('R:' + dev))))
            elif base == 'LDF': edges.append((c, (r, c), (r, c + 1), ('x', V('F:' + dev))))
            elif base == 'INV': edges.append((c, (r, c), (r, c + 1), ('i',)))
            elif base == 'COMMAND' and cmd in RELOPS:
                a2 = [d for (n2, d, _, _) in row[c + 1:c + 3] if n2 == 'ARG']
                edges.append((c, (r, c), (r, c + 3), ('x', cmp_var(cmd, a2[0], a2[1]))))
    val = {f((0, 0)): TRUE}
    for c in range(NCOL):
        acc = {}
        for ec, a, b, e in edges:
            if ec != c: continue
            s = val.get(f(a), FALSE)
            if s == FALSE: continue
            t = s if e[0] == 'w' else NOT(s) if e[0] == 'i' else AND(s, e[1])
            acc[f(b)] = OR(acc.get(f(b), FALSE), t)
        for k, v in acc.items(): val[k] = OR(val.get(k, FALSE), v)   # canh rong nhieu cot den nut o lan lap khac
        # (ket qua cot c+1 chi phu thuoc cot c nen cap nhat tung cot la dung)
    for r, row in enumerate(rows):
        for c, (nm, dev, cmd, _) in enumerate(row):
            base = split_img(nm)[0]
            e = val.get(f((r, c)), FALSE)
            if base == 'COIL': outs.append(('OUT', dev, [], e))
            elif base == 'COMMAND' and cmd not in RELOPS:
                args = [d for (n2, d, _, _) in row[c + 1:] if n2 == 'ARG']
                outs.append((cmd, args[0] if args else None, args[1:], e))
    return outs

# ---------------------------------------------------------------- doc IL (CSV)
def read_text(path):
    raw = open(path, 'rb').read()
    if raw[:2] in (b'\xff\xfe', b'\xfe\xff'): return raw.decode('utf-16')
    if raw[:3] == b'\xef\xbb\xbf': return raw.decode('utf-8-sig')
    for enc in ('utf-8', 'utf-16', 'cp1252'):
        try: return raw.decode(enc)
        except Exception: pass
    return raw.decode('latin-1')

def load_records(path):
    """doc CSV GX Works3 -> danh sach ban ghi {step,line,op,dev,args}; dong chu thich co op rong"""
    txt = read_text(path).replace('\r\n', '\n')
    lines = txt.split('\n')
    delim = '\t' if '\t' in lines[2] else ','
    recs = []
    for r in csv.reader(lines, delimiter=delim):
        if r and r[0] == 'Step No.': start = True; continue
        if len(r) < 4 or r[0] in ('', ) and not r[3] and not r[2] and not r[1]: continue
        step, line, op, dev = r[0], r[1].strip(), r[2].strip().upper(), r[3].strip()
        if line: recs.append({'step': step, 'line': line, 'op': '', 'dev': '', 'args': []})
        if op: recs.append({'step': step, 'line': '', 'op': op, 'dev': dev, 'args': []})
        elif dev and recs and recs[-1]['op']: recs[-1]['args'].append(dev)
    return recs

def load_il(path):
    return [[r['op'], r['dev'], r['args']] for r in load_records(path) if r['op']]

def run_il(ins):
    st, outs, last_out = [], [], False
    LD = {'LD': lambda d: V(d), 'LDI': lambda d: NOT(V(d)),
          'LDP': lambda d: V('R:' + d), 'LDF': lambda d: V('F:' + d)}
    OP = {'AND': ('and', LD['LD']), 'ANI': ('and', LD['LDI']), 'ANDP': ('and', LD['LDP']),
          'ANDF': ('and', LD['LDF']), 'OR': ('or', LD['LD']), 'ORI': ('or', LD['LDI']),
          'ORP': ('or', LD['LDP']), 'ORF': ('or', LD['LDF'])}
    for op, dev, args in ins:
        m = RELRE.match(op)
        if m:
            kind, rel = m.groups(); x = cmp_var(rel, dev, args[0])
            if kind == 'LD':
                if last_out: st = []
                st.append(x); last_out = False
            elif kind == 'AND': st[-1] = AND(st[-1], x)
            else: st[-1] = OR(st[-1], x)
            continue
        if op in LD:
            if last_out: st = []
            st.append(LD[op](dev)); last_out = False
        elif op in OP:
            k, fn = OP[op]; x = fn(dev); st[-1] = AND(st[-1], x) if k == 'and' else OR(st[-1], x)
        elif op == 'ORB': b = st.pop(); st[-1] = OR(st[-1], b)
        elif op == 'ANB': b = st.pop(); st[-1] = AND(st[-1], b)
        elif op == 'INV': st[-1] = NOT(st[-1])
        elif op in ('OUT', 'MC', 'SET', 'RST'):
            outs.append((op, dev, args, st[-1] if st else TRUE)); last_out = True
        elif op == 'MCR': outs.append((op, dev, args, TRUE)); last_out = True
        elif op == 'END': pass
        else: raise ValueError('lenh IL chua ho tro: ' + op)
    return outs

# ---------------------------------------------------------------- toi uu (Espresso / pyeda)
MAX_OPT_VARS = 14        # so bien toi da cho moi bieu thuc de toi uu (bang chan tri 2^n)

def lits(x):
    if x[0] == 'v': return 1
    if x[0] == 'not': return lits(x[1])
    if x[0] in ('and', 'or'): return sum(lits(y) for y in x[1])
    return 0

def _factor(cubes):
    """cubes: list[list[(ten, duong)]] -> cay bieu thuc, rut gon thua so chung"""
    def lit(l): return V(l[0]) if l[1] else NOT(V(l[0]))
    if len(cubes) == 1: return AND(*[lit(l) for l in cubes[0]])
    cnt = {}
    for c in cubes:
        for l in c: cnt[l] = cnt.get(l, 0) + 1
    best = max(cnt, key=lambda k: (cnt[k], k[0]), default=None)
    if best is None or cnt[best] < 2:
        return OR(*[AND(*[lit(l) for l in c]) for c in cubes])
    a = [[l for l in c if l != best] for c in cubes if best in c]
    b = [c for c in cubes if best not in c]
    left = AND(lit(best), _factor(a)) if all(a) else lit(best)
    return OR(left, _factor(b)) if b else left

def espresso_opt(x):
    """Toi thieu hoa bieu thuc bang Espresso (pyeda). Tra ve (cay moi, da_doi)."""
    from pyeda.inter import exprvar, And as PA, Or as PO, Not as PN, expr2truthtable, espresso_tts
    vs = sorted(vars_of(x, set()))
    if not vs or len(vs) > MAX_OPT_VARS: return x
    pv = {n: exprvar('v%d' % i) for i, n in enumerate(vs)}
    back = {'v%d' % i: n for i, n in enumerate(vs)}
    def cv(y):
        t = y[0]
        if t == 'v': return pv[y[1]]
        if t == 'not': return PN(cv(y[1]))
        if t == 'and': return PA(*[cv(z) for z in y[1]])
        if t == 'or': return PO(*[cv(z) for z in y[1]])
        raise ValueError(y)
    # hang so?
    rows = [ev(x, dict(zip(vs, c))) for c in itertools.product([False, True], repeat=len(vs))]
    if all(rows): return TRUE
    if not any(rows): return FALSE
    tt = expr2truthtable(cv(x))
    r = espresso_tts(tt)[0]
    def cube(e):
        ls = e.xs if e.ASTOP == 'and' else [e]
        return [(back[str(l.inputs[0])], not str(l).startswith('~')) for l in ls]
    cubes = [cube(t) for t in (r.xs if r.ASTOP == 'or' else [r])]
    return _factor(cubes)

def optimize(x):
    """chon dang ngan hon (so tiep diem) giua ban goc va ban Espresso; luon kiem tra tuong duong"""
    try:
        y = espresso_opt(x)
    except ImportError:
        raise
    except Exception:
        return x
    if lits(y) < lits(x) and equivalent(x, y): return y
    return x

# ---------------------------------------------------------------- IL -> items (khong can HTML)
def devs_in(tok):
    m = re.fullmatch(r'K(\d)M(\d+)', tok)
    if m: return {'M%d' % (int(m.group(2)) + i) for i in range(4 * int(m.group(1)))}
    return {tok}

def var_devices(name):
    if name.startswith('CMP:'):
        s = set()
        for t in name.split(':')[2:]: s |= devs_in(t)
        return s
    return {name[2:] if name[:2] in ('R:', 'F:') else name}

def writes_of(op, dev, args):
    """thiet bi bi ghi boi 1 lenh ngo ra"""
    if op in ('OUT', 'SET', 'RST', 'PLS', 'PLF', 'FF'): return [dev]
    if op == 'MC': return args[:1]
    b = op[:-1] if op.endswith('P') and op[:-1] in DATAOPS else op
    if b in DATAOPS:
        ops = [dev] + list(args)
        return [ops[0]] if b in ('INC', 'DEC') else ops[-1:]
    return []

def subst(x, name, S):
    t = x[0]
    if t == 'v': return S if x[1] == name else x
    if t == 'not': return NOT(subst(x[1], name, S))
    if t in ('and', 'or'): return (AND if t == 'and' else OR)(*[subst(y, name, S) for y in x[1]])
    return x

def finalize_rung(rung):
    """bo cac ban chup (SNAP) khong can thiet: chi giu khi mot ngo ra truoc ghi len thiet bi ma
    dieu kien da chup con dung o ngo ra sau (khac nhau giua 'doc luc MPS' va 'doc luc ngo ra')"""
    outs, i = rung['outs'], 0
    while i < len(outs):
        if outs[i][0] != 'SNAP': i += 1; continue
        _, name, _, S = outs[i]
        use = [j for j in range(i + 1, len(outs)) if name in vars_of(outs[j][3], set())]
        written = set()
        for j in range(i + 1, max(use) if use else i + 1): written |= set(writes_of(*outs[j][:3]))
        devs = set()
        for v in vars_of(S, set()): devs |= var_devices(v)
        if not use or not (devs & written):
            for j in range(i + 1, len(outs)):
                o = outs[j]; outs[j] = (o[0], o[1], o[2], subst(o[3], name, S))
            del outs[i]
        else: i += 1

def records_to_items(recs, snap=True):
    """Chay may xep chong IL (gom MPS/MRD/MPP), tach rung theo LD sau dau ra. -> items cho Gen"""
    LDM = {'LD': lambda d: V(d), 'LDI': lambda d: NOT(V(d)), 'LDP': lambda d: V('R:' + d), 'LDF': lambda d: V('F:' + d)}
    ANDM = {'AND': 'LD', 'ANI': 'LDI', 'ANDP': 'LDP', 'ANDF': 'LDF'}
    ORM = {'OR': 'LD', 'ORI': 'LDI', 'ORP': 'LDP', 'ORF': 'LDF'}
    items, st, mps, cur, last_out = [], [], [], None, False
    uses, nsnap = {}, 0
    def new_rung(step):
        nonlocal cur, st, mps, last_out, uses, nsnap
        if cur is not None and snap: finalize_rung(cur)
        cur = {'step': step, 'outs': []}; items.append(('rung', cur)); st, mps, last_out = [], [], False
        uses, nsnap = {}, 0
    for rc in recs:
        op, dev, args, step = rc['op'], rc['dev'], rc['args'], rc['step']
        if not op:
            items.append(('note', re.sub(r'^[\s.>]+', '', rc['line']) if not rc['line'].startswith('[Title]') else rc['line']))
            continue
        m = RELRE.match(op)
        if op in LDM or (m and m.group(1) == 'LD'):
            if cur is None or (last_out and not mps): new_rung(step)
            st.append(LDM[op](dev) if op in LDM else cmp_var(m.group(2), dev, args[0]))
        elif m or op in ANDM or op in ORM:
            if m: x, k = cmp_var(m.group(2), dev, args[0]), m.group(1)
            elif op in ANDM: x, k = LDM[ANDM[op]](dev), 'AND'
            else: x, k = LDM[ORM[op]](dev), 'OR'
            st[-1] = AND(st[-1], x) if k == 'AND' else OR(st[-1], x)
        elif op == 'ORB': b = st.pop(); st[-1] = OR(st[-1], b)
        elif op == 'ANB': b = st.pop(); st[-1] = AND(st[-1], b)
        elif op == 'INV': st[-1] = NOT(st[-1])
        elif op == 'MPS':
            S = st[-1]
            if snap and S != TRUE and cur is not None:      # gia tri luu o MPS doc 1 lan luc nay
                name = 'S_%s_%d' % (cur['step'], nsnap); nsnap += 1
                cur['outs'].append(('SNAP', name, [], S)); mps.append(V(name))
            else: mps.append(S)
        elif op == 'MRD': st[-1] = mps[-1]
        elif op == 'MPP': st[-1] = mps.pop()
        elif op in ('MCR', 'END'):
            new_rung(step); cur['outs'].append((op, dev, args, TRUE)); cur = None
        else:                                   # lenh ngo ra: OUT/SET/RST/MC/MOV/...
            if cur is None: new_rung(step)
            S = st[-1] if st else TRUE
            cond, outs = S, cur['outs']
            if snap and S != TRUE:
                u = uses.get(id(S))
                if u is None: uses[id(S)] = {'S': S, 'idx': len(outs), 'name': None}
                else:
                    if u['name'] is None:      # lan dung thu 2 cua cung 1 ket qua logic -> chup lai luc dau
                        u['name'] = 'S_%s_%d' % (cur['step'], nsnap); nsnap += 1
                        at = u['idx']; outs.insert(at, ('SNAP', u['name'], [], S))
                        o = outs[at + 1]; outs[at + 1] = (o[0], o[1], o[2], V(u['name']))
                        for u2 in uses.values():
                            if u2 is not u and u2['idx'] >= at: u2['idx'] += 1
                    cond = V(u['name'])
            outs.append((op, dev, args, cond)); last_out = True
    if cur is not None and snap: finalize_rung(cur)
    return items

# ---------------------------------------------------------------- sinh ST
def dev_key(d):
    m = re.match(r'([A-Z]+)(\d+)', d)
    return (m.group(1), int(m.group(2))) if m else (d, 0)
def dev_type(d):
    p = re.match(r'[A-Z]+', d).group(0)
    if p in BOOL_PREFIX: return 'BOOL'
    if p in INT_PREFIX: return 'INT'
    return None
def cmt(s): return ' '.join(s.split()).replace('*)', '* )').replace('(*', '( *')

DATAOPS = {'MOV': (2, lambda s, d: '%s := %s;' % (d, s)),
           'INC': (1, lambda d: '%s := %s + 1;' % (d, d)), 'DEC': (1, lambda d: '%s := %s - 1;' % (d, d)),
           'ADD': (3, lambda a, b, d: '%s := %s + %s;' % (d, a, b)), 'SUB': (3, lambda a, b, d: '%s := %s - %s;' % (d, a, b)),
           'MUL': (3, lambda a, b, d: '%s := %s * %s;' % (d, a, b))}

class Gen:
    def __init__(self, items, opt=True):
        self.items, self.warn = items, []
        self.timers = set()
        self.stat = [0, 0, 0]      # [so bieu thuc doi, literal truoc, literal sau]
        for k, v in items:
            if k == 'rung':
                if 'outs' not in v: v['outs'] = solve_rung(v['rows'])
                if opt:
                    new = []
                    for kind, dev, args, e in v['outs']:
                        e2 = optimize(e)
                        self.stat[1] += lits(e); self.stat[2] += lits(e2); self.stat[0] += (e2 != e)
                        new.append((kind, dev, args, e2))
                    v['outs'] = new
                for kind, dev, args, e in v['outs']:
                    if kind == 'OUT' and dev and dev.startswith('T'): self.timers.add(dev)
        self.comments, self.written, self.used = {}, set(), set()

    def name(self, n, step, edges):
        if n[:2] in ('R:', 'F:'):
            d = n[2:]; key = ('RT' if n[0] == 'R' else 'FT', step, d)
            edges[key] = d
            return '%s_%s_%s.Q' % (key[0], step, d)
        if n.startswith('CMP:'): return self.cmp_text(n)
        if n in self.timers: return 'TON_%s.Q' % n
        if not re.fullmatch(r'S_\d+_\d+', n): self.used.add(n)    # bien chup MPS la bien cuc bo
        return n

    def operand(self, s):
        if re.fullmatch(r'K-?\d+', s): return s[1:]
        if re.fullmatch(r'H[0-9A-F]+', s): return '16#' + s[1:]
        if re.fullmatch(r'\d+', s): return s
        self.used.add(s); return s

    def cmp_text(self, n):
        _, rel, a, b = n.split(':')
        for x, y in ((a, b), (b, a)):      # KnMx so voi 0: OR cac bit
            m = re.fullmatch(r'K(\d)M(\d+)', x)
            if m and y in ('0', 'K0') and rel in ('=', '<>'):
                first, nb = int(m.group(2)), 4 * int(m.group(1))
                bits = [self.name('M%d' % (first + i), 0, OrderedDict()) for i in range(nb)]
                s = ' OR '.join(bits)
                return '(' + s + ')' if rel == '<>' else 'NOT (' + s + ')'
        if re.fullmatch(r'K\dM\d+', a) or re.fullmatch(r'K\dM\d+', b):
            self.warn.append('so sanh %s chua ho tro, can ham ghep bit' % n); return 'FALSE (* TODO %s *)' % n
        return '(%s %s %s)' % (self.operand(a), rel, self.operand(b))

    def fmt(self, x, step, edges, ctx=None):
        t = x[0]
        if t == 'c': return 'TRUE' if x[1] else 'FALSE'
        if t == 'v': return self.name(x[1], step, edges)
        if t == 'not': return 'NOT ' + self.fmt(x[1], step, edges, 'not')
        parts = [self.fmt(y, step, edges, t) for y in x[1]]
        s = (' AND ' if t == 'and' else ' OR ').join(parts)
        if ctx in ('and', 'not') or (ctx == 'or' and t == 'and'): s = '(' + s + ')'
        return s

    def stmt(self, lhs, rhs_x, step, edges, sep):
        one = self.fmt(rhs_x, step, edges)
        line = '%s %s %s;' % (lhs, sep, one)
        if len(line) <= 110 or rhs_x[0] not in ('and', 'or'): return [line]
        op = ' AND' if rhs_x[0] == 'and' else ' OR'
        terms = [self.fmt(y, step, edges, rhs_x[0]) for y in rhs_x[1]]
        out = ['%s %s' % (lhs, sep)]
        for i, tm in enumerate(terms):
            out.append('    ' + (tm if i == 0 else op.strip() + ' ' + tm))
        out[-1] += ';'
        return out

    def body(self):
        lines, decl_edges, mc = [], OrderedDict(), []
        for kind, v in self.items:
            if kind == 'note':
                lines += ['', '(* ===== %s ===== *)' % cmt(re.sub(r'^\[Title\]', '', v))]
                continue
            step, edges, blk, last, extra = v['step'], OrderedDict(), [], None, []
            for r in v.get('rows', []):
                for (_, dev, _, com) in r:
                    if dev and com and dev not in self.comments: self.comments[dev] = com
            for k, dev, args, e in v['outs']:
                g = AND(*[V(m) for m in mc], e)
                if k == 'OUT' and dev.startswith('T'):
                    K = args[0] if args else None
                    if K and re.fullmatch(r'K\d+', K): pt = 'T#%dms' % (int(K[1:]) * T_UNIT_MS)
                    elif K and re.fullmatch(r'[DW]\d+', K): pt = 'TO_TIME(INT_TO_DINT(%s) * %d)' % (self.operand(K), T_UNIT_MS)
                    else: self.warn.append('step %s: timer %s co he so %s khong ho tro' % (step, dev, K)); blk.append('(* TODO %s %s %s *)' % (k, dev, args)); continue
                    one = last[0] if last and last[1] == g else self.fmt(g, step, edges)
                    blk.append('TON_%s(IN := %s, PT := %s);' % (dev, one, pt))
                elif k == 'OUT':
                    self.written.add(dev); blk += self.stmt(dev, g, step, edges, ':='); last = (dev, g)
                elif k == 'MC':
                    mdev = args[0] if args else None
                    blk.append('(* MC %s %s *)' % (dev, mdev))
                    self.written.add(mdev); blk += self.stmt(mdev, g, step, edges, ':=')
                    mc.append(mdev)
                elif k == 'MCR':
                    blk.append('(* MCR %s *)' % dev)
                    if mc: mc.pop()
                elif k in ('SET', 'RST'):
                    self.written.add(dev)
                    blk += ['IF %s THEN %s := %s; END_IF;' % (self.fmt(g, step, edges), dev, 'TRUE' if k == 'SET' else 'FALSE')]
                elif k in ('PLS', 'PLF'):
                    inst = '%s_%s_%s' % (k, step, dev)
                    extra.append((inst, 'R_TRIG' if k == 'PLS' else 'F_TRIG', '%s(CLK := %s);' % (inst, self.fmt(g, step, edges))))
                    self.written.add(dev); blk.append('%s := %s.Q;' % (dev, inst))
                elif (k[:-1] in DATAOPS and k.endswith('P')) or k in DATAOPS:
                    pulse = k not in DATAOPS; base = k[:-1] if pulse else k
                    ops = [dev] + list(args)
                    if len(ops) != DATAOPS[base][0] or any(re.search(r'Z\d|@|\.', o) for o in ops):
                        self.warn.append('step %s: %s toan hang khong ho tro %s' % (step, k, ops)); blk.append('(* TODO %s %s *)' % (k, ops)); continue
                    dst = ops[-1] if base != 'INC' and base != 'DEC' else ops[0]
                    self.written.add(dst)
                    stmt = DATAOPS[base][1](*[self.operand(o) for o in ops])
                    if pulse:
                        inst = 'RP_%s_%d' % (step, len(extra))
                        extra.append((inst, 'R_TRIG', '%s(CLK := %s);' % (inst, self.fmt(g, step, edges)))); cond = inst + '.Q'
                    else: cond = None if g == TRUE else self.fmt(g, step, edges)
                    blk += [stmt] if cond is None else ['IF %s THEN %s END_IF;' % (cond, stmt)]
                elif k == 'SNAP':
                    decl_edges[dev] = 'BOOL'; blk += self.stmt(dev, e, step, edges, ':=')
                elif k == 'END': pass
                else:
                    self.warn.append('step %s: lenh %s chua ho tro' % (step, k)); blk.append('(* TODO chua ho tro: %s %s %s *)' % (k, dev, args))
            pre = []
            for (pfx, st_, d), dd in edges.items():
                inst = '%s_%s_%s' % (pfx, st_, d)
                src = self.name(d, step, OrderedDict())
                pre.append('%s(CLK := %s);' % (inst, src)); decl_edges[inst] = 'R_TRIG' if pfx == 'RT' else 'F_TRIG'
            for inst, typ, text in extra: pre.append(text); decl_edges[inst] = typ
            lines += ['', '(* Step %s *)' % step] + pre + blk
        return lines, decl_edges

    def program(self, name):
        lines, de = self.body()
        h = ['PROGRAM %s' % name, 'VAR']
        for n, t in de.items(): h.append('    %s : %s;' % (n, t))
        h += ['END_VAR', '']
        return '\n'.join(h + lines + ['', 'END_PROGRAM', ''])

    def gvl(self):
        devs = set(self.used) | self.written
        miss = []
        by = OrderedDict([('written', []), ('read', [])])
        for d in sorted(devs, key=dev_key):
            t = dev_type(d)
            if t is None: miss.append(d); t = 'BOOL'
            by['written' if d in self.written else 'read'].append((d, t))
        out = ['(* Khai bao bien toan cuc - sinh tu dong tu ladder *)', 'VAR_GLOBAL']
        sec = [('written', '--- Bien duoc GHI trong chuong trinh nay ---'),
               ('read', '--- Bien chi DOC (do khoi khac / phan cung cap) - kiem tra lai ---')]
        for k, title in sec:
            out.append('    (* %s *)' % title)
            for d, t in by[k]:
                c = (' (* %s *)' % cmt(self.comments[d])) if d in self.comments else ''
                out.append('    %s : %s;%s' % (d, t, c))
        out.append('    (* --- Timer (T... K... -> TON) --- *)')
        for t in sorted(self.timers, key=dev_key):
            c = (' (* %s *)' % cmt(self.comments[t])) if t in self.comments else ''
            out.append('    TON_%s : TON;%s' % (t, c))
        out.append('END_VAR')
        if miss: self.warn.append('thiet bi chua ro kieu (de BOOL): %s' % miss)
        return '\n'.join(out) + '\n'

# ---------------------------------------------------------------- main
def normalize(outs):
    return [(k, d, list(a)) for k, d, a, _ in outs if k != 'END']

def verify(items, il_path):
    il = [o for _, v in records_to_items(load_records(il_path), snap=False) if _ == 'rung' for o in v['outs']]
    html_outs = [o for k, v in items if k == 'rung' for o in v['outs'] if o[0] != 'END']
    il = [o for o in il if o[0] != 'END']
    ok = True
    if len(il) != len(html_outs):
        print('LECH SO LUONG dau ra: HTML=%d IL=%d' % (len(html_outs), len(il))); ok = False
    for i, (a, b) in enumerate(zip(html_outs, il)):
        same_head = (a[0], a[1], a[2]) == (b[0], b[1], b[2])
        same_logic = equivalent(a[3], b[3])
        if not (same_head and same_logic):
            ok = False
            print('SAI #%d: HTML=%s | IL=%s | logic %s' % (i, a[:3], b[:3], 'khop' if same_logic else 'KHAC'))
    print('Kiem tra (sau toi uu) vs IL: %d dau ra - %s' % (len(html_outs), 'TAT CA KHOP' if ok else 'CO LECH'))
    return ok

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('html'); ap.add_argument('-o', '--out', default='AUTO.st')
    ap.add_argument('--gvl', default='GVL_Devices.st'); ap.add_argument('--il')
    ap.add_argument('--name', default='AUTO')
    ap.add_argument('--no-opt', action='store_true', help='tat toi uu Espresso')
    a = ap.parse_args()
    if a.html.lower().endswith('.csv'):
        items, w = records_to_items(load_records(a.html)), []
        print('Dau vao CSV: khong co HTML de doi chieu, chua kiem tra cheo duoc')
    else: items, w = load_html(a.html)
    try:
        g = Gen(items, opt=not a.no_opt)
    except ImportError:
        print('CANH BAO: chua cai pyeda (pip install pyeda) -> bo qua toi uu'); g = Gen(items, opt=False)
    if not a.no_opt: print('Espresso: %d bieu thuc duoc doi, so tiep diem %d -> %d' % (g.stat[0], g.stat[1], g.stat[2]))
    if a.il: verify(items, a.il)
    st = g.program(a.name); gv = g.gvl()
    open(a.out, 'w', encoding='utf-8').write(st)
    open(a.gvl, 'w', encoding='utf-8').write(gv)
    for m in w + g.warn: print('CANH BAO:', m)
    print('da ghi', a.out, a.gvl)
