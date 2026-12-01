import json
import logging
import sys
import time
from datetime import datetime
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from bs4 import BeautifulSoup
from protego import Protego


BASE_URL = "https://kosovajob.com/"
HOSTS = {"kosovajob.com", "www.kosovajob.com"}
USER_AGENT = "KarrieraJuaj/1.0"
MAX_PAGE_SIZE = 5 * 1024 * 1024
MAX_DESCRIPTION_BYTES = 65_535
LEGACY_EXPIRY_LIMIT = 25
LOG = logging.getLogger("KosovaJob")


class ScanError(Exception):
    pass


class DisallowedPage(ScanError):
    pass


def canonical_job_url(href):
    try:
        url = urlsplit(urljoin(BASE_URL, href.strip()))
    except ValueError:
        return None
    path = url.path.rstrip("/")
    if url.scheme not in {"http", "https"} or url.netloc.lower() not in HOSTS or not path:
        return None
    query = ""
    if path == "/jobs":
        ids = parse_qs(url.query).get("id", [])
        if len(ids) != 1 or not ids[0].isascii() or not ids[0].isdecimal():
            return None
        query = urlencode({"id": ids[0]})
    canonical = urlunsplit(("https", "kosovajob.com", path, query, ""))
    return canonical if len(canonical) <= 2048 else None


class JobSiteClient(HTTPRedirectHandler):
    def __init__(self, base_url, hosts):
        super().__init__()
        self.base_url = base_url
        self.hosts = hosts
        self.opener = build_opener(self)
        self.robots = None
        self.delay = 1.0
        self.last_request = 0.0

    def load_robots(self):
        try:
            raw = self.fetch(urljoin(self.base_url, "robots.txt"), max_size=512 * 1024)
        except HTTPError as error:
            if error.code not in {404, 410}:
                raise
            raw = b""
        self.robots = Protego.parse(raw.decode("utf-8-sig", errors="replace"))
        self.delay = max(self.delay, self.robots.crawl_delay(USER_AGENT) or 0)
        rate = self.robots.request_rate(USER_AGENT)
        if rate and rate.requests > 0:
            self.delay = max(self.delay, rate.seconds / rate.requests)

    def check_url(self, url):
        parts = urlsplit(url)
        if parts.scheme != "https" or parts.netloc.lower() not in self.hosts:
            raise DisallowedPage("URL is outside the job source")
        if self.robots and not self.robots.can_fetch(url, USER_AGENT):
            raise DisallowedPage("URL is disallowed by robots.txt")

    def wait_for_slot(self):
        time.sleep(max(0, self.last_request + self.delay - time.monotonic()))
        self.last_request = time.monotonic()

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        self.check_url(newurl)
        self.wait_for_slot()
        return super().redirect_request(req, fp, code, msg, headers, newurl)

    def fetch(self, url, max_size=MAX_PAGE_SIZE):
        self.check_url(url)
        self.wait_for_slot()
        request = Request(url, headers={"User-Agent": USER_AGENT})
        with self.opener.open(request, timeout=20) as response:
            page = response.read(max_size + 1)
        if len(page) > max_size:
            raise ScanError("Response exceeds the allowed size")
        return page


def field(element, limit=255):
    return element.get_text(" ", strip=True)[:limit] if element else None


def parse_expiry(tag, attribute):
    if not tag or not tag.get(attribute):
        return None
    try:
        expiry = datetime.strptime(tag[attribute].strip(), "%Y-%m-%d %H:%M:%S")
    except ValueError:
        return None
    return expiry.isoformat(sep=" ") if expiry.year >= 1000 else None


def parse_listings(page):
    soup = BeautifulSoup(page, "html.parser", from_encoding="utf-8")
    listings = {}
    for card in soup.select(".jobListCnts[jobid]"):
        anchor = card.select_one("a.kj-jc__hit[href]")
        if not anchor:
            continue
        link = canonical_job_url(anchor["href"])
        heading = card.select_one(".jobListTitle")
        title = heading.get_text(" ", strip=True) if heading else anchor.get("aria-label", "").strip()
        if link and title:
            listings.setdefault(link, (title, parse_expiry(heading, "date"), field(card.select_one(".jobListCity"))))
    return listings


def parse_detail(page):
    soup = BeautifulSoup(page, "html.parser", from_encoding="utf-8")
    expires_at = parse_expiry(soup.select_one(".listingAreaTopComp[data]"), "data")
    metadata = {"location": field(soup.select_one("#mobile_city")), "schedule": field(soup.select_one("#mobile_orar"))}
    body = soup.select_one(".kj-desc #defaultSettingsID, .containerLeftAreDescription .defaultSettings")
    if not body:
        return "", "", expires_at, metadata
    for element in body.find_all(["script", "style", "noscript", "iframe", "svg"]):
        element.decompose()
    for tag in body.find_all("br"):
        tag.replace_with("\n")
    for block in body.find_all(["p", "div", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6"]):
        block.append("\n")
    lines = (" ".join(line.split()) for line in body.get_text().splitlines())
    description = "\n".join(line for line in lines if line)
    description = description.encode("utf-8")[:MAX_DESCRIPTION_BYTES].decode("utf-8", errors="ignore")
    industry = soup.select_one("#mobile_industry")
    category = industry.get_text(" ", strip=True) if industry else ""
    return description, category, expires_at, metadata


def refresh_expiries(client, listings, known, legacy_limit):
    legacy = {}
    for link, openings in known.items():
        title, card_expiry, location = listings.get(link, ("", None, None))
        for opening in openings:
            if not opening["is_active"]:
                continue
            if (card_expiry and card_expiry != opening["expires_at"]) or (location and location != opening.get("location")):
                yield {"id": opening["id"], "expires_at": card_expiry, "title": title, "location": location}
            if not opening.get("contract_type") or (not card_expiry and not opening["expires_at"]):
                legacy.setdefault(link, []).append(opening["id"])

    for link, ids in list(legacy.items())[:legacy_limit]:
        try:
            _, _, expires_at, metadata = parse_detail(client.fetch(link))
        except (ScanError, URLError, TimeoutError, OSError) as error:
            LOG.warning("Could not read legacy deadline for %s: %s", link, error)
            expires_at = None
            metadata = {}
        for opening_id in ids:
            yield {"id": opening_id, "expires_at": expires_at, **metadata}


def scan(client, known_openings, limit=None, *, dry_run=False):
    client.load_robots()
    listings = parse_listings(client.fetch(BASE_URL))
    if not listings:
        raise ScanError("No job cards found on the KosovaJob homepage")

    known = {}
    for opening in known_openings:
        link = canonical_job_url(opening["link"])
        if link:
            known.setdefault(link, []).append(opening)
    pending = [(link, *listing) for link, listing in listings.items() if link not in known]
    selected = pending[:limit]
    LOG.info("%d distinct listings, %d known, %d details to check", len(listings), len(listings) - len(pending), len(selected))

    if not dry_run:
        yield from refresh_expiries(client, listings, known, LEGACY_EXPIRY_LIMIT if limit is None else 0)

    for link, title, card_expiry, location in selected:
        try:
            description, category, detail_expiry, metadata = parse_detail(client.fetch(link))
        except HTTPError as error:
            if error.code not in {404, 410}:
                raise
            LOG.info("Listing is no longer available: %s", link)
            continue
        except DisallowedPage as error:
            LOG.warning("Skipping %s: %s", link, error)
            continue

        if not description:
            LOG.info("Skipping listing without a text description: %s", link)
            continue
        metadata["location"] = metadata["location"] or location
        yield {
            "title": title[:100],
            "description": description,
            "link": link,
            "category": (category or "Uncategorized")[:100],
            "source": "KosovaJob",
            "expires_at": card_expiry or detail_expiry,
            **metadata,
        }


def main():
    logging.basicConfig(level=logging.INFO, format="[%(name)s] %(message)s")
    options = json.load(sys.stdin)
    try:
        client = JobSiteClient(BASE_URL, HOSTS)
        for opening in scan(client, options["knownOpenings"], options.get("limit"), dry_run=options.get("dryRun", False)):
            print(json.dumps(opening), flush=True)
    except (ScanError, URLError, TimeoutError, OSError) as error:
        LOG.error("Scan stopped: %s", error)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
