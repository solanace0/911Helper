import sys, pathlib, os, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "src"))
os.environ["APPDATA"] = tempfile.mkdtemp()
from helper911.store import TableStore
from helper911.change_detector import signature, has_changed
from PIL import Image


def test_merge_add_update_dedupe(tmp_path):
    s = TableStore(tmp_path)
    st = s.merge([], [["Анальгин", "12"], ["Аспирин", "7"]])
    assert (st.added, st.updated) == (2, 0)
    st = s.merge([], [["Анальгин", "12"], ["Аспирин", "9"], ["Нурофен", "3"]])
    assert (st.added, st.updated, st.unchanged) == (1, 1, 1)
    h, rows = s.read_all()
    assert len(rows) == 3 and rows[1][2] == "9"


def test_same_key_twice_kept_separate(tmp_path):
    s = TableStore(tmp_path)
    s.merge([], [["Анальгин", "1"], ["Анальгин", "2"]])
    st = s.merge([], [["Анальгин", "1"], ["Анальгин", "2"]])
    assert st.added == 0 and st.unchanged == 2


def test_change_detector():
    a = Image.new("RGB", (800, 600), "white")
    b = a.copy()
    assert not has_changed(signature(a), signature(b))
    b.paste((0, 0, 0), (100, 100, 300, 140))
    assert has_changed(signature(a), signature(b))
