"""Install the pinned offline model during setup, never from a data request."""
import hashlib
from pathlib import Path
import tempfile
import time

MODEL_DIR = Path(__file__).resolve().parent / ".venv" / "m2m100"
REVISION = "7c1b2620a4e58dacecbd8bf89cfd6da7eb9eb7b0"
SOURCE = f"https://huggingface.co/jncraton/m2m100_418M-ct2-int8/resolve/{REVISION}"
FILES = {
    "config.json": "4244772990e30069563e3ddfb4ad6dc95bdfd2ac3de667ea8858c9b0a8433fa8",
    "shared_vocabulary.json": "7eb5d0ff184c6095c7c10f9911c0aea492250abd12854f9c3d787c64b1c6397e",
    "sentencepiece.bpe.model": "d8f7c76ed2a5e0822be39f0a4f95a55eb19c78f4593ce609e2edbc2aea4d380a",
    "model.bin": "d6703dd9f920ff896e45c3d97b490761bed5944937b90bbe6a7245f5652542d4",
}


def install():
    import requests

    MODEL_DIR.mkdir(exist_ok=True, parents=True)
    for name, checksum in FILES.items():
        path = MODEL_DIR / name
        if path.exists():
            with path.open("rb") as f:
                if hashlib.file_digest(f, "sha256").hexdigest() == checksum:
                    continue
        print(f"Installing local translation model: {name}", flush=True)
        for attempt in range(3):
            temp = None
            try:
                digest = hashlib.sha256()
                with requests.get(f"{SOURCE}/{name}", stream=True, timeout=(15, 90)) as response:
                    response.raise_for_status()
                    with tempfile.NamedTemporaryFile(dir=MODEL_DIR, delete=False) as out:
                        temp = Path(out.name)
                        for chunk in response.iter_content(1024 * 1024):
                            digest.update(chunk)
                            out.write(chunk)
                if digest.hexdigest() != checksum:
                    raise ValueError(f"Incorrect checksum for {name}")
                temp.chmod(0o644)
                temp.replace(path)
                break
            except (requests.RequestException, ValueError):
                if attempt == 2:
                    raise
                time.sleep(2**attempt)
            finally:
                if temp:
                    temp.unlink(missing_ok=True)


if __name__ == "__main__":
    install()
