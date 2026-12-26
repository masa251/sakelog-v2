"""
ラベル文字読み取り(Tesseract.js)を完全オフラインで動かすために、
必要な部品と日本語文字データを www/vendor/tesseract/ にダウンロードして配置する道具。

注意: AndroidのAPK作成(aapt2)は .gz 拡張子のファイルを自動で改名・展開してしまい
WebViewから 404 になるため、日本語文字データは非圧縮の jpn.traineddata として配置します
(APK自体がZIP圧縮するため、アプリ容量はほとんど増えません)。

使い方:
  python tools/fetch_tesseract_offline.py          # 未取得のファイルをダウンロード・展開
  python tools/fetch_tesseract_offline.py --check  # 同梱ファイルが揃っているか確認するだけ
"""
import argparse
import gzip
import pathlib
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "www" / "vendor" / "tesseract"

FILES = [
    ("tesseract.min.js", "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js", False),
    ("worker.min.js", "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js", False),
    ("core/tesseract-core.wasm.js", "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0/tesseract-core.wasm.js", False),
    ("core/tesseract-core-simd.wasm.js", "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0/tesseract-core-simd.wasm.js", False),
    ("core/tesseract-core-lstm.wasm.js", "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0/tesseract-core-lstm.wasm.js", False),
    ("core/tesseract-core-simd-lstm.wasm.js", "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0/tesseract-core-simd-lstm.wasm.js", False),
    ("lang/jpn.traineddata", "https://tessdata.projectnaptha.com/4.0.0_fast/jpn.traineddata.gz", True),
]


def main():
    p = argparse.ArgumentParser(description="オフライン版Tesseract.jsの同梱ファイルを取得・検証する")
    p.add_argument("--check", action="store_true", help="ダウンロードせず存在確認だけ行う")
    args = p.parse_args()

    if args.check:
        missing = [rel for rel, _, _ in FILES if not (OUT / rel).is_file() or (OUT / rel).stat().st_size == 0]
        if missing:
            print("NG: 不足ファイルがあります: " + ", ".join(missing), file=sys.stderr)
            sys.exit(1)
        total = sum((OUT / rel).stat().st_size for rel, _, _ in FILES)
        print(f"OK: オフライン版Tesseract.jsの同梱ファイルがすべて揃っています ({len(FILES)}件, 合計 {total / (1024 * 1024):.2f} MB)")
        return

    for rel, url, gunzip in FILES:
        dest = OUT / rel
        if dest.is_file() and dest.stat().st_size > 0:
            print(f"スキップ(取得済み): {rel} ({dest.stat().st_size:,} バイト)")
            continue
        dest.parent.mkdir(parents=True, exist_ok=True)
        # 既にローカルに .gz があればそれを使って展開する(再ダウンロード不要)
        local_gz = dest.with_name(dest.name + ".gz")
        if gunzip and local_gz.is_file() and local_gz.stat().st_size > 0:
            print(f"ローカルの {local_gz.name} を展開中...")
            data = gzip.decompress(local_gz.read_bytes())
            dest.write_bytes(data)
            local_gz.unlink()
            print(f"展開完了: {rel} ({len(data):,} バイト)")
            continue
        print(f"取得中: {rel} ...")
        req = urllib.request.Request(url, headers={"User-Agent": "SakeLog-V2-Setup/1.0"})
        with urllib.request.urlopen(req, timeout=60) as resp:
            raw = resp.read()
        data = gzip.decompress(raw) if gunzip else raw
        if not data:
            print(f"エラー: {rel} の取得データが空でした", file=sys.stderr)
            sys.exit(1)
        dest.write_bytes(data)
        print(f"保存完了: {rel} ({len(data):,} バイト)")

    total = sum((OUT / rel).stat().st_size for rel, _, _ in FILES)
    print(f"すべて完了 ({len(FILES)}件, 合計 {total / (1024 * 1024):.2f} MB)")


if __name__ == "__main__":
    main()
