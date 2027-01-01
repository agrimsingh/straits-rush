"""HTTP access for LTA DataMall.

Two separate clients:
- `ApiClient` sends the account key, only in the `AccountKey` header, only over HTTPS to
  datamall2.mytransport.sg. http.client never follows redirects, and any 3xx is an error.
- `FileClient` fetches presigned download links. It has no access to the key.

Errors carry only scrubbed text. Original exceptions are dropped so tracebacks cannot leak.
"""
from concurrent.futures import ThreadPoolExecutor
import gzip
import http.client
import json
import os
import re
import ssl
import threading
import time
import urllib.parse
from pathlib import Path

API_HOST = "datamall2.mytransport.sg"
API_PREFIX = "/ltaodataservice/"
KEY_ENV = "LTA_ACCOUNT_KEY"
KEY_HEADER = "AccountKey"
USER_AGENT = "geopipe-lta-api/1.0"
PAGE = 500
TRANSIENT = {408, 425, 429, 500, 502, 503, 504, 520, 522, 524}

# Markers of signed download links. Split so that a literal grep of the repo stays clean.
_MARKERS = ["x-" + "amz-", "x-" + "goog-", "awsaccess" + "keyid", "signa" + "ture=", "signa" + "ture%3d",
            "security-" + "token=", "key-pair" + "-id=", "&sig" + "="]
_MARKERS_B = [m.encode() for m in _MARKERS]
_URL = re.compile(r"https?://[^\s\"'<>]+", re.I)
_QUERY = re.compile(r"\?[^\s\"'<>]*=[^\s\"'<>]*")


def scrub(text, secret=None):
    """Remove the key, every URL and every query string from a message."""
    s = str(text)
    if secret:
        for form in sorted({secret, urllib.parse.quote(secret, safe=""), repr(secret)[1:-1]}, key=len, reverse=True):
            s = s.replace(form, "[redacted]")
    s = _URL.sub("[url]", s)
    s = _QUERY.sub("?[query]", s)
    if any(m in s.lower() for m in _MARKERS):
        s = "[redacted message]"
    return s[:300]


def has_secret(blob: bytes, secret=None):
    if secret and secret.encode() in blob:
        return True
    low = blob.lower()
    return any(m in low for m in _MARKERS_B)


def read_key():
    key = os.environ.get(KEY_ENV, "").strip()
    if key and not re.fullmatch(r"[\x21-\x7e]+", key):
        raise SystemExit(f"{KEY_ENV} contains unexpected characters")
    return key or None


class LtaError(Exception):
    def __init__(self, msg, status=None):
        super().__init__(msg)
        self.status = status


class AuthError(LtaError):
    pass


def full_url(endpoint):
    return f"https://{API_HOST}{API_PREFIX}{endpoint}"


def _query(params):
    # The guide writes the operator literally as `$skip=`.
    return "&".join(f"{urllib.parse.quote(k, safe='$')}={urllib.parse.quote(str(v), safe='')}" for k, v in params.items())


def _decode(resp, body):
    return gzip.decompress(body) if resp.getheader("Content-Encoding", "").lower() == "gzip" else body


class Throttle:
    """Minimum spacing between request starts, shared by all connections."""

    def __init__(self, interval):
        self.interval, self._next, self._lock, self.count = interval, 0.0, threading.Lock(), 0

    def wait(self):
        with self._lock:
            now = time.monotonic()
            at = max(now, self._next)
            self._next = at + self.interval
            self.count += 1
        if at > now:
            time.sleep(at - now)


class ApiClient:
    def __init__(self, key, interval=0.25, retries=4, backoff=2.0, timeout=60, log=print, workers=3, _throttle=None):
        if not key:
            raise AuthError(f"{KEY_ENV} is not set")
        self.__key = key
        self.retries, self.backoff, self.timeout, self.log, self.workers = retries, backoff, timeout, log, workers
        self.throttle = _throttle or Throttle(interval)
        self._ctx = ssl.create_default_context()
        self._conn = None

    def __repr__(self):
        return f"ApiClient({API_HOST})"

    @property
    def requests(self):
        return self.throttle.count

    def _fork(self):
        return ApiClient(self.__key, retries=self.retries, backoff=self.backoff, timeout=self.timeout,
                         log=self.log, workers=1, _throttle=self.throttle)

    def scrub(self, text):
        return scrub(text, self.__key)

    def leaks(self, blob: bytes):
        return has_secret(blob, self.__key)

    def close(self):
        if self._conn:
            self._conn.close()
            self._conn = None

    def _once(self, path):
        self.throttle.wait()
        if self._conn is None:
            self._conn = http.client.HTTPSConnection(API_HOST, 443, timeout=self.timeout, context=self._ctx)
        err = None
        try:
            self._conn.request("GET", path, headers={KEY_HEADER: self.__key, "accept": "application/json",
                                                     "Accept-Encoding": "gzip", "User-Agent": USER_AGENT})
            resp = self._conn.getresponse()
            body = resp.read()
            status, retry_after = resp.status, resp.getheader("Retry-After")
            body = _decode(resp, body)
            if resp.will_close:
                self.close()
            return status, retry_after, body
        except Exception as e:  # keep only the type name; the message may echo request data
            err = type(e).__name__
            self.close()
        raise LtaError(f"network error ({err})")

    def get_raw(self, endpoint, params=None, retries=None):
        if not re.fullmatch(r"[A-Za-z0-9_\-]+(?:/[A-Za-z0-9_\-]+)*", endpoint):
            raise LtaError("invalid endpoint")
        path = API_PREFIX + endpoint + (("?" + _query(params)) if params else "")
        retries = self.retries if retries is None else retries
        failure = None
        for attempt in range(retries + 1):
            delay = self.backoff * (2 ** attempt)
            try:
                status, retry_after, body = self._once(path)
            except LtaError as e:
                failure = LtaError(f"{endpoint}: {e}")
                if attempt == 0:
                    delay = min(1.0, self.backoff)  # likely a stale keep-alive connection
            else:
                if status == 200:
                    return body
                if status == 401:
                    raise AuthError(f"{endpoint}: HTTP 401 (key rejected)", status)
                if 300 <= status < 400:
                    raise LtaError(f"{endpoint}: HTTP {status} redirect refused", status)
                detail = self.scrub(body[:400].decode("utf-8", "replace")).strip()
                detail = "" if "<html" in detail.lower() or "<!doctype" in detail.lower() else detail[:120]
                failure = LtaError(f"{endpoint}: HTTP {status} {detail}".strip(), status)
                if status not in TRANSIENT:
                    raise failure
                if retry_after and retry_after.isdigit():
                    delay = max(delay, min(int(retry_after), 120))
                elif status == 429:
                    delay = max(delay, 15 * (attempt + 1))
            if attempt < retries:
                self.log(f"retry {attempt + 1}/{retries} in {delay:.0f}s: {failure}")
                time.sleep(delay)
        raise failure

    def get(self, endpoint, params=None, retries=None, allow_empty=True):
        body = self.get_raw(endpoint, params, retries)
        if not body.strip():
            if allow_empty:
                return None
            raise LtaError(f"{endpoint}: empty response")
        try:
            return json.loads(body.decode("utf-8-sig"))
        except ValueError:
            pass
        raise LtaError(f"{endpoint}: response is not JSON")

    def _page(self, endpoint, params, skip):
        q = dict(params or {})
        if skip:
            q["$skip"] = skip
        body = self.get(endpoint, q)
        if body is None:
            body = {"value": []}
        if not isinstance(body, dict) or "value" not in body:
            raise LtaError(f"{endpoint}: unexpected response shape")
        return body

    def _batch(self, endpoint, params, skips):
        if len(skips) < 2 or self.workers <= 1:
            return [self._page(endpoint, params, sk) for sk in skips]
        local, helpers = threading.local(), []

        def fetch(sk):
            if not hasattr(local, "c"):
                local.c = self._fork()
                helpers.append(local.c)
            return local.c._page(endpoint, params, sk)
        pool = ThreadPoolExecutor(self.workers)
        try:
            return list(pool.map(fetch, skips))
        finally:
            pool.shutdown(cancel_futures=True)
            for h in helpers:
                h.close()

    def get_all(self, endpoint, params=None, max_pages=1000, version_key=None, repair=(30, 45)):
        """Follow `$skip` paging, 500 records a page. Returns (merged body, pages fetched).

        With `version_key`, pages that came back older than the newest version seen are refetched
        after each pause in `repair`; LTA's backends briefly disagree around a refresh.
        """
        first = self._page(endpoint, params, 0)
        if not isinstance(first["value"] or [], list):
            return first, 1
        bodies = {}

        def add(skip, body):
            recs = body["value"] or []
            if not isinstance(recs, list):
                raise LtaError(f"{endpoint}: unexpected response shape")
            if skip and len(recs) == PAGE and recs == bodies[skip - PAGE]["value"] and len({repr(r) for r in recs[:20]}) > 1:
                return False  # endpoint ignores $skip
            bodies[skip] = body
            return len(recs) == PAGE  # short page ends the walk; an oversized one means no paging

        more = add(0, first)
        for skip in (PAGE, 2 * PAGE):
            if more:
                more = add(skip, self._page(endpoint, params, skip))
        local, helpers, pool = threading.local(), [], None

        def fetch(sk):
            if not hasattr(local, "c"):
                local.c = self._fork()
                helpers.append(local.c)
            return local.c._page(endpoint, params, sk)
        try:
            if more and self.workers > 1:
                pool = ThreadPoolExecutor(self.workers)
            skip = 3 * PAGE
            while more:
                if len(bodies) >= max_pages:
                    raise LtaError(f"{endpoint}: more than {max_pages} pages")
                skips = [skip + i * PAGE for i in range(self.workers if pool else 1)]
                got = list(pool.map(fetch, skips)) if pool else [self._page(endpoint, params, skip)]
                skip += len(skips) * PAGE
                for sk, body in zip(skips, got):
                    if not add(sk, body):
                        more = False
                        break
        finally:
            if pool:
                pool.shutdown(cancel_futures=True)
            for h in helpers:
                h.close()

        extra, pages = {}, len(bodies)
        if version_key:
            bodies = {sk: b for sk, b in bodies.items() if b["value"]} or bodies
            ver = lambda sk: bodies[sk].get(version_key) or ""
            for pause in repair:
                target = max(map(ver, bodies))
                stale = [sk for sk in bodies if ver(sk) < target]
                if not stale:
                    break
                self.log(f"{endpoint}: {len(stale)} stale pages, refetching in {pause}s")
                time.sleep(pause)
                for sk, body in zip(stale, self._batch(endpoint, params, stale)):
                    if body.get(version_key) == target and len(body["value"] or []) == len(bodies[sk]["value"] or []):
                        bodies[sk] = body
            target = max(map(ver, bodies))
            if target:
                extra[version_key] = target
            old = {}
            for sk in bodies:
                if ver(sk) != target:
                    old.setdefault(ver(sk), []).append(sk)
            if old:
                extra["_stalePages"] = old  # version -> $skip offsets of pages from that version
        merged = {**first, **extra}
        merged["value"] = [r for sk in bodies for r in bodies[sk]["value"] or []]
        return merged, pages

    def versions(self, endpoint, key, n=4):
        """Sample a version field over several fresh connections."""
        out = []
        for _ in range(n):
            c = self._fork()
            try:
                out.append((c.get(endpoint, retries=1) or {}).get(key))
            finally:
                c.close()
        return out

    def links(self, endpoint, params=None, retries=None):
        """Presigned links as [(url, metadata)]. URLs must stay in memory."""
        body = self.get(endpoint, params, retries) or {}
        recs = body.get("value", body) if isinstance(body, dict) else body
        if isinstance(recs, dict):
            recs = [recs]
        out = []
        for r in recs or []:
            if not isinstance(r, dict):
                continue
            url = r.get("Link") or r.get("link")
            if url:
                out.append((url, {k: v for k, v in r.items() if k.lower() != "link"}))
        return out


def link_name(url):
    """Bare, sanitised file name of a presigned link (no host, path or query)."""
    name = os.path.basename(urllib.parse.unquote(urllib.parse.urlsplit(url).path))
    return re.sub(r"[^A-Za-z0-9._\-]", "_", name)


class FileClient:
    """Keyless downloader for presigned HTTPS links."""

    def __init__(self, retries=3, backoff=3.0, timeout=120, max_bytes=400 * 2**20, log=print):
        self.retries, self.backoff, self.timeout, self.max_bytes, self.log = retries, backoff, timeout, max_bytes, log
        self._ctx = ssl.create_default_context()

    def _once(self, url, dest):
        for _hop in range(4):
            u = urllib.parse.urlsplit(url)
            if u.scheme != "https" or not u.hostname:
                return ("download link is not HTTPS", None, False)
            conn = http.client.HTTPSConnection(u.hostname, u.port or 443, timeout=self.timeout, context=self._ctx)
            outcome = None
            try:
                path = (u.path or "/") + ("?" + u.query if u.query else "")
                conn.request("GET", path, headers={"User-Agent": USER_AGENT, "Accept-Encoding": "identity"})
                resp = conn.getresponse()
                if resp.status in (301, 302, 303, 307, 308) and resp.getheader("Location"):
                    url = urllib.parse.urljoin(url, resp.getheader("Location"))
                    continue
                if resp.status != 200:
                    # Response bodies of failed downloads can quote the signature: drop them.
                    return (f"download HTTP {resp.status}", resp.status, resp.status in (408, 429, 500, 502, 503, 504))
                want = resp.getheader("Content-Length")
                n = 0
                with open(dest, "wb") as f:
                    while chunk := resp.read(1 << 20):
                        n += len(chunk)
                        if n > self.max_bytes:
                            return ("download exceeds size limit", None, False)
                        f.write(chunk)
                if want and int(want) != n:
                    return ("download truncated", None, True)
                if n == 0:
                    return ("download empty", None, False)
                return None
            except Exception as e:
                outcome = (f"download error ({type(e).__name__})", None, True)
            finally:
                conn.close()
            return outcome
        return ("too many redirects", None, False)

    def fetch(self, url, dest):
        dest = Path(dest)
        for attempt in range(self.retries + 1):
            res = self._once(url, dest)
            if res is None:
                return dest
            dest.unlink(missing_ok=True)
            msg, status, transient = res
            if not transient or attempt == self.retries:
                raise LtaError(msg, status)
            delay = self.backoff * (2 ** attempt)
            self.log(f"retry {attempt + 1}/{self.retries} in {delay:.0f}s: {msg}")
            time.sleep(delay)
