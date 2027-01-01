"""Machine-readable outcome of the terms review in TERMS.md."""

LICENCE = "sg-odl-1.0"
LICENCE_URL = "https://www.onemap.gov.sg/legal/opendatalicence.html"


def notice(dataset, date):
    return (f"Contains information from {dataset} accessed on {date} from OneMap (Singapore Land Authority) "
            f"which is made available under the terms of the Singapore Open Data Licence version 1.0 {LICENCE_URL}")


POLICY = {
    "schema": "geo.onemap-policy",
    "reviewed": "2026-12-29",
    "verdict": "ship-allowed",
    "licence": LICENCE,
    "licenceUrl": LICENCE_URL,
    "terms": ["https://www.onemap.gov.sg/legal/apitermsofservice.html", LICENCE_URL],
    "review": "TERMS.md",
    "apis": ["search", "reversegeocode", "themes"],
    "excluded": ["onemap-3d"],
    "allow": {
        "cacheInternal": True,
        "shipDerivedPositions": True,
        "shipMatches": True,
        "shipNames": True,
        "shipAddresses": True,
        "shipPostcodes": True,
        "shipThemes": True,
        "personalData": False,
        "uploadToOsm": False,
    },
    "require": ["conspicuous-attribution-with-licence-link", "no-implied-endorsement", "keep-source-and-licence-per-item",
                "keep-credentials-secret"],
    "notes": ["No trademark rights in names.", "The licence includes an indemnity clause."],
}
