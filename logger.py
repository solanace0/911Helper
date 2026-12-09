import logging
from logging.handlers import RotatingFileHandler

from .paths import app_data_dir


def setup_logging() -> logging.Logger:
    log = logging.getLogger("helper911")
    if log.handlers:
        return log
    log.setLevel(logging.INFO)
    d = app_data_dir() / "logs"
    d.mkdir(parents=True, exist_ok=True)
    h = RotatingFileHandler(d / "911helper.log", maxBytes=1_000_000, backupCount=5, encoding="utf-8")
    h.setFormatter(logging.Formatter("%(asctime)s [%(levelname)s] %(message)s"))
    log.addHandler(h)
    return log
