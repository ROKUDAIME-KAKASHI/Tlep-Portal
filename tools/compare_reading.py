"""How the reader reads a folder of real TLEPs, before and after a change in tlep/form.py or tlep/layouts.py.

    venv\\Scripts\\python tools\\compare_reading.py read "C:\\folder of TLEPs" before.json      (about a minute for 300 files)
    ... change the reader ...
    venv\\Scripts\\python tools\\compare_reading.py read "C:\\folder of TLEPs" after.json
    venv\\Scripts\\python tools\\compare_reading.py diff before.json after.json

Keep the two files outside the repository: they hold staff names and email addresses."""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))


def one(path):
    from tlep import form as F
    try:
        return path, F.read_document(Path(path).read_bytes(), Path(path).name)[0]
    except F.Unreadable as e:
        return path, {"refused": str(e)}


def diff(a, b):
    out = {}
    for f in a:
        x, y = a[f], b.get(f, {})
        if "course" not in x or "course" not in y:
            if x != y:
                print("!!", Path(f).name, y.get("refused", "is read now"))
            continue
        for k in x:
            if isinstance(x[k], list) and len(x[k]) != len(y[k]):
                out.setdefault(k, [[], []])[len(y[k]) < len(x[k])].append((Path(f).name[:40], len(x[k]), len(y[k])))
        for k, v in x["course"].items():
            if v != y["course"][k]:
                out.setdefault(f"course.{k}", [[], []])[bool(v)].append((Path(f).name[:40], v[:50], y["course"][k][:50]))
    for k, (more, less) in out.items():
        print(f"\n{k}: {len(more)} files more, {len(less)} files less or changed")
        for row in less:
            print("   ", *row, sep=" | ")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) != 4 or sys.argv[1] not in ("read", "diff"):
        sys.exit(__doc__)
    if sys.argv[1] == "diff":
        diff(*(json.loads(Path(p).read_text("utf-8")) for p in sys.argv[2:]))
    else:
        files = [str(p) for p in sorted(Path(sys.argv[2]).rglob("*")) if p.suffix.lower() in (".docx", ".pdf", ".xlsx")]
        with ProcessPoolExecutor(4) as pool:
            read = dict(pool.map(one, files, chunksize=4))
        Path(sys.argv[3]).write_text(json.dumps(read, ensure_ascii=False), "utf-8")
        good = [d for d in read.values() if "course" in d]
        print(len(read), "files,", len(read) - len(good), "refused. Left empty in:",
              {k: sum(not d[k] for d in good) for k in good[0] if isinstance(good[0][k], list)})
