"""
全国日本酒図鑑のデータ(sakenowa_data.json)を index.html の中に写す道具。

料理データ(tools/embed_pairing.py)と同じ考え方で、index.html を直接開いても
全国図鑑が使えるように、ページの中にデータを埋め込む。

index.html の中の次の2つの目印(マーカー)の間だけを書き換える。それ以外は1バイトも変えない。
  <script type="application/json" id="sakenowaData">   ← 開始の目印
  </script><!-- /sakenowaData -->                       ← 終了の目印
目印は自動では追加しない。画面を作るときに index.html に手で1組だけ置く。

使い方:
  python tools/embed_sakenowa.py --check   # 何も書き換えずに、データと目印の状態を検証する
  python tools/embed_sakenowa.py           # 検証がすべて通ったときだけ、目印の間にデータを書き込む
  オプション: --data <JSONの場所>  --html <HTMLの場所>(省略時はリポジトリ直下のファイル)

終了コード: 0 = 問題なし / 1 = エラー(何も書き換えていない) / 2 = 目印が未設置(--check のとき)
"""
import argparse
import json
import os
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEFAULT_DATA = ROOT / "sakenowa_data.json"
DEFAULT_HTML = ROOT / "index.html"
START = '<script type="application/json" id="sakenowaData">'
END = "</script><!-- /sakenowaData -->"
FORMAT_NAME = "sakelog-v2-sakenowa"
SUPPORTED_VERSIONS = {1}


class EmbedError(Exception):
    pass


# ---------------- データの検証 ----------------

def load_data(path):
    if not path.is_file():
        raise EmbedError(f"データファイルが見つかりません: {path}")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as e:
        raise EmbedError(f"{path.name} をJSONとして読めません: {e}")
    validate_data(data)
    return data


def ids(items, label):
    seen = set()
    for x in items:
        if not isinstance(x, dict) or isinstance(x.get("id"), bool) or not isinstance(x.get("id"), int):
            raise EmbedError(f"{label} に id のない項目があります: {x!r}"[:200])
        if x["id"] in seen:
            raise EmbedError(f"{label} の id={x['id']} が重複しています")
        seen.add(x["id"])
    return seen


def validate_data(d):
    if not isinstance(d, dict):
        raise EmbedError("データの一番外側がオブジェクトではありません")
    if d.get("format") != FORMAT_NAME:
        raise EmbedError(f"データ形式の名前が違います: {d.get('format')!r}(期待: {FORMAT_NAME})")
    if d.get("version") not in SUPPORTED_VERSIONS:
        raise EmbedError(f"対応していないデータ形式のバージョンです: {d.get('version')!r}(対応: {sorted(SUPPORTED_VERSIONS)})")
    for key in ("source", "flavorAxes", "counts", "areas", "breweries", "tags", "brands"):
        if key not in d:
            raise EmbedError(f"データに「{key}」がありません")
    for key in ("areas", "breweries", "tags", "brands", "flavorAxes"):
        if not isinstance(d[key], list):
            raise EmbedError(f"「{key}」が一覧になっていません")
    if not isinstance(d["source"], dict) or not d["source"].get("url"):
        raise EmbedError("出典(source.url)がありません。帰属表示に必要です")
    if [a.get("key") for a in d["flavorAxes"]] != [f"f{i}" for i in range(1, 7)]:
        raise EmbedError("flavorAxes が f1〜f6 の順になっていません")
    area_ids = ids(d["areas"], "areas")
    brewery_ids = ids(d["breweries"], "breweries")
    tag_ids = ids(d["tags"], "tags")
    ids(d["brands"], "brands")
    for w in d["breweries"]:
        if w.get("areaId") not in area_ids:
            raise EmbedError(f"蔵元 id={w['id']} の地域が見つかりません")
    for b in d["brands"]:
        if b.get("breweryId") not in brewery_ids:
            raise EmbedError(f"銘柄 id={b['id']} の蔵元が見つかりません")
        f = b.get("flavor")
        if f is not None and (not isinstance(f, list) or len(f) != 6 or
                              any(isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= 100 for v in f)):
            raise EmbedError(f"銘柄 id={b['id']} の味わいの数値がおかしいです: {f!r}")
        if not isinstance(b.get("tagIds"), list) or any(t not in tag_ids for t in b["tagIds"]):
            raise EmbedError(f"銘柄 id={b['id']} の言葉IDがおかしいです")
    c = d["counts"]
    if not isinstance(c, dict) or c.get("brands") != len(d["brands"]) or c.get("breweries") != len(d["breweries"]):
        raise EmbedError("counts の件数が実際の件数と合いません")


def embedded_text(data):
    # ページの中に置くため、改行なしの1行にする。
    # 「<」はすべて < に置き換える。JSONとしては同じ意味のまま、
    # 「</script>」や「<!--」でscript要素が途中で終わったり、HTMLとして誤って解釈されたりするのを防ぐ。
    # (「<」はJSONでは文字列の中にしか現れないので、この置き換えで中身は変わらない)
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


# ---------------- index.html の目印の確認 ----------------

def read_html(path):
    if not path.is_file():
        raise EmbedError(f"HTMLファイルが見つかりません: {path}")
    raw = path.read_bytes()
    try:
        raw.decode("utf-8")
    except UnicodeDecodeError as e:
        raise EmbedError(f"{path.name} がUTF-8ではありません: {e}")
    return raw


def find_markers(raw):
    """目印の状態を調べる。戻り値: ("none" | "ok", 開始位置, 終了位置)。異常ならエラー。"""
    s, e = START.encode("utf-8"), END.encode("utf-8")
    ns, ne = raw.count(s), raw.count(e)
    if ns == 0 and ne == 0:
        return "none", -1, -1
    if ns != 1 or ne != 1:
        raise EmbedError(f"目印の数がおかしいです(開始 {ns} 個 / 終了 {ne} 個)。それぞれ1個だけ置いてください")
    i, j = raw.find(s), raw.find(e)
    if j < i + len(s):
        raise EmbedError("終了の目印が開始の目印より前にあります")
    inner = raw[i + len(s):j]
    if b"</script" in inner.lower() or b"<script" in inner.lower():
        raise EmbedError("目印の間に別のscript要素が入っています。目印の置き方を確認してください")
    return "ok", i + len(s), j


def current_embedded(raw, a, b):
    text = raw[a:b].decode("utf-8").strip()
    if not text:
        return None
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return "broken"


# ---------------- 実行 ----------------

def main():
    p = argparse.ArgumentParser(description="sakenowa_data.json を index.html の目印の間に埋め込む")
    p.add_argument("--check", action="store_true", help="何も書き換えずに検証だけ行う")
    p.add_argument("--data", default=str(DEFAULT_DATA), help="全国図鑑データ(省略時は sakenowa_data.json)")
    p.add_argument("--html", default=str(DEFAULT_HTML), help="埋め込み先のHTML(省略時は index.html)")
    a = p.parse_args()
    data_path, html_path = pathlib.Path(a.data), pathlib.Path(a.html)

    try:
        data = load_data(data_path)
        text = embedded_text(data)
        print(f"データの検証: OK ({data_path.name}, 形式 {data['format']} v{data['version']}, "
              f"銘柄 {len(data['brands'])} / 蔵元 {len(data['breweries'])} / 地域 {len(data['areas'])}, "
              f"埋め込み後 {len(text.encode('utf-8')):,} バイト)")

        raw = read_html(html_path)
        state, start, end = find_markers(raw)
        if state == "none":
            print(f"{html_path.name}: マーカー未設置(全国図鑑の目印がまだありません)。何も書き換えていません")
            sys.exit(2 if a.check else 1)

        current = current_embedded(raw, start, end)
        same = current == data
        print(f"{html_path.name}: 目印は1組あります。今の中身は "
              + ("データと同じです" if same else "空です" if current is None else "壊れています" if current == "broken" else "データと違います"))

        if a.check:
            sys.exit(0 if same else 1)
        if same:
            print("書き換えは不要です")
            return

        # 目印の間だけを差し替える。それ以外のバイト(改行コードを含む)はそのまま残す
        new_raw = raw[:start] + text.encode("utf-8") + raw[end:]
        # 書き込む前に、差し替えたものをもう一度確認する
        state2, s2, e2 = find_markers(new_raw)
        if state2 != "ok" or json.loads(new_raw[s2:e2].decode("utf-8")) != data \
                or new_raw[:s2] != raw[:start] or new_raw[e2:] != raw[end:]:
            raise EmbedError("書き込み前の確認に失敗しました。何も書き換えていません")
        tmp = html_path.with_name(html_path.name + ".embed-tmp")
        tmp.write_bytes(new_raw)
        os.replace(tmp, html_path)  # 途中で止まっても中途半端なファイルが残らないよう、最後に入れ替える
        print(f"{html_path.name} の目印の間にデータを書き込みました(目印の外は変更していません)")
    except EmbedError as e:
        print("エラー: " + str(e) + "(何も書き換えていません)", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
