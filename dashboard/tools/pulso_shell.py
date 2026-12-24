"""The page of Pulso Andaluz at aloport.github.io/pulso-andaluz/.

The panel's code and data are served from aloport.github.io/centra-mcp/ (this
repository's GitHub Pages, rebuilt every week). The page at /pulso-andaluz/
lives in the user site (aloport/aloport.github.io, folder pulso-andaluz/) and
is a copy of site/index.html whose files point at /centra-mcp/. It only has to
be published again when site/index.html changes; the workflow warns when the
published page is out of date (the pulso-shell stamp differs).

Usage: python3 tools/pulso_shell.py site/index.html out.html
"""
import hashlib
import re
import sys

ROOT = "/centra-mcp/"

src = open(sys.argv[1], encoding="utf-8").read()


def absolute(m):
    attr, url = m.group(1), m.group(2)
    if re.match(r"(https?:|#|/|mailto:|data:)", url):
        return m.group(0)
    return f'{attr}="{ROOT}{url}"'


out = re.sub(r'\b(href|src)="([^"]*)"', absolute, src)
stamp = hashlib.sha256(out.encode("utf-8")).hexdigest()[:16]
out = out.replace("<head>", f'<head>\n<meta name="pulso-shell" content="{stamp}">', 1)
open(sys.argv[2], "w", encoding="utf-8").write(out)
print(stamp)
