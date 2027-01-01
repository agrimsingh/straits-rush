"""Makes the fitted-body tools of the promenade visitors importable here."""
import os, sys

sys.dont_write_bytecode = True
FIT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'promenade', 'fit')
if FIT not in sys.path: sys.path.insert(1, FIT)
import sheets  # noqa: E402,F401
