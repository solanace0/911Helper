import hashlib
import json
from dataclasses import dataclass, field, asdict
from typing import Any


@dataclass
class RawTable:
    method: str                      # "uia" | "ocr"
    headers: list[str]
    rows: list[list[str]]
    source: str = ""
    notes: list[str] = field(default_factory=list)

    def fingerprint(self) -> str:
        raw = json.dumps([self.headers, self.rows], ensure_ascii=False)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    def to_dict(self) -> dict:
        d = asdict(self)
        d["fingerprint"] = self.fingerprint()
        return d


@dataclass
class Result:
    kind: str                        # ok | nochange | warn | error | info | windows
    message: str = ""
    rows: int = 0
    added: int = 0
    updated: int = 0
    data: Any = None
