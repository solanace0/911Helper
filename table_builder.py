"""Преобразование слов OCR (с координатами) в строки/ячейки. Без зависимостей от Windows."""
import statistics
from dataclasses import dataclass


@dataclass
class Word:
    text: str
    x: float
    y: float
    w: float
    h: float


def words_to_rows(words: list[Word], gap_factor: float = 1.8) -> list[list[str]]:
    if not words:
        return []
    med_h = statistics.median(w.h for w in words)
    ws = sorted(words, key=lambda w: w.y + w.h / 2)
    lines, cur = [], [ws[0]]
    for w in ws[1:]:
        cy = sum(x.y + x.h / 2 for x in cur) / len(cur)
        if abs(w.y + w.h / 2 - cy) <= med_h * 0.6:
            cur.append(w)
        else:
            lines.append(cur)
            cur = [w]
    lines.append(cur)
    rows = []
    for line in lines:
        line.sort(key=lambda w: w.x)
        cells, prev_end = [line[0].text], line[0].x + line[0].w
        for w in line[1:]:
            if w.x - prev_end > med_h * gap_factor:
                cells.append(w.text)
            else:
                cells[-1] += " " + w.text
            prev_end = w.x + w.w
        rows.append(cells)
    return rows
