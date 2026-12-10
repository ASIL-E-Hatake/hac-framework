import json
from pathlib import Path

DEFAULT_PATH = Path.home() / ".todo.json"


def load(path: Path = DEFAULT_PATH) -> list[dict]:
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


def save(items: list[dict], path: Path = DEFAULT_PATH) -> None:
    path.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")
