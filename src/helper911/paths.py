import os
import sys
from pathlib import Path


def app_data_dir() -> Path:
    p = Path(os.environ.get("APPDATA", str(Path.home()))) / "911Helper"
    p.mkdir(parents=True, exist_ok=True)
    return p


def default_output_dir() -> Path:
    return Path.home() / "Documents" / "911Helper"


def bundle_dir() -> Path | None:
    """Папка распакованного PyInstaller-бандла (None при запуске из исходников)."""
    m = getattr(sys, "_MEIPASS", None)
    return Path(m) if m else None
