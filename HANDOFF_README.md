# SakeLog プレミアムV2 を Antigravity で作り直すための引き継ぎ

## 1. Antigravity に渡すファイル

新しいフォルダ(例: `D:\Antigravity\sakelog-v2`)を作り、次をコピーして、そのフォルダを Antigravity で開きます。

| 渡すもの | 元の場所 | 必須 |
|---|---|---|
| `index.html` | `D:\ClaudeCode\Projects\sakelog-web-v2\index.html` | 必須(仕様の正) |
| `privacy.html` | 同じフォルダ | 必須 |
| `pairing_dishes.json` | 同じフォルダ | 必須 |
| `sakenowa_data.json` | 同じフォルダ | 必須 |
| `tools\`(中の .py 3つ) | 同じフォルダの `tools` | 必須 |
| `.gitattributes` | 同じフォルダ | あると良い |
| `web-v2-backup-sample.json` | `E:\SakeLog` の中(テスト用フォルダ。E ドライブをつないで場所を確認) | あると良い(テスト用・架空の記録) |
| `android-reference\`(下の一覧) | `E:\SakeLog\app\src\main\java\com\sakelog\app\` | 任意(機能の参考) |

`android-reference` に入れる場合のファイル(E ドライブをつないだとき):
- `data/local/SakeRecord.kt`, `data/local/NationalFavorite.kt`, `data/local/Migrations.kt`
- `data/backup/BackupFormat.kt`, `data/backup/BackupManager.kt`
- `data/national/NationalCatalog.kt`, `data/national/NationalRecordLink.kt`
- `data/pairing/PairingRecommender.kt`, `ui/stats/StatsViewModel.kt`, `ui/record/RecordEditMapping.kt`

### コピーの命令(PowerShell。必須のものだけ。`.git` は渡さない)
```powershell
robocopy "D:\ClaudeCode\Projects\sakelog-web-v2" "D:\Antigravity\sakelog-v2" index.html privacy.html pairing_dishes.json sakenowa_data.json .gitattributes
robocopy "D:\ClaudeCode\Projects\sakelog-web-v2\tools" "D:\Antigravity\sakelog-v2\tools" *.py
```

## 2. 渡さないもの(大事)
- **署名鍵 `E:\SakeLog_keys\` とパスワード**: 署名はあなたが Android Studio で行います。
- **`.git` フォルダ**: 渡すと、Antigravity が GitHub の `main` に送れてしまいます。`main` に送ると Cloudflare Pages で**すぐ公開**されます。
- Android Studio の設定(`.idea\workspace.xml`)、`local.properties`、`Claude outputs\`
- 実機・エミュレーター(Medium_Phone など)の記録や写真

## 3. 使い方
1. 上のファイルを新しいフォルダにコピーし、Antigravity でそのフォルダを開く。
2. `PROMPT.md` の「ここから」〜「ここまで」を貼る。
3. Antigravity は「段階0(読解と計画)」だけを行って止まります。報告を見て、次の段階に進めてよいか判断してください。

## 4. 先に知っておくこと
- **Android の記録の引き継ぎ**: 今の Android 版は Kotlin で作ったネイティブアプリで、記録はアプリ内のデータベースにあります。
  Capacitor(Web のコードをアプリとして包む仕組み)で作り直すと、自動では引き継がれません。
  置き換える前に、今のアプリの「データを書き出す」で必ずバックアップを取ってください。
- **iPhone 版**: ビルドと公開には Mac と Apple Developer Program(有料・年額)が必要です。Windows でできるのは、プロジェクトを作るところまでです。
- **Web 版のデータ**: データベース名(`sakelog-web-v2`)とバックアップの形式を変えない限り、今の Web 版の記録はそのまま使えます(プロンプトで指定済み)。
