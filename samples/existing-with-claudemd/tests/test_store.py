import tempfile
import unittest
from pathlib import Path

from todo import store


class StoreTest(unittest.TestCase):
    def test_roundtrip(self) -> None:
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "t.json"
            store.save([{"title": "a", "done": False}], p)
            self.assertEqual(store.load(p), [{"title": "a", "done": False}])


if __name__ == "__main__":
    unittest.main()
