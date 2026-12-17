"""Build Hexhaven into one self-contained page: docs/index.html (served by GitHub Pages).

Usage: python3 build.py
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).parent
SRC = ROOT / 'src'
OUT = ROOT / 'docs'
JS_ORDER = ['engine.js', 'ai.js', 'net.js', 'ui.js']  # order matters: later files use earlier ones

tpl = (SRC / 'template.html').read_text(encoding='utf-8')
css = (SRC / 'style.css').read_text(encoding='utf-8')
js = '\n'.join((SRC / f).read_text(encoding='utf-8') for f in JS_ORDER)
js = js.replace("if (typeof module !== 'undefined') module.exports = {};", '')

# House style: no em or en dashes anywhere in our own code or copy.
mine = tpl.replace('/*CSS*/', css).replace('/*JS*/', js)
for bad in ['\u2014', '\u2013']:
    if bad in mine:
        sys.exit(f'Build stopped: found a {"em" if bad == chr(0x2014) else "en"} dash in src/. Replace it with a comma, colon or period.')

peer = (ROOT / 'vendor' / 'peerjs.min.js').read_text(encoding='utf-8').strip()
peer = ('/* PeerJS 1.5.5 (https://peerjs.com), MIT License, Copyright (c) 2015 Michelle Bu and Eric Zhang.\n'
        '   Used for online play: it connects browsers directly over WebRTC. See vendor/PEERJS-LICENSE. */\n' + peer)

OUT.mkdir(exist_ok=True)
(OUT / 'index.html').write_text(mine.replace('/*PEERJS*/', peer), encoding='utf-8')
(OUT / '.nojekyll').write_text('', encoding='utf-8')
print(f'Built {OUT / "index.html"} ({(OUT / "index.html").stat().st_size // 1024} KB)')
