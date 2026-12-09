"""Настройки хранятся в %APPDATA%\\911Helper\\settings.json. Править код/файлы не нужно — всё в окне программы."""
import json
from dataclasses import dataclass, asdict, fields

from .paths import app_data_dir, default_output_dir


@dataclass
class Settings:
    window_title: str = ""        # часть заголовка окна аптечной программы
    mode: str = "manual"          # "auto" | "manual"
    interval_sec: int = 30
    key_columns: int = 1          # сколько первых столбцов определяют «ту же строку»
    use_uia: bool = True          # сначала пробовать прямое чтение, потом OCR
    notifications: bool = True
    output_dir: str = str(default_output_dir())


def _path():
    return app_data_dir() / "settings.json"


def load_settings() -> Settings:
    s = Settings()
    try:
        data = json.loads(_path().read_text("utf-8"))
        for f in fields(s):
            if f.name in data:
                setattr(s, f.name, data[f.name])
    except Exception:
        pass
    return s


def save_settings(s: Settings) -> None:
    _path().write_text(json.dumps(asdict(s), ensure_ascii=False, indent=2), "utf-8")
