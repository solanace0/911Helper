"""Снимок конкретного окна (PrintWindow — работает, даже если окно частично перекрыто)."""
import ctypes
import logging
from ctypes import wintypes

from PIL import Image

log = logging.getLogger("helper911")


def _print_window(hwnd: int):
    import win32gui
    import win32ui

    user32 = ctypes.windll.user32
    user32.PrintWindow.argtypes = [wintypes.HWND, wintypes.HDC, wintypes.UINT]
    l, t, r, b = win32gui.GetWindowRect(hwnd)
    w, h = r - l, b - t
    if w <= 0 or h <= 0:
        return None
    hwnd_dc = win32gui.GetWindowDC(hwnd)
    mfc = win32ui.CreateDCFromHandle(hwnd_dc)
    save = mfc.CreateCompatibleDC()
    bmp = win32ui.CreateBitmap()
    bmp.CreateCompatibleBitmap(mfc, w, h)
    save.SelectObject(bmp)
    try:
        ok = user32.PrintWindow(hwnd, save.GetSafeHdc(), 2)  # 2 = PW_RENDERFULLCONTENT
        info = bmp.GetInfo()
        bits = bmp.GetBitmapBits(True)
        img = Image.frombuffer("RGB", (info["bmWidth"], info["bmHeight"]), bits, "raw", "BGRX", 0, 1)
    finally:
        win32gui.DeleteObject(bmp.GetHandle())
        save.DeleteDC()
        mfc.DeleteDC()
        win32gui.ReleaseDC(hwnd, hwnd_dc)
    return img if ok else None


def _blank(img) -> bool:
    lo, hi = img.convert("L").getextrema()
    return hi - lo < 3


def capture_window(win):
    try:
        img = _print_window(win.handle)
        if img is not None and not _blank(img):
            return img
    except Exception as e:
        log.warning("PrintWindow не сработал: %s", e)
    return win.capture_as_image()  # запасной вариант: снимок экрана в области окна
