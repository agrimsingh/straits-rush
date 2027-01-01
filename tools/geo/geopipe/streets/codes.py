"""Decoded LTA type codes.

Sources: LTA DataMall Geospatial User Guide v1.4, LTA GIS Data Hub Data Collection
Specification v3.3, and the TYP_NAM labels of the matching data.gov.sg layers.
For lane markings the DataMall guide's 2021 letters Q, R, S, S1, V disagree with the
current data; the data follows the Data Hub v3.3 codes (confirmed against data.gov.sg).
"""
import re

# LVL_NUM -> stacking level
LEVELS = {2: 0, 8: -1, 7: -2, 9: 1, 10: 2}
TEMPORARY_LEVEL = 16

# code -> (subtype, colour, part_time)
ARROWS = {
    "A": ("right", "white", False), "B": ("straight_left", "white", False),
    "C": ("straight_right", "white", False), "D": ("straight", "white", False),
    "E": ("left", "white", False), "F": ("left_right", "white", False),
    "G": ("merge_left", "white", False), "H": ("merge_right", "white", False),
    "I": ("straight_left_right", "white", False), "J": ("straight_right", "yellow", False),
    "K": ("straight_right", "white", True), "L": ("right", "white", True),
    "M": ("left", "white", True), "N": ("straight", "white", True),
    "O": ("left_right", "white", True), "P": ("straight_left", "white", True),
    "Q": ("u_turn", "white", False),
}


def _s(subtype, colour, pattern, width, dash=None, double=False, desc="", **extra):
    d = {"subtype": subtype, "colour": colour, "pattern": pattern, "width": width}
    if dash:
        d["dash"] = list(dash)
    if double:
        d["double"] = True
    d.update(extra)
    d["description"] = desc
    return d


W, Y, R = "white", "yellow", "red"
# Values marked styleEstimated are not given in the specification.
LANES = {
    "A": _s("aux_lane_edge", W, "dash", 0.1, (1, 1), desc="Carriageway edge beside auxiliary lane, turning lane or lay-by"),
    "A1": _s("bus_lane_break", Y, "dash", 0.1, (1, 1), desc="Break in bus lane for turning traffic", busLane="normal"),
    "A2": _s("speed_change_lane", W, "dash", 0.2, (1, 1), desc="Carriageway edge at expressway acceleration/deceleration lane"),
    "A3": _s("bus_lane_guide", Y, "dash", 0.3, (1, 1), desc="Bus lane guide line for traffic emerging from a side road", busLane="normal"),
    "A4": _s("crossing_edge", W, "dash", 0.2, (0.2, 0.3), desc="Edge of signalised pedestrian crossing"),
    "A5": _s("junction_guide", W, "dash", 0.1, (1, 3), desc="Guide line across a wide or skewed junction"),
    "A6": _s("full_day_bus_lane_break", R, "dash", 0.15, (1, 1), desc="Break in full-day bus lane", busLane="full_day", secondColour=Y, secondWidth=0.1),
    "A7": _s("full_day_bus_lane_guide", R, "dash", 0.15, (1, 1), desc="Full-day bus lane guide line", busLane="full_day", secondColour=Y, secondWidth=0.3),
    "A8": _s("cycle_crossing_edge", W, "dash", 0.4, (0.4, 0.4), desc="Edge of signalised bicycle crossing"),
    "B": _s("lane", W, "dash", 0.1, (2, 4), desc="Lane divider"),
    "B1": _s("lane_expressway", W, "dash", 0.1, (2, 10), desc="Lane divider on expressways"),
    "B2": _s("lane_broad", W, "dash", 0.25, (2, 4), desc="Broader alignment lane marking"),
    "C": _s("lane_approach", W, "dash", 0.1, (4, 2), desc="Lane divider approaching a signalised stop line"),
    "C1": _s("kerb_guide", W, "dash", 0.2, (4, 2), desc="Edge line guiding vehicles away from the kerb"),
    "D": _s("give_way", W, "dash", 0.1, (1, 1), True, "Give way line"),
    "D1": _s("give_way_bus", W, "dash", 0.1, (0.5, 0.5), True, "Give way to buses line"),
    "E": _s("centre_dashed", W, "dash", 0.15, (2.75, 2.75), desc="Dashed centre line"),
    "F": _s("centre_solid", W, "solid", 0.15, desc="Continuous white line: centre line, hatching and chevrons"),
    "G": _s("no_parking_day", Y, "solid", 0.15, desc="Single yellow line, no parking 7am-7pm except Sundays and holidays"),
    "H": _s("double_white", W, "solid", 0.1, double=True, desc="Double continuous white line, no crossing"),
    "I": _s("no_parking", Y, "solid", 0.1, double=True, desc="Double yellow line, no parking at any time"),
    "J": _s("stop_or_shoulder", W, "solid", 0.3, desc="Stop line, or expressway shoulder edge line"),
    "K": _s("zigzag", W, "zigzag", 0.1, desc="Zigzag approaching a zebra crossing"),
    "L": _s("bus_lane", Y, "solid", 0.3, desc="Bus lane line", busLane="normal"),
    "M": _s("edge", W, "solid", 0.2, desc="Edge line beside centre divider"),
    "N": _s("yellow_box", Y, "solid", 0.2, desc="Yellow box junction (0.45 m sides, 0.2 m diagonals)", sideWidth=0.45),
    "O": _s("zigzag_no_parking", Y, "zigzag", 0.1, desc="Yellow zigzag, no parking"),
    "P": _s("zigzag_no_stopping", Y, "zigzag", 0.1, double=True, desc="Double yellow zigzag, no stopping"),
    "Q": _s("full_day_bus_lane", R, "solid", 0.15, desc="Full-day bus lane line", busLane="full_day", secondColour=Y, secondWidth=0.3),
    "Q1": _s("full_day_bus_lane", R, "solid", 0.15, desc="Full-day bus lane line (obsolete style)", busLane="full_day"),
    "Q2": _s("full_day_bus_lane_break", R, "dash", 0.15, (1, 1), desc="Break in full-day bus lane (obsolete style)", busLane="full_day", styleEstimated=True),
    "R": _s("vibraline", W, "solid", 0.3, desc="Vibraline (profiled edge line)"),
    "S": _s("bus_zone", Y, "solid", 0.2, desc="Bus stop zone outline", styleEstimated=True),
    "T": _s("turning_pocket", W, "dash", 0.2, (1, 1), desc="Turning pocket outline", styleEstimated=True),
    "U": _s("crossing_ahead", W, "symbol", 0.15, desc="Pedestrian crossing ahead marking", styleEstimated=True),
    "V": _s("rumble_strip", Y, "dash", 0.6, (0.6, 0.2), desc="Silver zone rumble strip", styleEstimated=True),
    "W": _s("waveline", Y, "solid", 0.2, desc="Corrugated reflective sheeting on bends (yellow with black arrows)", secondColour="black", styleEstimated=True),
    "X": _s("calming", W, "symbol", 0.15, desc="Traffic calming marking", styleEstimated=True),
    "Y": _s("give_way_bus_box", Y, "solid", 0.2, desc="Mandatory give way to buses yellow triangle", styleEstimated=True),
    "Z": _s("multi_arrow", W, "symbol", 0.2, desc="Multi-headed arrow outline", styleEstimated=True),
}

# code -> (subtype, compass offset from BEARG_NUM to facing direction, offset uncertain)
# The offsets are measured: LTA rotates a per-type map symbol (see SCHEMA.md).
SIGNALS = {
    "G": ("ground", 0, False), "G+": ("ground_green_man_plus", 0, False),
    "M": ("miniature", 0, False), "A": ("advance_warning", 0, False),
    "H": ("overhead", 90, False), "C": ("overhead_median", -90, False),
    "F": ("filter_arrow", -90, True), "R": ("rag_arrow", -90, True), "RAG": ("rag_arrow", -90, True),
    "P": ("pedestrian", 0, False), "PC": ("pedestrian_countdown", 0, False),
    "T": ("countdown_timer", 180, False), "BCS": ("bicycle", 0, True),
    "N": ("beacon", 180, True), "B": ("bus_b_signal", 0, True), "J": ("jumping_amber", 0, True),
    "FL": ("floodlight", 0, True), "SZ": ("school_zone", 0, True),
}
PED_SIGNALS = {"P", "PC", "T"}
VEH_SIGNALS = {"G", "G+", "M", "H", "C", "F", "R", "RAG", "B"}

SIGN_MOUNTS = {"P": "pole", "Q": "two_poles", "B": "bridge", "G": "gantry", "W": "wall", "L": "lamp_post",
               "S": "signal", "X": "other"}
SIGN_CATEGORIES = [(1001, 1999, "prohibitory"), (2001, 2999, "warning"), (3001, 3999, "information"),
                   (4001, 4999, "supplementary"), (5001, 5999, "mandatory"), (6001, 6999, "street_name"),
                   (7000, 7999, "cycling"), (9001, 9299, "flyover_name"), (9300, 9399, "tunnel_name"),
                   (9400, 9499, "underpass_name"), (9500, 9599, "viaduct_name")]


def sign_category(code):
    try:
        n = int(code)
    except (TypeError, ValueError):
        return None
    return next((c for a, b, c in SIGN_CATEGORIES if a <= n <= b), None)


def sign_text(desc):
    if not desc:
        return None
    return re.sub(r"\s*\[[^\]]*\]\s*$", "", desc).strip() or None


def sign_value(desc):
    """Numeric limit carried by a sign: (field, value)."""
    if not desc:
        return None
    m = re.search(r"speed limit\s*[-–]?\s*(\d+)", desc, re.I)
    if m:
        return "speedLimit", int(m.group(1))
    m = re.search(r"height limit\s*[-–]?\s*(\d+(?:\.\d+)?)\s*m", desc, re.I)
    if m:
        return "heightLimit", float(m.group(1))
    return None


TAXI = {"TSTAND": "stand", "TSTOP": "stop", "TPD": "pickup_dropoff"}
GANTRY = {"P": "erp", "D": "directional", "E": "emas", "H": "height_limit"}
PED_BRIDGE = {"PO": ("overhead_bridge", "overhead_bridge", 1), "PU": ("underpass", "underpass", -1),
              "FB": ("footbridge", "footbridge", 0), "PB": ("footbridge", "pedestrian_bridge", 0),
              "BW": ("footbridge", "boardwalk", 0), "EB": ("overhead_bridge", "eco_bridge", 1)}
VEH_BRIDGE = {"FL": ("flyover", 1), "VB": ("vehicle_bridge", 0), "VU": ("vehicle_underpass", -1),
              "VT": ("vehicle_tunnel", -1), "BC": ("culvert", 0)}
ROAD_CAT = {"CAT1": "expressway", "CAT2": "major_arterial", "CAT3": "minor_arterial", "CAT4": "primary_access",
            "CAT5": "local_access", "SLIP_ROAD": "slip_road"}
# CHSCS matches "Coloured High Strength Coating System" in LTA's Walking & Cycling Design Guide;
# the others are read from their abbreviations.
CYCLE_SURFACE = {"CHSCS": "coated_red", "CWC": "concrete_coated", "CWOC": "concrete", "ASWC": "asphalt_coated",
                 "ASWOC": "asphalt", "FRPCC": "coated_red", "OTHR": "other"}

_GRAPHIC = re.compile(r"LOGO|ARROW|FOOTPRINT|TRIANGLE|_TRCM_|_BLM_|PYRAMID|LOOK|HANDICAP|CYCLING LANE|SYMBOL", re.I)
_YELLOW_WORDS = {"BUS", "BUSES", "TAXI", "ONLY", "ZONE", "LANE", "BAY", "PICK", "UP", "PICK-UP", "DROP", "OFF",
                 "DROP-OFF", "LOADING"}
_EXPRESSWAYS = {"AYE", "BKE", "CTE", "ECP", "KJE", "KPE", "MCE", "PIE", "SLE", "TPE", "NSC"}


def word_kind(text):
    """(subtype, colour) for a painted word. Colours follow the usual Singapore convention."""
    t = text.strip().upper()
    if _GRAPHIC.search(t):
        return "graphic", W
    if re.match(r"^\d{1,2}:\d{2}", t):
        return "bus_lane_hours", Y
    if re.match(r"^\d{2}S?$", t):
        return "speed", W
    if re.match(r"^\d$", t):
        return "number", W
    if t.strip("()") in _EXPRESSWAYS:
        return "route", W
    if t in _YELLOW_WORDS:
        return "reserved", Y
    return "text", W
