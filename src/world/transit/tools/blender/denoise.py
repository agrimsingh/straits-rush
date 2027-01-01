"""Open Image Denoise through the library shipped with Blender. Returns None when unavailable."""
import ctypes
import glob
import os
import sys

import numpy as np


def _lib():
    roots = [os.path.dirname(os.path.realpath(sys.executable))]
    try:
        import bpy
        roots.insert(0, os.path.dirname(bpy.app.binary_path))
    except ImportError:
        pass
    for r in roots:
        for pat in ('../Resources/lib/libOpenImageDenoise*.dylib', 'lib/libOpenImageDenoise.so*', 'blender.shared/OpenImageDenoise.dll', 'OpenImageDenoise.dll'):
            for f in sorted(glob.glob(os.path.join(r, pat))):
                if 'core' not in f and 'device' not in f:
                    return ctypes.CDLL(f)
    return None


def denoise(img):
    """Denoise an (h, w, 3) HDR lightmap."""
    L = _lib()
    if L is None:
        return None
    vp, cp, sz = ctypes.c_void_p, ctypes.c_char_p, ctypes.c_size_t
    L.oidnNewDevice.restype = vp
    L.oidnNewFilter.restype = vp
    L.oidnNewFilter.argtypes = [vp, cp]
    L.oidnSetFilterImage.argtypes = [vp, cp, vp, ctypes.c_int, sz, sz, sz, sz, sz]
    L.oidnNewBuffer.restype = vp; L.oidnNewBuffer.argtypes = [vp, sz]
    L.oidnWriteBuffer.argtypes = [vp, sz, sz, vp]; L.oidnReadBuffer.argtypes = [vp, sz, sz, vp]
    for f in ('oidnCommitDevice', 'oidnCommitFilter', 'oidnExecuteFilter', 'oidnReleaseFilter', 'oidnReleaseDevice', 'oidnReleaseBuffer'):
        getattr(L, f).argtypes = [vp]
    L.oidnGetDeviceError.argtypes = [vp, ctypes.POINTER(cp)]
    src = np.ascontiguousarray(np.nan_to_num(np.maximum(img, 0)), np.float32)
    dst = np.zeros_like(src)
    h, w = src.shape[:2]
    dev = L.oidnNewDevice(1)  # CPU
    L.oidnCommitDevice(dev)
    f = L.oidnNewFilter(dev, b'RT')
    L.oidnSetFilterBool.argtypes = [vp, cp, ctypes.c_bool]
    L.oidnSetFilterBool(f, b'hdr', True)
    a, b = L.oidnNewBuffer(dev, src.nbytes), L.oidnNewBuffer(dev, src.nbytes)
    L.oidnWriteBuffer(a, 0, src.nbytes, src.ctypes.data)
    L.oidnSetFilterImage(f, b'color', a, 3, w, h, 0, 0, 0)
    L.oidnSetFilterImage(f, b'output', b, 3, w, h, 0, 0, 0)
    L.oidnCommitFilter(f)
    L.oidnExecuteFilter(f)
    msg = cp()
    err = L.oidnGetDeviceError(dev, ctypes.byref(msg))
    err, text = err, msg.value
    L.oidnReadBuffer(b, 0, dst.nbytes, dst.ctypes.data)
    L.oidnReleaseBuffer(a); L.oidnReleaseBuffer(b)
    L.oidnReleaseFilter(f)
    L.oidnReleaseDevice(dev)
    if err:
        print('denoise failed', err, text)
        return None
    return dst
