"""Прямое чтение таблиц через Windows UI Automation (если программа отдаёт элементы)."""
import logging
from .models import RawTable

log = logging.getLogger("helper911")
TABLE_TYPES = ("Table", "DataGrid", "List")
ROW_TYPES = ("DataItem", "ListItem")


def _text(c) -> str:
    try:
        return (c.window_text() or "").strip()
    except Exception:
        return ""


def _read_one(ctrl):
    headers = [_text(h) for h in ctrl.descendants(control_type="HeaderItem")]
    rows = []
    for rt in ROW_TYPES:
        items = ctrl.children(control_type=rt)
        if items:
            for it in items:
                cells = [_text(c) for c in it.children()]
                if not any(cells):
                    t = _text(it)
                    cells = [t] if t else []
                if cells:
                    rows.append(cells)
            break
    if not rows:
        return None
    return RawTable("uia", headers, rows, source=f"{ctrl.element_info.control_type}:{_text(ctrl)!r}")


def read_tables(win) -> list[RawTable]:
    out = []
    for ct in TABLE_TYPES:
        try:
            for ctrl in win.descendants(control_type=ct):
                t = _read_one(ctrl)
                if t:
                    out.append(t)
        except Exception as e:
            log.warning("UIA: ошибка при чтении %s: %s", ct, e)
    return out


def dump_tree(win, path: str) -> None:
    from pywinauto import Desktop
    Desktop(backend="uia").window(handle=win.handle).print_control_identifiers(depth=None, filename=path)
