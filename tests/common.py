"""Shared helpers for the browser tests (Playwright for Python)."""
import os
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
GAME = (ROOT / 'docs' / 'index.html').as_uri()
SHOTS = ROOT / 'tests' / 'shots'
SHOTS.mkdir(exist_ok=True)
QUIET = ('agent-proxy', 'accounts.google')


def launch(p, extra_args=()):
    """Launch Chromium. Set CHROME_PATH to use an installed Chrome instead of Playwright's."""
    args = ['--no-sandbox', '--disable-features=WebRtcHideLocalIpsWithMdns', *extra_args]
    path = os.environ.get('CHROME_PATH')
    return p.chromium.launch(executable_path=path, args=args) if path else p.chromium.launch(args=args)


def shot(page, name):
    page.screenshot(path=str(SHOTS / f'{name}.png'))
