"""Рабочий поток: всё, что трогает Windows UI Automation, выполняется строго в нём."""
import json
import logging
import queue
import threading
from pathlib import Path

from .change_detector import signature, has_changed
from .models import Result
from .store import TableStore

log = logging.getLogger("helper911")


class Engine:
    def __init__(self, get_settings, on_result):
        self.get_settings = get_settings
        self.on_result = on_result
        self.q: queue.Queue = queue.Queue()
        self.busy = False
        self._prev_sig = None
        threading.Thread(target=self._loop, daemon=True, name="engine").start()

    def submit(self, kind: str) -> None:
        if kind == "auto" and (self.busy or not self.q.empty()):
            return
        self.q.put(kind)

    def _loop(self):
        from .window_finder import WindowNotFound
        while True:
            kind = self.q.get()
            self.busy = True
            try:
                res = self._run(kind)
            except WindowNotFound as e:
                res = Result("warn" if kind == "auto" else "error", str(e))
            except PermissionError:
                res = Result("error", "Не удалось сохранить таблицу — закройте её в Excel и повторите.")
            except Exception as e:
                log.exception("Ошибка задачи %s", kind)
                res = Result("error", f"Ошибка: {e}")
            finally:
                self.busy = False
            if res:
                log.info("%s: %s", res.kind, res.message)
                self.on_result(res)

    def _run(self, kind: str):
        from . import window_finder, capture, uia_reader, ocr_reader
        s = self.get_settings()

        if kind == "list":
            return Result("windows", data=window_finder.list_windows())

        win = window_finder.find_window(s.window_title)
        if win.is_minimized():
            return Result("warn", "Окно программы свёрнуто — разверните его.")
        img = capture.capture_window(win)

        if kind == "diag":
            return self._diagnostics(s, win, img)

        sig = signature(img)
        if kind == "auto" and not has_changed(self._prev_sig, sig):
            return Result("nochange", "Изменений нет — новый скриншот удалён.")
        self._prev_sig = sig

        table = None
        if s.use_uia:
            tables = uia_reader.read_tables(win)
            if tables:
                table = max(tables, key=lambda t: len(t.rows))
        if table is None:
            table = ocr_reader.ocr_table(img)
        del img  # скриншот нигде не сохраняется

        if table.method == "ocr":
            table.rows = [r for r in table.rows if sum(1 for c in r if c) >= 2]
        if not table.rows:
            return Result("warn", "Таблица в окне не распознана.")

        store = TableStore(s.output_dir)
        fp = table.fingerprint()
        if fp == store.last_fingerprint():
            return Result("nochange", "Данные те же, что при прошлом обновлении — повторно не записываю.")
        st = store.merge(table.headers, table.rows, max(1, int(s.key_columns)))
        store.set_fingerprint(fp)
        return Result("ok", f"Таблица обновлена ({table.method.upper()}): добавлено {st.added}, "
                            f"изменено {st.updated}, без изменений {st.unchanged}.",
                      rows=len(table.rows), added=st.added, updated=st.updated)

    def _diagnostics(self, s, win, img):
        from . import uia_reader, ocr_reader
        d = Path(s.output_dir) / "diagnostics"
        d.mkdir(parents=True, exist_ok=True)
        img.save(d / "screenshot.png")
        try:
            uia_reader.dump_tree(win, str(d / "uia_tree.txt"))
        except Exception as e:
            (d / "uia_tree.txt").write_text(f"Ошибка: {e}", "utf-8")
        try:
            t = ocr_reader.ocr_table(img)
            (d / "ocr_rows.json").write_text(json.dumps(t.rows, ensure_ascii=False, indent=1), "utf-8")
        except Exception as e:
            (d / "ocr_rows.json").write_text(f"Ошибка: {e}", "utf-8")
        return Result("info", f"Диагностика сохранена в {d}", data=str(d))
