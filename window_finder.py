"""Поиск окна рабочей программы. pywinauto импортируется лениво и только в потоке Engine."""
import logging

log = logging.getLogger("helper911")


class WindowNotFound(Exception):
    pass


def _desktop():
    from pywinauto import Desktop
    return Desktop(backend="uia")


def list_windows() -> list[str]:
    titles = []
    for w in _desktop().windows():
        try:
            t = w.window_text()
            if t and w.is_visible():
                titles.append(t)
        except Exception:
            continue
    return sorted(set(titles))


def find_window(title_part: str):
    if not title_part.strip():
        raise WindowNotFound("Выберите окно программы (поле «Часть заголовка окна»).")
    needle = title_part.strip().lower()
    for w in _desktop().windows():
        try:
            t = w.window_text()
            if t and w.is_visible() and needle in t.lower():
                return w
        except Exception:
            continue
    raise WindowNotFound(f"Окно с «{title_part}» в заголовке не найдено. Откройте программу.")
