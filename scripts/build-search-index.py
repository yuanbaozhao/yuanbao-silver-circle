#!/usr/bin/env python3
"""Build the client-side search index from the site's public sitemap only.

Run after adding public pages: python3 scripts/build-search-index.py.
No unpublished drafts, credentials, or files outside the sitemap are indexed.
"""
import html
import json
import re
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
ALLOWED_HOSTS = {"zhaoyuanbao.com", "www.zhaoyuanbao.com"}


def clean(value):
    return re.sub(r"\s+", " ", html.unescape(value)).strip()


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title, self.description, self.headings, self.parts = [], "", [], []
        self.in_title = False
        self.heading = None
        self.skip = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if self.skip or tag in {"script", "style", "template", "noscript", "nav", "footer"}:
            if tag not in {"area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"}:
                self.skip.append(tag)
            return
        if tag == "title":
            self.in_title = True
        if tag == "meta" and attrs.get("name", "").lower() == "description":
            self.description = attrs.get("content", "")
        if tag in {"h1", "h2", "h3"}:
            self.heading = []

    def handle_endtag(self, tag):
        if self.skip:
            if tag in self.skip:
                while self.skip:
                    if self.skip.pop() == tag:
                        break
            return
        if tag == "title":
            self.in_title = False
        if self.heading is not None and tag in {"h1","h2","h3"}:
            self.headings.append(clean(" ".join(self.heading)))
            self.heading = None

    def handle_data(self, data):
        if self.skip:
            return
        if self.in_title:
            self.title.append(data)
        if self.heading is not None:
            self.heading.append(data)
        if data.strip():
            self.parts.append(clean(data))


def build():
    tree = ET.parse(ROOT / "sitemap.xml")
    entries = []
    seen = set()
    for node in tree.getroot():
        loc = node.find("{*}loc")
        if loc is None or not loc.text:
            continue
        url = urlsplit(loc.text.strip())
        if url.scheme != "https" or url.hostname not in ALLOWED_HOSTS:
            continue
        path = unquote(url.path)
        if path == "/index.html":
            path = "/"
        if path in seen or path == "/search.html":
            continue
        if path != "/" and not path.endswith(".html"):
            continue
        candidate = (ROOT / ("index.html" if path == "/" else path.lstrip("/"))).resolve()
        if not candidate.is_relative_to(ROOT) or not candidate.is_file():
            continue
        seen.add(path)
        page = Page()
        page.feed(candidate.read_text(encoding="utf-8", errors="replace"))
        title = clean(" ".join(page.title)) or (page.headings[0] if page.headings else "")
        if not title:
            continue
        content = clean(" ".join(page.parts))
        headings = " · ".join(page.headings)[:1500]
        lastmod = node.find("{*}lastmod")
        date = lastmod.text.strip() if lastmod is not None and lastmod.text else ""
        entries.append({"path":path, "title":title, "summary":clean(page.description)[:280] or content[:180], "headings":headings, "text":content[:6500], "date":date})
    output = ROOT / "assets" / "search-index.json"
    output.write_text(json.dumps(entries, ensure_ascii=False, separators=(",",":"))+"\n", encoding="utf-8")
    print(f"Indexed {len(entries)} public pages into {output.name} ({output.stat().st_size:,} bytes).")


if __name__ == "__main__":
    build()
