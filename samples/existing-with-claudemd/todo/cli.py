import argparse
from . import store


def main(argv=None):
    p = argparse.ArgumentParser(prog="todo")
    sub = p.add_subparsers(dest="cmd", required=True)
    add = sub.add_parser("add")
    add.add_argument("title")
    sub.add_parser("list")
    args = p.parse_args(argv)

    items = store.load()
    if args.cmd == "add":
        items.append({"title": args.title, "done": False})
        store.save(items)
    else:
        for i, it in enumerate(items, 1):
            print(f"{i}. [{'x' if it['done'] else ' '}] {it['title']}")
