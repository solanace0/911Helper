"""OCR через Tesseract. В EXE Tesseract уже вложен — ничего ставить не нужно."""
import logging
import os
import shutil
from pathlib import Path

from .models import RawTable
from .paths import bundle_dir
from .table_builder import Word, words_to_rows

log = logging.getLogger("helper911")
SCALE = 2
WANTED_LANGS = ["ukr", "rus", "eng"]
_lang_cache: str | None = None


def _configure(pytesseract) -> str:
    global _lang_cache
    if _lang_cache is not None:
        return _lang_cache
    b = bundle_dir()
    cmd = None
    if b and (b / "tesseract" / "tesseract.exe").exists():
        cmd = b / "tesseract" / "tesseract.exe"
        os.environ["TESSDATA_PREFIX"] = str(b / "tesseract" / "tessdata")
    else:
        found = shutil.which("tesseract")
        default = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
        cmd = Path(found) if found else (default if default.exists() else None)
    if cmd is None:
        raise RuntimeError("Модуль распознавания (Tesseract) не найден.")
    pytesseract.pytesseract.tesseract_cmd = str(cmd)
    have = set(pytesseract.get_languages(config=""))
    langs = [l for l in WANTED_LANGS if l in have]
    if not langs:
        raise RuntimeError("В Tesseract нет языковых данных (ukr/rus/eng).")
    _lang_cache = "+".join(langs)
    log.info("OCR: tesseract=%s, языки=%s", cmd, _lang_cache)
    return _lang_cache


def ocr_table(img) -> RawTable:
    import cv2
    import numpy as np
    import pytesseract

    lang = _configure(pytesseract)
    gray = cv2.cvtColor(np.array(img.convert("RGB")), cv2.COLOR_RGB2GRAY)
    gray = cv2.resize(gray, None, fx=SCALE, fy=SCALE, interpolation=cv2.INTER_CUBIC)
    gray = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
    d = pytesseract.image_to_data(gray, lang=lang, config="--psm 6",
                                  output_type=pytesseract.Output.DICT)
    words = []
    for i, txt in enumerate(d["text"]):
        txt = txt.strip()
        try:
            conf = float(d["conf"][i])
        except ValueError:
            conf = -1
        if txt and conf >= 30:
            words.append(Word(txt, d["left"][i] / SCALE, d["top"][i] / SCALE,
                              d["width"][i] / SCALE, d["height"][i] / SCALE))
    rows = words_to_rows(words)
    log.info("OCR: слов=%d, строк=%d", len(words), len(rows))
    return RawTable("ocr", [], rows, source="window screenshot")
