"""
さけのわデータ(6種類のJSON)から、全国日本酒図鑑用の sakenowa_data.json を作る道具。

入力: さけのわデータAPIからそのまま保存した次の6ファイルが入ったフォルダ
  brands.json / breweries.json / areas.json /
  flavor-charts.json / flavor-tags.json / brand-flavor-tags.json
  (取得元: https://muro.sakenowa.com/sakenowa-data/api/<名前>)

使い方:
  python tools/build_sakenowa.py --input <6ファイルのフォルダ>            # sakenowa_data.json を作る
  python tools/build_sakenowa.py --input <フォルダ> --force                # 既にある sakenowa_data.json を作り直す
  python tools/build_sakenowa.py --input <フォルダ> --check               # 何も書かずに、入力と既存の出力を検証する
  python tools/build_sakenowa.py --check                                   # 既存の sakenowa_data.json だけを検証する
  オプション: --output <出力先>  --fetched-at YYYY-MM-DD(取得日。省略時は入力ファイルの保存日)

方針:
- 入力が足りない・関連付けがおかしい場合は、理由を表示して終了する(不完全なデータは作らない)。
- 同じ名前の銘柄はまとめない。銘柄は必ず銘柄ID(id)で区別する。
- 味わいの数値は 0〜100 の整数に丸める。数値がない銘柄は null。
- 味わい6項目は元の f1〜f6 の順を保つ。名前が確定していない f5・f6 は名前を決めずに未確定と記録する。
- 同じ入力からは、毎回まったく同じ内容のファイルができるようにする(並び順・書式を固定)。
- 利用条件: さけのわデータは帰属表示が必要(https://sakenowa.com へのリンク付きで表示する)。
"""
import argparse
import datetime
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT = ROOT / "sakenowa_data.json"
FORMAT_NAME = "sakelog-v2-sakenowa"
FORMAT_VERSION = 1

# ファイル名 → 中身の入れ物の名前(公式の説明と実際のデータで名前が違うものがあるため、実データに合わせる)
INPUTS = {
    "brands": "brands",
    "breweries": "breweries",
    "areas": "areas",
    "flavor-charts": "flavorCharts",
    "flavor-tags": "tags",
    "brand-flavor-tags": "flavorTags",
}

# 味わい6項目。f1〜f4 は公式APIの表と説明文で一致しているため確定として扱う。
# f5・f6 は公式APIの表(f5=ドライ, f6=軽快)と説明文・第三者情報で順番が食い違うため未確定。
# (データの傾向は公式の表と一致するが、公式の確認が取れるまで名前は付けない)
FLAVOR_AXES = [
    {"key": "f1", "name": "華やか", "confirmed": True},
    {"key": "f2", "name": "芳醇", "confirmed": True},
    {"key": "f3", "name": "重厚", "confirmed": True},
    {"key": "f4", "name": "穏やか", "confirmed": True},
    {"key": "f5", "name": None, "confirmed": False, "candidates": ["ドライ", "軽快"]},
    {"key": "f6", "name": None, "confirmed": False, "candidates": ["軽快", "ドライ"]},
]
FLAVOR_NOTE = ("f5とf6の正式な名前は未確定。公式APIの表ではf5=ドライ、f6=軽快だが、"
               "公式の説明文と第三者の資料では順番が逆のため、さけのわに確認するまで名前を表示に使わない。")
SOURCE = {
    "name": "さけのわデータ",
    "url": "https://sakenowa.com",
    "dataUrl": "https://muro.sakenowa.com/sakenowa-data/",
    "copyright": "Sakenowa",
    "attribution": "さけのわデータを利用しています",
    "terms": "無料・商用利用可・加工可。利用箇所に https://sakenowa.com へのリンク付きの帰属表示が必要。",
}


class DataError(Exception):
    pass


def fail(msg):
    print("エラー: " + msg, file=sys.stderr)
    sys.exit(1)


# ---------------- 入力の読み込みと検証 ----------------

def load_inputs(folder):
    folder = pathlib.Path(folder)
    if not folder.is_dir():
        raise DataError(f"入力フォルダが見つかりません: {folder}")
    missing = [f"{n}.json" for n in INPUTS if not (folder / f"{n}.json").is_file()]
    if missing:
        raise DataError("入力ファイルが足りません: " + ", ".join(missing))
    data = {}
    for name, key in INPUTS.items():
        path = folder / f"{name}.json"
        try:
            obj = json.loads(path.read_text(encoding="utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as e:
            raise DataError(f"{path.name} をJSONとして読めません: {e}")
        if not isinstance(obj, dict) or not isinstance(obj.get(key), list):
            raise DataError(f"{path.name} に「{key}」の一覧がありません(形式が変わった可能性があります)")
        data[name] = obj[key]
    return data


def default_fetched_at(folder):
    # 取得日 = 6ファイルのうち一番新しい保存日(同じ入力なら毎回同じ日付になる)
    folder = pathlib.Path(folder)
    newest = max((folder / f"{n}.json").stat().st_mtime for n in INPUTS)
    return datetime.date.fromtimestamp(newest).isoformat()


def require(items, fields, label):
    for i, item in enumerate(items):
        if not isinstance(item, dict):
            raise DataError(f"{label} の {i + 1} 件目が正しい形ではありません")
        for field, types in fields.items():
            if not isinstance(item.get(field), types) or isinstance(item.get(field), bool):
                raise DataError(f"{label} の {i + 1} 件目の「{field}」がない、または形が違います: {item!r}")


def unique_ids(items, field, label):
    seen = set()
    for item in items:
        if item[field] in seen:
            raise DataError(f"{label} の {field}={item[field]} が重複しています")
        seen.add(item[field])
    return seen


def validate_inputs(d):
    require(d["areas"], {"id": int, "name": str}, "areas")
    require(d["breweries"], {"id": int, "name": str, "areaId": int}, "breweries")
    require(d["brands"], {"id": int, "name": str, "breweryId": int}, "brands")
    require(d["flavor-tags"], {"id": int, "tag": str}, "flavor-tags")
    require(d["flavor-charts"], {"brandId": int, **{f"f{i}": (int, float) for i in range(1, 7)}}, "flavor-charts")
    require(d["brand-flavor-tags"], {"brandId": int, "tagIds": list}, "brand-flavor-tags")

    area_ids = unique_ids(d["areas"], "id", "areas")
    brewery_ids = unique_ids(d["breweries"], "id", "breweries")
    brand_ids = unique_ids(d["brands"], "id", "brands")
    tag_ids = unique_ids(d["flavor-tags"], "id", "flavor-tags")
    unique_ids(d["flavor-charts"], "brandId", "flavor-charts")
    unique_ids(d["brand-flavor-tags"], "brandId", "brand-flavor-tags")

    for x in d["breweries"]:
        if x["areaId"] not in area_ids:
            raise DataError(f"蔵元 id={x['id']} の地域 areaId={x['areaId']} が areas にありません")
    for x in d["brands"]:
        if x["breweryId"] not in brewery_ids:
            raise DataError(f"銘柄 id={x['id']} の蔵元 breweryId={x['breweryId']} が breweries にありません")
        if not x["name"].strip():
            raise DataError(f"銘柄 id={x['id']} の名前が空です")
    for x in d["flavor-charts"]:
        if x["brandId"] not in brand_ids:
            raise DataError(f"味わいの数値の brandId={x['brandId']} が brands にありません")
        for i in range(1, 7):
            v = x[f"f{i}"]
            if not (0 <= v <= 1):
                raise DataError(f"銘柄 {x['brandId']} の f{i}={v} が 0〜1 の範囲外です")
    for x in d["brand-flavor-tags"]:
        if x["brandId"] not in brand_ids:
            raise DataError(f"味わいの言葉の brandId={x['brandId']} が brands にありません")
        for t in x["tagIds"]:
            if isinstance(t, bool) or not isinstance(t, int) or t not in tag_ids:
                raise DataError(f"銘柄 {x['brandId']} の言葉ID {t!r} が flavor-tags にありません")


# ---------------- 全国図鑑用データを組み立てる ----------------

def build(d, fetched_at):
    charts = {x["brandId"]: x for x in d["flavor-charts"]}
    brand_tags = {x["brandId"]: x["tagIds"] for x in d["brand-flavor-tags"]}
    used_breweries = {x["breweryId"] for x in d["brands"]}
    breweries = sorted((x for x in d["breweries"] if x["id"] in used_breweries), key=lambda x: x["id"])
    used_areas = {x["areaId"] for x in breweries}

    def flavor(brand_id):
        c = charts.get(brand_id)
        # 0〜1の小数を0〜100の整数にする(四捨五入。Pythonのroundは偶数丸めのため、0.5は切り上げる)
        return None if c is None else [int(c[f"f{i}"] * 100 + 0.5) for i in range(1, 7)]

    brands = [{
        "id": x["id"],
        "name": x["name"],
        "breweryId": x["breweryId"],
        "flavor": flavor(x["id"]),
        "tagIds": list(brand_tags.get(x["id"], [])),  # 元データの並び順(関連の強さの順と考えられる)をそのまま保つ
    } for x in sorted(d["brands"], key=lambda x: x["id"])]

    return {
        "format": FORMAT_NAME,
        "version": FORMAT_VERSION,
        "source": dict(SOURCE, fetchedAt=fetched_at),
        "flavorAxes": FLAVOR_AXES,
        "flavorNote": FLAVOR_NOTE,
        "counts": {
            "brands": len(brands),
            "breweries": len(breweries),
            "areas": len(used_areas),
            "tags": len(d["flavor-tags"]),
            "brandsWithFlavor": sum(1 for b in brands if b["flavor"] is not None),
            "brandsWithTags": sum(1 for b in brands if b["tagIds"]),
        },
        "areas": [{"id": x["id"], "name": x["name"]} for x in sorted(d["areas"], key=lambda x: x["id"]) if x["id"] in used_areas],
        "breweries": [{"id": x["id"], "name": x["name"], "areaId": x["areaId"]} for x in breweries],
        "tags": [{"id": x["id"], "name": x["tag"]} for x in sorted(d["flavor-tags"], key=lambda x: x["id"])],
        "brands": brands,
    }


def dumps(out):
    # 読みやすさと差分の見やすさのため、一覧(areas/breweries/tags/brands)は1件1行で書く。
    # 書式を固定しているので、同じ入力なら毎回まったく同じ文字列になる。
    one = lambda v: json.dumps(v, ensure_ascii=False, separators=(", ", ": "))
    lines = ["{"]
    keys = list(out.keys())
    for i, k in enumerate(keys):
        comma = "," if i < len(keys) - 1 else ""
        v = out[k]
        if isinstance(v, list) and v and isinstance(v[0], dict):
            lines.append(f'  "{k}": [')
            lines += [f"    {one(item)}" + ("," if j < len(v) - 1 else "") for j, item in enumerate(v)]
            lines.append(f"  ]{comma}")
        else:
            lines.append(f'  "{k}": {one(v)}{comma}')
    lines.append("}")
    return "\n".join(lines) + "\n"


# ---------------- 生成後のデータの検証(読み取りのみ) ----------------

def validate_output(out):
    if out.get("format") != FORMAT_NAME or out.get("version") != FORMAT_VERSION:
        raise DataError(f"format/version が想定と違います: {out.get('format')} / {out.get('version')}")
    for key in ("source", "flavorAxes", "counts", "areas", "breweries", "tags", "brands"):
        if key not in out:
            raise DataError(f"「{key}」がありません")
    if [a["key"] for a in out["flavorAxes"]] != [f"f{i}" for i in range(1, 7)]:
        raise DataError("flavorAxes が f1〜f6 の順になっていません")
    area_ids = unique_ids(out["areas"], "id", "areas")
    brewery_ids = unique_ids(out["breweries"], "id", "breweries")
    tag_ids = unique_ids(out["tags"], "id", "tags")
    unique_ids(out["brands"], "id", "brands")
    for x in out["breweries"]:
        if x["areaId"] not in area_ids:
            raise DataError(f"蔵元 id={x['id']} の地域が見つかりません")
    lo, hi = 100, 0
    for b in out["brands"]:
        if b["breweryId"] not in brewery_ids:
            raise DataError(f"銘柄 id={b['id']} の蔵元が見つかりません")
        if b["flavor"] is not None:
            if len(b["flavor"]) != 6 or any(isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= 100 for v in b["flavor"]):
                raise DataError(f"銘柄 id={b['id']} の味わいの数値がおかしいです: {b['flavor']}")
            lo, hi = min(lo, *b["flavor"]), max(hi, *b["flavor"])
        for t in b["tagIds"]:
            if t not in tag_ids:
                raise DataError(f"銘柄 id={b['id']} の言葉ID {t} が見つかりません")
    c = out["counts"]
    actual = {"brands": len(out["brands"]), "breweries": len(out["breweries"]), "areas": len(out["areas"]),
              "tags": len(out["tags"]), "brandsWithFlavor": sum(1 for b in out["brands"] if b["flavor"] is not None),
              "brandsWithTags": sum(1 for b in out["brands"] if b["tagIds"])}
    if c != actual:
        raise DataError(f"counts が実際の件数と合いません: 記録={c} 実際={actual}")
    names = [b["name"] for b in out["brands"]]
    same_name = len({n for n in names if names.count(n) > 1}) if len(names) < 20000 else None
    return {**actual, "flavorMin": lo if hi else None, "flavorMax": hi if hi else None, "sameNameKinds": same_name}


def print_summary(title, s):
    print(title)
    print(f"  銘柄 {s['brands']} / 蔵元 {s['breweries']} / 地域 {s['areas']} / 味わいの言葉 {s['tags']}")
    print(f"  味わいの数値あり {s['brandsWithFlavor']} 銘柄 / 言葉あり {s['brandsWithTags']} 銘柄")
    print(f"  味わいの数値の範囲 {s['flavorMin']}〜{s['flavorMax']} / 同じ名前の銘柄 {s['sameNameKinds']} 種類(IDで区別して保持)")


def main():
    p = argparse.ArgumentParser(description="さけのわデータから sakenowa_data.json を作る")
    p.add_argument("--input", help="6種類のJSONが入ったフォルダ")
    p.add_argument("--output", default=str(DEFAULT_OUTPUT), help="出力先(省略時はリポジトリ直下の sakenowa_data.json)")
    p.add_argument("--fetched-at", help="取得日 YYYY-MM-DD(省略時は入力ファイルの保存日)")
    p.add_argument("--check", action="store_true", help="ファイルを書かずに検証だけ行う")
    p.add_argument("--force", action="store_true", help="出力先が既にあっても作り直す")
    a = p.parse_args()
    output = pathlib.Path(a.output)

    try:
        if a.fetched_at:
            datetime.date.fromisoformat(a.fetched_at)
        built = None
        if a.input:
            d = load_inputs(a.input)
            validate_inputs(d)
            raw_counts = {n: len(v) for n, v in d.items()}
            print("入力の検証: OK " + json.dumps(raw_counts, ensure_ascii=False))
            built = build(d, a.fetched_at or default_fetched_at(a.input))
            print_summary("生成するデータ:", validate_output(built))

        if a.check:
            if not output.is_file():
                if built is None:
                    fail(f"検証する {output.name} がありません")
                print(f"({output.name} はまだありません。入力の検証のみ行いました)")
                return
            current = json.loads(output.read_text(encoding="utf-8"))
            print_summary(f"{output.name} の検証: OK", validate_output(current))
            if built is not None:
                if output.read_text(encoding="utf-8") == dumps(built):
                    print("入力から作り直した内容と完全に同じです")
                else:
                    print(f"入力から作り直した内容と違います。更新するには --force を付けて実行してください")
                    sys.exit(1)
            return

        if built is None:
            fail("--input で6種類のJSONが入ったフォルダを指定してください")
        if output.exists() and not a.force:
            fail(f"{output} は既にあります。作り直す場合は --force を付けてください")
        output.write_text(dumps(built), encoding="utf-8", newline="\n")
        print(f"作成しました: {output} ({output.stat().st_size:,} バイト)")
    except DataError as e:
        fail(str(e))
    except ValueError as e:
        fail(f"取得日の形式が正しくありません(YYYY-MM-DD): {e}")


if __name__ == "__main__":
    main()
