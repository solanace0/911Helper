import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "src"))
from helper911.table_builder import Word, words_to_rows


def test_rows_and_cells():
    # проверка алгоритма группировки (не замена реального считывания)
    words = [Word("Анальгин", 10, 10, 60, 10), Word("таб", 75, 10, 20, 10),
             Word("12", 200, 11, 15, 10), Word("Аспирин", 10, 40, 55, 10), Word("7", 200, 41, 8, 10)]
    assert words_to_rows(words) == [["Анальгин таб", "12"], ["Аспирин", "7"]]
