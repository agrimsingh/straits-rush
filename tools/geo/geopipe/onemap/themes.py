"""The few OneMap themes useful for the city that data.gov.sg, LTA and OSM don't offer."""
import zlib

from ..common import r2
from ..frame import to_xz
from . import addr
from .client import THEME, ApiError

THEMES = {
    "deliverywaitingbay_bicycle": ("delivery-bay-bicycle", ("DESCRIPTION",)),
    "deliverywaitingbay_motorcycle": ("delivery-bay-motorcycle", ("DESCRIPTION",)),
    "ura_popspoints_pt": ("public-space", ("DESCRIPTION", "PUBLICSPACESIZE")),
}
BASE = ("NAME", "Type", "LatLng", "ADDRESSBLOCKHOUSENUMBER", "ADDRESSSTREETNAME", "ADDRESSPOSTALCODE")


def build_themes(client, cov, index):
    w, s, e, n = cov.lonlat_bbox()
    avail = {t["QUERYNAME"] for t in client.theme_list()}
    items, meta, errors = {}, [], []
    for q, (kind, extra) in THEMES.items():
        if q not in avail:
            errors.append(f"{q}: not available")
            continue
        keep = BASE + extra
        clean = lambda d: {"r": [{k: v for k, v in r.items() if i == 0 or k in keep}
                                 for i, r in enumerate(d.get("SrchResults") or [])]}
        try:
            rows = client.get(THEME, {"queryName": q, "extents": f"{s:.5f},{w:.5f},{n:.5f},{e:.5f}"}, clean)["r"]
        except ApiError as err:
            errors.append(f"{q}: {err}")
            continue
        if not rows:
            continue
        head = rows[0]
        count = 0
        for r in rows[1:]:
            if r.get("Type") != "Point":
                continue
            lat, lon = (float(v) for v in r["LatLng"].split(",")[:2])
            x, z = to_xz(lon, lat)
            if not cov.contains(x, z):
                continue
            name = addr.clean(r.get("NAME")) or kind
            ident = f"theme-{kind}-{zlib.crc32(f'{name}|{x:.0f}|{z:.0f}'.encode()):08x}"
            it = {"id": ident, "form": "point", "theme": q, "kind": kind, "name": name,
                  "description": addr.clean(r.get("DESCRIPTION")), "x": r2(x), "z": r2(z),
                  "upcoming": name.lower().startswith("[upcoming]"),
                  "buildingId": index.locate(x, z, 25)[0], "source": f"onemap:theme:{q}"}
            hn, st = addr.clean(r.get("ADDRESSBLOCKHOUSENUMBER")), addr.clean(r.get("ADDRESSSTREETNAME"))
            pc = addr.postcode(r.get("ADDRESSPOSTALCODE"))
            if hn or st or pc:
                it["address"] = addr.v0_address(hn, st, pc)
            if addr.clean(r.get("PUBLICSPACESIZE")):
                it["areaM2"] = float(r["PUBLICSPACESIZE"].replace(",", ""))
            items[ident] = it
            count += 1
        meta.append({"theme": q, "name": head.get("Theme_Name"), "owner": head.get("Owner"),
                     "updated": (head.get("DateTime") or "")[:10], "count": count})
    return [items[k] for k in sorted(items)], meta, errors
