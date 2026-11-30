"""Binary packs: named typed arrays concatenated (4-byte aligned) and gzipped. world.json describes them.

Array descriptor: {"type": "u8|i8|u16|i16|u32|f32", "offset": <byte offset>, "length": <element count>}.
Height grids use the "pred16" encoding: heights quantised to `step` above `base`, then the planar
predictor residual r = q[z][x] - (q[z][x-1] + q[z-1][x] - q[z-1][x-1]) (first row/column: previous value),
zigzag-mapped to uint16 and split into a low-byte plane and a high-byte plane (both u8, nx*nz each).
"""
import gzip

import numpy as np

TYPES = {np.uint8: "u8", np.int8: "i8", np.uint16: "u16", np.int16: "i16", np.uint32: "u32", np.float32: "f32"}


class Pack:
    def __init__(self):
        self.parts: list[bytes] = []
        self.size = 0
        self.arrays: dict[str, dict] = {}

    def add(self, name: str, a: np.ndarray) -> dict:
        a = np.ascontiguousarray(a)
        t = TYPES[a.dtype.type]
        pad = (-self.size) % 4
        if pad:
            self.parts.append(b"\0" * pad)
            self.size += pad
        d = {"type": t, "offset": self.size, "length": int(a.size)}
        b = a.astype(a.dtype.newbyteorder("<"), copy=False).tobytes()
        self.parts.append(b)
        self.size += len(b)
        self.arrays[name] = d
        return d

    def write(self, path) -> int:
        data = gzip.compress(b"".join(self.parts), compresslevel=9, mtime=0)
        path.write_bytes(data)
        return len(data)


def encode_grid(h: np.ndarray, step: float):
    """pred16 encoding. Returns (lo, hi, base); exact inverse in decode_grid."""
    h = np.asarray(h, np.float64)
    base = float(np.floor(np.nanmin(h) / step) * step)
    q = np.round((np.nan_to_num(h, nan=base) - base) / step).astype(np.int64)
    if q.max() > 65535:
        raise ValueError("height range too large for pred16 at this step")
    r = np.empty_like(q)
    r[0, 0] = q[0, 0]
    r[0, 1:] = q[0, 1:] - q[0, :-1]
    r[1:, 0] = q[1:, 0] - q[:-1, 0]
    r[1:, 1:] = q[1:, 1:] - (q[1:, :-1] + q[:-1, 1:] - q[:-1, :-1])
    r16 = (r & 0xFFFF).astype(np.uint16).view(np.int16).astype(np.int32)
    zz = ((r16 << 1) ^ (r16 >> 15)) & 0xFFFF
    return (zz & 0xFF).astype(np.uint8), (zz >> 8).astype(np.uint8), base


def decode_grid(lo: np.ndarray, hi: np.ndarray, nx: int, nz: int, base: float, step: float) -> np.ndarray:
    zz = lo.astype(np.int64) | (hi.astype(np.int64) << 8)
    r = (zz >> 1) ^ -(zz & 1)
    r = r.reshape(nz, nx)
    q = np.zeros((nz, nx), np.int64)
    for iz in range(nz):
        if iz == 0:
            q[0] = np.cumsum(r[0])
        else:
            # q[iz][x] = r + q[iz][x-1] + q[iz-1][x] - q[iz-1][x-1]  =>  cumulative sum of (r + dq_prev)
            prev = q[iz - 1]
            dprev = np.concatenate([[prev[0]], np.diff(prev)])
            q[iz] = np.cumsum(r[iz] + dprev)
    q &= 0xFFFF
    return (base + q * step).astype(np.float32)


def quantize_unit(v: np.ndarray, lo: float, hi: float) -> np.ndarray:
    """Maps [lo, hi] to uint16 0..65535."""
    span = max(hi - lo, 1e-9)
    return np.clip(np.round((np.asarray(v, np.float64) - lo) / span * 65535), 0, 65535).astype(np.uint16)


def normal_i8(n: np.ndarray) -> np.ndarray:
    return np.clip(np.round(np.asarray(n) * 127), -127, 127).astype(np.int8)
