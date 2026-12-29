"""Build web/ace.wasm and engine/native.exe from a RatNES checkout.

    python engine/build.py          # env: RATNES = checkout, RUST_TC = Rust toolchain folder

Needs Rust with the wasm32-unknown-unknown target. RatNES is written in Rattle; its proof annotations
are commented out here so that plain rustc accepts it. NO PROOFS ARE CHECKED by this build.
"""
from pathlib import Path
import os, re, subprocess, sys
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SRC = Path(os.environ.get('RATNES', ROOT.parent / 'ratnes'))
TC = Path(os.environ.get('RUST_TC', ROOT.parent / 'ps1/.toolchain/rustup/toolchains/stable-x86_64-pc-windows-gnu'))
PIN = 'a9a27f961646adcd0bff1a8ce755232cd8376a13'
GEN = HERE / 'target'
os.environ['PATH'] = str(TC / 'lib/rustlib/x86_64-pc-windows-gnu/bin') + os.pathsep + os.environ['PATH']
os.environ['RUSTC_BOOTSTRAP'] = '1'

def adapt(path, dest):
    s = path.read_text(encoding='utf8')
    s = re.sub(r'(?m)^(\s*#\!?\[(?:total|dialect|targets).*)$', lambda m: '//' + m[1].strip(), s)
    while m := re.search(r'(?m)^[ \t]*(?:ensures|requires|prove!|(?:pub )?ghost)\s+(?:\w+:?\s*)?\{', s):
        i, depth = m.end(), 1
        while depth:
            depth += (s[i] == '{') - (s[i] == '}')
            i += 1
        if 'ghost' in m[0] and s[i:i+1] in (',', ';'): i += 1
        s = s[:m.start()] + '/*' + s[m.start():i] + '*/' + s[i:]
    s = s.replace('out.extend_repeating(&runs, count as usize);', 'for _ in 0..count { out.extend_from_slice(&runs); }')
    if dest.name == 'lib.rs': s = '#![feature(portable_simd)]\n' + s
    dest.parent.mkdir(exist_ok=True, parents=True)
    dest.write_text(s, encoding='utf8')

def rustc(out, path, args, deps):
    cmd = [TC / 'bin/rustc', path, '--edition=2021', '-Awarnings', '-Copt-level=3', '-Ccodegen-units=1', '-L', out,
           f'--remap-path-prefix={HERE}=engine', f'--remap-path-prefix={TC}=rust', *args]  # no local folder names in the output
    for d in deps.split(): cmd += ['--extern', f'{d}={out}/lib{d}.rlib']
    if subprocess.call(cmd): sys.exit(1)

head = subprocess.run(['git', '-C', SRC, 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip()
if head != PIN: print(f'warning: RatNES is at {head or "an unknown commit"}, tested with {PIN}')
CRATES = [('cpu', ''), ('apu', ''), ('cart', ''), ('ppu', 'cart'), ('nes', 'cart cpu ppu apu'), ('movie', '')]
for name, _ in CRATES:
    root = SRC / 'crates' / name / 'src'
    for p in root.rglob('*.rt'): adapt(p, GEN / name / p.relative_to(root).with_suffix('.rs'))
adapt(SRC / 'src/wav.rt', GEN / 'wav.rs')
WASM = ['--target=wasm32-unknown-unknown', '-Ctarget-feature=+simd128', '-Cpanic=abort']
for kind, flags in (('native', []), ('wasm', WASM)):
    out = GEN / kind
    out.mkdir(exist_ok=True)
    for name, deps in CRATES:
        print(kind, name, flush=True)
        rustc(out, GEN / name / 'lib.rs', ['--crate-name', name, '--crate-type=rlib', '-o', out / f'lib{name}.rlib', *flags], deps)
    if kind == 'native':
        link = ['-Clink-self-contained=yes', '-Clink-arg=-Wl,--stack,33554432'] if os.name == 'nt' else []
        rustc(out, HERE / 'native.rs', [*link, '-o', HERE / 'native.exe'], 'cart nes movie')
    else:
        rustc(out, HERE / 'web.rs', [*flags, '--crate-type=cdylib', '-Clto=fat', '-Cstrip=symbols',
              '-Clink-arg=-zstack-size=33554432', '-o', ROOT / 'web/ace.wasm'], 'cart nes movie')
