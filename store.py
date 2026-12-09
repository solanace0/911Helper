"""Целевая таблица Excel: строки добавляются или обновляются, без дублей."""
import json
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font

from .paths import app_data_dir

SHEET = "Данные"
XLSX_NAME = "911Helper_таблица.xlsx"


def _norm(s) -> str:
    return " ".join(str(s).lower().split())


@dataclass
class MergeStats:
    added: int = 0
    updated: int = 0
    unchanged: int = 0


class TableStore:
    def __init__(self, output_dir):
        self.dir = Path(output_dir)
        self.path = self.dir / XLSX_NAME
        self._state = app_data_dir() / "state.json"

    # --- защита от повторной обработки одних и тех же данных
    def last_fingerprint(self) -> str:
        try:
            return json.loads(self._state.read_text("utf-8")).get("fp", "")
        except Exception:
            return ""

    def set_fingerprint(self, fp: str) -> None:
        self._state.write_text(json.dumps({"fp": fp}), "utf-8")

    # --- слияние
    def merge(self, headers, rows, key_cols: int = 1) -> MergeStats:
        self.dir.mkdir(parents=True, exist_ok=True)
        if self.path.exists():
            wb = load_workbook(self.path)
            ws = wb[SHEET] if SHEET in wb.sheetnames else wb.active
        else:
            wb = Workbook()
            ws = wb.active
            ws.title = SHEET
            ws.append(["Обновлено"])
        ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        ncols = max([len(r) for r in rows] + [len(headers)])

        for j in range(ncols):
            cell = ws.cell(1, j + 2)
            want = headers[j] if j < len(headers) and headers[j] else None
            if want and (not cell.value or str(cell.value).startswith("Колонка ")):
                cell.value = want
            elif not cell.value:
                cell.value = f"Колонка {j + 1}"

        index, seen = {}, {}
        for r in range(2, ws.max_row + 1):
            k = tuple(_norm(ws.cell(r, c + 2).value or "") for c in range(key_cols))
            n = seen.get(k, 0)
            seen[k] = n + 1
            index[(k, n)] = r

        stats, cnt = MergeStats(), {}
        for row in rows:
            k = tuple(_norm(row[c]) if c < len(row) else "" for c in range(key_cols))
            n = cnt.get(k, 0)
            cnt[k] = n + 1
            vals = [row[j] if j < len(row) else "" for j in range(ncols)]
            r = index.get((k, n))
            if r is None:
                ws.append([ts] + vals)
                stats.added += 1
                continue
            changed = False
            for j, v in enumerate(vals):
                c = ws.cell(r, j + 2)
                if str(c.value if c.value is not None else "") != v:
                    c.value = v
                    changed = True
            if changed:
                ws.cell(r, 1).value = ts
                stats.updated += 1
            else:
                stats.unchanged += 1

        for c in ws[1]:
            c.font = Font(bold=True)
        ws.freeze_panes = "A2"
        ws.column_dimensions["A"].width = 20
        wb.save(self.path)
        return stats

    def read_all(self):
        if not self.path.exists():
            return [], []
        wb = load_workbook(self.path, read_only=True)
        ws = wb[SHEET] if SHEET in wb.sheetnames else wb.active
        data = [["" if v is None else str(v) for v in row] for row in ws.iter_rows(values_only=True)]
        wb.close()
        return (data[0], data[1:]) if data else ([], [])
