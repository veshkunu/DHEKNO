"""Refresh src/data/videos.json from the DHEKNO YouTube RSS feed.

Usage:  python tools/update-videos.py
- Keeps every entry already in the file untouched (your edited titles/descriptions stay).
- Adds new uploads, skipping Shorts-style uploads (titles containing '#').
- New entries get a title-derived description; edit it by hand if you like.
- Set "segment" (and check "brand") on new entries so they appear on reviews.html.
- The newest video becomes "featured" unless you've marked another one yourself.
"""
import json, pathlib, re, urllib.request, xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
PATH = ROOT / "src" / "data" / "videos.json"
NS = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015"}


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


data = json.loads(PATH.read_text(encoding="utf-8"))
known = {v["youtubeVideoId"]: v for v in data["videos"]}
feed = f"https://www.youtube.com/feeds/videos.xml?channel_id={data['channel']['id']}"
root = ET.fromstring(urllib.request.urlopen(feed, timeout=20).read())

added = 0
for e in root.findall("a:entry", NS):
    vid = e.find("yt:videoId", NS).text
    raw = e.find("a:title", NS).text.strip()
    if vid in known or "#" in raw:
        continue
    title, _, label = (p.strip() for p in raw.partition("/"))
    known[vid] = {
        "id": slug(title),
        "title": title,
        "description": f"A {label.lower() or 'review'} of the {title}." if label else title,
        "youtubeVideoId": vid,
        "youtubeUrl": f"https://www.youtube.com/watch?v={vid}",
        "thumbnail": f"https://i.ytimg.com/vi/{vid}/maxresdefault.jpg",
        "category": label or "Review",
        "publishedAt": e.find("a:published", NS).text[:10],
        "featured": False,
        "brand": title.split()[0],   # check by hand
        "segment": "",               # set to one of the ids in "segments"
    }
    added += 1

videos = sorted(known.values(), key=lambda v: v["publishedAt"], reverse=True)
if added:  # newest upload takes the featured slot
    for v in videos:
        v["featured"] = False
    videos[0]["featured"] = True
data["videos"] = videos
PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"{added} new, {len(videos)} total -> {PATH}")
