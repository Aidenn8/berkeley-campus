"""Cached HTTP downloads. Everything fetched lands under pipeline/cache/ and is reused on later runs."""
import time
from pathlib import Path

import requests

from .config import CACHE, USER_AGENT

_session = requests.Session()
_session.headers["User-Agent"] = USER_AGENT


def cached(url: str, rel: str, *, data: dict | None = None, retries: int = 4, timeout: int = 300) -> Path:
    """Downloads url (POST if data is given) to CACHE/rel once; returns the local path."""
    path = CACHE / rel
    if path.exists() and path.stat().st_size > 0:
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    err: Exception | None = None
    for attempt in range(retries):
        try:
            if data is not None:
                r = _session.post(url, data=data, timeout=timeout)
            else:
                r = _session.get(url, timeout=timeout)
            if r.status_code == 404:
                raise FileNotFoundError(url)
            r.raise_for_status()
            tmp = path.with_suffix(path.suffix + ".part")
            tmp.write_bytes(r.content)
            tmp.rename(path)
            return path
        except FileNotFoundError:
            raise
        except Exception as e:  # network hiccup or rate limit: back off and retry
            err = e
            time.sleep(2 + 6 * attempt)
    raise RuntimeError(f"download failed: {url}: {err}")
