"""
元データ(pairing_dishes.json / sakenowa_data.json)から、Web版・スマホアプリ版で
共通に使う www/data/pairing_dishes.js と www/data/sakenowa_data.js を作る道具。

HTMLに直接埋め込む代わりに外部のJSファイルへ分けることで、
- index.html を読みやすく保つ
- ビルド工程なしで配信できる(Cloudflare Pages / Capacitor)
- PCで www/index.html を直接ダブルクリックしても、ブラウザの安全制限(CORS)に引っかからず動く
という3つを同時に満たします。

使い方:
  python tools/build_web_data.py          # www/data/*.js を生成・更新する
  python tools/build_web_data.py --check  # 書き換えずに元JSONとの一致を検証する
"""
import argparse
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "www" / "data"

PAIRING_JSON = ROOT / "pairing_dishes.json"
SAKENOWA_JSON = ROOT / "sakenowa_data.json"

PAIRING_JS = OUT_DIR / "pairing_dishes.js"
SAKENOWA_JS = OUT_DIR / "sakenowa_data.js"

PAIRING_PREFIX = "window.SAKELOG_PAIRING_DATA = "
SAKENOWA_PREFIX = "window.SAKELOG_SAKENOWA_DATA = "


def validate_pairing(data):
    dishes = data.get("dishes")
    if not isinstance(dishes, list) or not dishes:
        raise ValueError("pairing_dishes.json の dishes が空または配列ではありません")
    ids = [d.get("id") for d in dishes]
    names = [d.get("name") for d in dishes]
    if len(ids) != len(set(ids)) or len(names) != len(set(names)):
        raise ValueError("料理マスタにIDまたは料理名の重複があります")


def validate_sakenowa(data):
    if data.get("format") != "sakelog-v2-sakenowa" or data.get("version") != 1:
        raise ValueError(f"sakenowa_data.json の形式が想定と違います: {data.get('format')} / {data.get('version')}")
    for key in ("source", "flavorAxes", "counts", "areas", "breweries", "tags", "brands"):
        if key not in data:
            raise ValueError(f"sakenowa_data.json に {key} がありません")
    if data["counts"].get("brands") != len(data["brands"]):
        raise ValueError("sakenowa_data.json の銘柄件数が counts と一致しません")


def render_js(prefix, data):
    # JS文字列リテラルとして安全にするため、行区切り文字(U+2028/U+2029)と "</" をエスケープする
    payload = (
        json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        .replace("</", r"<\/")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )
    return f"/* 自動生成ファイル: 元JSONを編集し python tools/build_web_data.py で更新してください */\n{prefix}{payload};\n"


def process_one(json_path, js_path, prefix, validator, check_only):
    data = json.loads(json_path.read_text(encoding="utf-8"))
    validator(data)
    wanted = render_js(prefix, data)
    if check_only:
        if not js_path.is_file():
            print(f"NG: {js_path.relative_to(ROOT)} がまだありません", file=sys.stderr)
            return False
        current = js_path.read_text(encoding="utf-8")
        if current != wanted:
            print(f"NG: {js_path.relative_to(ROOT)} が {json_path.name} と食い違っています", file=sys.stderr)
            return False
        print(f"OK: {js_path.relative_to(ROOT)} は {json_path.name} と一致しています")
        return True
    js_path.parent.mkdir(parents=True, exist_ok=True)
    js_path.write_text(wanted, encoding="utf-8", newline="\n")
    print(f"生成しました: {js_path.relative_to(ROOT)} ({js_path.stat().st_size:,} バイト)")
    return True


def main():
    parser = argparse.ArgumentParser(description="マスタJSONから www/data/*.js を生成・検証する")
    parser.add_argument("--check", action="store_true", help="書き換えずに一致を確認するだけ")
    args = parser.parse_args()

    try:
        ok1 = process_one(PAIRING_JSON, PAIRING_JS, PAIRING_PREFIX, validate_pairing, args.check)
        ok2 = process_one(SAKENOWA_JSON, SAKENOWA_JS, SAKENOWA_PREFIX, validate_sakenowa, args.check)
        if args.check and not (ok1 and ok2):
            sys.exit(1)
    except Exception as exc:
        print(f"エラー: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
