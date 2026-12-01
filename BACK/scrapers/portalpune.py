import json
import logging
import re
import sys
from datetime import datetime
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from xml.etree import ElementTree

from bs4 import BeautifulSoup

from kosovajob import DisallowedPage, JobSiteClient, ScanError, field

BASE_URL = "https://portalpune.com/"
HOSTS = {"portalpune.com", "www.portalpune.com"}
LOG = logging.getLogger("PortalPune")
NON_JOB_SLUG = re.compile(r"/jobs/[0-9]+-(?:thirrje-per-propozime|ftese-per-trajnim|ftese-per-ofert)")


def canonical_job_url(value):
    try:
        parts = urlsplit(value)
    except ValueError:
        return None
    if parts.scheme not in {"http", "https"} or parts.netloc.lower() not in HOSTS:
        return None
    path = parts.path.rstrip("/")
    if not re.fullmatch(r"/jobs/[0-9]+-[^/]+", path) or len(BASE_URL) + len(path) > 2048:
        return None
    return BASE_URL.rstrip("/") + path


def sitemap_links(page):
    try:
        root = ElementTree.fromstring(page)
    except ElementTree.ParseError as error:
        raise ScanError("Portal Pune did not provide a valid sitemap") from error
    return [node.text.strip() for node in root.findall(".//{*}loc") if node.text]


def parse_detail(page, link):
    soup = BeautifulSoup(page, "html.parser", from_encoding="utf-8")
    title = field(soup.select_one(".portal-job-title-copy h1"), 100)
    if not title:
        return None
    values = {}
    for item in soup.select(".portal-job-summary-item"):
        label = field(item.select_one("small"))
        value = field(item.select_one("strong"))
        if label and value:
            values[label.casefold()] = value
    category = values.get("kategori", values.get("kategoria", "Të tjera"))[:100]
    if title.casefold().startswith(("thirrje për propozime", "ftesë për trajnim", "ftesë për ofert")):
        return None

    location = values.get("vendi i punës")
    schedule = values.get("lloji i punës")
    employer = field(soup.select_one(".portal-job-company-link"))
    deadline = field(soup.select_one(".portal-job-date-meta strong"))
    try:
        expires_at = datetime.strptime(deadline or "", "%d-%m-%Y").replace(hour=23, minute=59, second=59).isoformat(sep=" ")
    except ValueError:
        expires_at = None

    # Index public posting facts and send applicants to the original listing.
    details = [label + ": " + value for label, value in (
        ("Punëdhënësi", employer), ("Kategoria", category), ("Vendi i punës", location), ("Lloji i punës", schedule),
    ) if value]
    details.append("Kërkesat dhe mënyra e aplikimit gjenden në shpalljen origjinale në Portal Pune.")
    return {
        "title": title, "description": "\n".join(details), "link": link, "category": category,
        "source": "Portal Pune", "location": location, "schedule": schedule, "expires_at": expires_at,
    }


def scan(client, known_openings, limit=20):
    client.load_robots()
    sitemap_urls = [url for url in sitemap_links(client.fetch(BASE_URL + "sitemap.xml"))
                    if re.fullmatch(r"https://portalpune\.com/active_jobs_sitemap_[0-9]+\.xml", url)]
    if not sitemap_urls:
        raise ScanError("No active Portal Pune sitemap was found")
    known = {canonical_job_url(row["link"]) for row in known_openings}
    checked = 0
    for sitemap in sitemap_urls:
        for url in sitemap_links(client.fetch(sitemap)):
            link = canonical_job_url(url)
            if not link or link in known or NON_JOB_SLUG.match(urlsplit(link).path):
                continue
            if checked >= limit:
                return
            known.add(link)
            checked += 1
            try:
                opening = parse_detail(client.fetch(link), link)
            except HTTPError as error:
                if error.code not in {404, 410}:
                    raise
                continue
            except DisallowedPage:
                continue
            if opening:
                yield opening


def main():
    logging.basicConfig(level=logging.INFO, format="[%(name)s] %(message)s")
    options = json.load(sys.stdin)
    try:
        for opening in scan(JobSiteClient(BASE_URL, HOSTS), options["knownOpenings"], options.get("limit", 20)):
            print(json.dumps(opening), flush=True)
    except (ScanError, URLError, TimeoutError, OSError) as error:
        LOG.error("Scan stopped: %s", error)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
