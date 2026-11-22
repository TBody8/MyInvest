"""RSS headlines and original links only; no scraped article body or paywall content."""
import json
import sys
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import quote, urlparse
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET


def parse_news(xml):
    root = ET.fromstring(xml)
    items = []
    seen = set()
    for item in root.findall('.//item'):
        title = (item.findtext('title') or '').strip()
        link = (item.findtext('link') or '').strip()
        if not title or urlparse(link).scheme not in ('https', 'http') or link in seen:
            continue
        try:
            published = parsedate_to_datetime(item.findtext('pubDate') or '').astimezone(timezone.utc).isoformat()
        except (ValueError, TypeError, AttributeError):
            published = None
        source = item.find('source')
        publisher = (source.text or '').strip() if source is not None else urlparse(link).hostname
        items.append({'title': title, 'url': link, 'publishedAt': published, 'publisher': publisher})
        seen.add(link)
    items.sort(key=lambda item: item['publishedAt'] or '', reverse=True)
    return items[:15]


def get_news(symbol):
    url = 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=' + quote(symbol, safe='') + '&region=US&lang=en-US'
    request = Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urlopen(request, timeout=15) as response:
        body = response.read(2_000_001)
    if len(body) > 2_000_000:
        raise ValueError('RSS demasiado grande')
    return {'items': parse_news(body), 'source': 'Yahoo Finance RSS',
            'retrievedAt': datetime.now(timezone.utc).isoformat()}


if __name__ == '__main__':
    print(json.dumps(get_news(sys.argv[1]), ensure_ascii=False))
