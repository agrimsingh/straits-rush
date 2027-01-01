"""Intermediate place record shared by all loaders."""
from dataclasses import dataclass, field


@dataclass
class Rec:
    id: str
    src: str                 # source family + dataset, e.g. "osm", "overture", "gov:hawker"
    name: str
    x: float
    z: float
    cat: str
    sub: str
    conf: float
    names: dict = field(default_factory=dict)
    alt: list = field(default_factory=list)
    short: str = None
    brand: str = None
    brand_wd: str = None
    wd: str = None
    wiki: bool = False
    hours: str = None
    unit: str = None
    order: int = None
    level: int = None
    level_hint: int = None   # weak signal such as location=underground or 71A
    postcode: str = None
    houses: list = field(default_factory=list)   # [(house, [street candidates])]
    street: str = None       # normalised street from the address
    osm_ref: str = None      # OSM feature that is itself a building outline or part
    geom: object = None
    mode: str = "add"        # add | strict | corroborate
    weight: float = 0.0      # extra prominence (rooms, stalls, sitelinks)
    size: float = None       # stalls / rooms
    web: bool = False
    building: int = None
    bx: float = None         # position used for layout (address-corrected)
    bz: float = None
    bkey: str = ""
    keys: list = field(default_factory=list)
    prov: str = None
    pinned: bool = False     # matched to its building by exact address
    span: list = field(default_factory=list)

    def __post_init__(self):
        self.bx, self.bz = self.x, self.z

    @property
    def family(self):
        return self.src.split(":")[0]
