import numpy as np
from PIL import Image

SIZE = (480, 270)


def signature(img: Image.Image) -> np.ndarray:
    return np.asarray(img.convert("L").resize(SIZE, Image.BOX), dtype=np.int16)


def has_changed(prev, cur, pixel_diff: int = 30, min_pixels: int = 15) -> bool:
    """True, если картинка заметно отличается от предыдущей (мелкий шум/мигание курсора игнорируется)."""
    if prev is None or prev.shape != cur.shape:
        return True
    return int((np.abs(prev - cur) > pixel_diff).sum()) >= min_pixels
