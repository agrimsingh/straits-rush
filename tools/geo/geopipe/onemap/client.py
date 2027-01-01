"""Throttled, cached client for the OneMap 2D search, reverse geocode and themes APIs.

Credentials are read from the environment only when a token is needed. The token lives in memory.
Nothing here logs request headers, request bodies or auth response bodies.
"""
import gzip, json, os, threading, time, urllib.error, urllib.parse, urllib.request

HOST = "https://www.onemap.gov.sg"
AUTH_PATH = "/api/auth/post/getToken"
SEARCH = "/api/common/elastic/search"
REVERSE = "/api/public/revgeocode"
THEME_LIST = "/api/public/themesvc/getAllThemesInfo"
THEME = "/api/public/themesvc/retrieveTheme"
ALLOWED = {SEARCH, REVERSE, THEME_LIST, THEME}
USER_AGENT = "geopipe-onemap/1.0 (offline geocoding; cached)"
CACHE_FILE = "onemap-responses.jsonl.gz"


class Budget(Exception):
    """The per-run call cap was reached."""


class ApiError(Exception):
    def __init__(self, status, what):
        super().__init__(f"OneMap {what}: HTTP {status}")
        self.status = status


class Stop(Exception):
    """Authentication failed, access was denied, or throttling persisted."""


def have_credentials():
    return bool(os.environ.get("ONEMAP_API_EMAIL") and os.environ.get("ONEMAP_API_PASSWORD"))


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


_opener = urllib.request.build_opener(_NoRedirect)


def http(url, headers, body=None):
    req = urllib.request.Request(url, data=body, headers={"User-Agent": USER_AGENT, "Accept": "application/json", **headers})
    try:
        with _opener.open(req, timeout=60) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers or {}), e.read()
    except (urllib.error.URLError, TimeoutError, OSError):
        return 0, {}, b""


class Cache:
    """One gzip file of JSON lines {k, t, v}. Later lines win."""

    def __init__(self, folder):
        os.makedirs(folder, exist_ok=True)
        self.path = os.path.join(folder, CACHE_FILE)
        self.data = {}
        self.dirty = 0
        if os.path.exists(self.path):
            with gzip.open(self.path, "rt", encoding="utf-8") as f:
                for line in f:
                    e = json.loads(line)
                    self.data[e["k"]] = e

    def get(self, k):
        e = self.data.get(k)
        return None if e is None else e["v"]

    def put(self, k, v):
        self.data[k] = {"k": k, "t": time.strftime("%Y-%m-%d"), "v": v}
        self.dirty += 1
        if self.dirty >= 100:
            self.flush()

    def flush(self):
        if not self.dirty and os.path.exists(self.path):
            return
        tmp = self.path + ".tmp"
        with gzip.open(tmp, "wt", encoding="utf-8") as f:
            for k in sorted(self.data):
                f.write(json.dumps(self.data[k], ensure_ascii=False, separators=(",", ":")) + "\n")
        os.replace(tmp, self.path)
        self.dirty = 0

    def dates(self):
        return sorted({e["t"] for e in self.data.values()})


def _key(path, params):
    return path + "?" + urllib.parse.urlencode(sorted(params.items()))


class Client:
    def __init__(self, cache, rate=2.0, max_calls=2500, transport=http, sleep=time.sleep, offline=False):
        self.cache = cache
        self.gap = 1.0 / min(rate, 3.0)
        self.max_calls = max_calls
        self.transport, self.sleep, self.offline = transport, sleep, offline
        self.calls = self.hits = self.throttled = 0
        self._last = 0.0
        self.__token = None
        self.__expiry = 0.0
        self._auths = 0
        self._lock = threading.Lock()
        self._auth_lock = threading.Lock()

    def __repr__(self):
        return f"<OneMap Client calls={self.calls}>"

    def _send(self, url, headers, body=None):
        with self._lock:
            if self.calls >= self.max_calls:
                raise Budget()
            now = time.monotonic()
            self._last = max(now, self._last + self.gap)
            wait = self._last - now
            self.calls += 1
        if wait > 0:
            self.sleep(wait)
        return self.transport(url, headers, body)

    def _auth(self):
        if self._auths >= 2:
            raise Stop("OneMap authentication failed repeatedly")
        self._auths += 1
        body = json.dumps({"email": os.environ["ONEMAP_API_EMAIL"], "password": os.environ["ONEMAP_API_PASSWORD"]}).encode()
        status, _, raw = self._send(HOST + AUTH_PATH, {"Content-Type": "application/json"}, body)
        try:
            d = json.loads(raw) if status == 200 else {}
            self.__token = d["access_token"]
            self.__expiry = float(d.get("expiry_timestamp") or time.time() + 3600)
        except (ValueError, KeyError, TypeError):
            raise Stop(f"OneMap authentication failed (HTTP {status})") from None

    def cached(self, path, params):
        return self.cache.get(_key(path, params))

    def get(self, path, params, clean=None):
        """`clean(response)` strips unwanted fields before anything is cached."""
        if path not in ALLOWED:
            raise ValueError(f"endpoint not allowed: {path}")
        k = _key(path, params)
        v = self.cache.get(k)
        if v is not None:
            self.hits += 1
            return v
        if self.offline:
            raise Budget()
        status = 0
        for attempt in range(6):
            with self._auth_lock:
                if self.__token is None or time.time() > self.__expiry - 60:
                    self._auth()
            status, headers, raw = self._send(HOST + k, {"Authorization": self.__token})
            if status == 200:
                try:
                    d = json.loads(raw)
                except ValueError:
                    d = None
                if isinstance(d, dict) and not d.get("error"):
                    v = clean(d) if clean else d
                    with self._lock:
                        self.cache.put(k, v)
                    return v
                if d is not None:
                    raise ApiError(status, path)
            elif status == 401 and self._auths < 2:
                self.__token = None
                continue
            elif status in (401, 403):
                raise Stop(f"OneMap {path}: HTTP {status}") if path in (SEARCH, REVERSE) or status == 401 else ApiError(status, path)
            elif 0 < status < 500 and status != 429:
                raise ApiError(status, path)
            elif status == 429:
                self.throttled += 1
                self.gap = min(self.gap * 1.5, 5.0)
            ra = str({h.lower(): x for h, x in headers.items()}.get("retry-after", ""))
            self.sleep(min(float(ra), 120) if ra.replace(".", "", 1).isdigit() else 2 ** (attempt + 1))
        raise Stop(f"OneMap {path}: giving up after HTTP {status}")

    # Endpoint wrappers
    @staticmethod
    def reverse_params(lat, lon, buffer):
        return {"location": f"{lat:.6f},{lon:.6f}", "buffer": int(buffer), "addressType": "All"}

    def reverse(self, lat, lon, buffer):
        return self.get(REVERSE, self.reverse_params(lat, lon, buffer),
                        lambda d: {"r": [{k: v for k, v in r.items() if k not in ("X", "Y")} for r in d.get("GeocodeInfo") or []]})["r"]

    def search(self, q):
        p = {"searchVal": q, "returnGeom": "Y", "getAddrDetails": "Y", "pageNum": 1}
        return self.get(SEARCH, p, lambda d: {"n": d.get("found", 0), "r": [
            {k: v for k, v in r.items() if k not in ("X", "Y", "LONGTITUDE")} for r in d.get("results") or []]})

    def theme_list(self):
        return self.get(THEME_LIST, {"moreInfo": "Y"}).get("Theme_Names", [])
