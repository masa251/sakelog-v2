# ストア掲載・公開準備チェックリスト（Web / Android / iPhone）

**注意**: Cloudflare Pages / Google Play / App Store へのアップロード・公開・署名は、すべてご自身（または明示的なご指示の後）で行ってください。ここでは公開前に必要な素材と申告の下書きをまとめています。

---

## 1. Web版（Cloudflare Pages）公開チェックリスト

- [ ] **公開フォルダ（Build output directory）**: `www` を指定する
- [ ] **ビルドコマンド（Build command）**: 空欄のまま（ビルドなし）
- [ ] **既存ドメインの維持**: 既存のWeb版V2と同じURLで配信することで、既存利用者の IndexedDB（`sakelog-web-v2` / `sakelog-web-v2-favorites`）がそのまま引き継がれる
- [ ] **確認するURL**:
  - `https://<公開ドメイン>/` → `www/index.html` が開くこと
  - `https://<公開ドメイン>/privacy.html` → 改定後の `www/privacy.html` が開くこと（Google Play / App Store のプライバシーポリシーURLとしても使う）
- [ ] **旧無料版（`sakelog-web`・GitHub Pages）**: 一切触れない

---

## 2. Android版（Google Play）公開チェックリスト

### 2-1. ビルド・署名（ご自身で Android Studio にて実施）
- [x] **アプリアイコンの差し替え**: SakeLog 用のアイコンを `android/app/src/main/res/mipmap-*` へ組み込み済み（Google Play 提出用 512×512 PNG は `assets/icon-playstore-512.png`）。
- [ ] **Gradle JDK の確認**: Android Studio の `Settings → Build, Execution, Deployment → Build Tools → Gradle → Gradle JDK` で **`jbr-21.0.11`（Java 21）** を選択する。
- [ ] **バージョン確認**: `applicationId = com.sakelog.app` / `versionCode = 3` / `versionName = 2.1.0`
- [ ] **署名付き App Bundle（`.aab`）の生成**:
  - Android Studio で `android` フォルダを開く
  - メニュー **Build → Generate Signed App Bundle or APK → Android App Bundle**
  - ご自身のアップロード鍵（`E:\SakeLog_keys\sakelog-upload.jks`、別名 `sakelig-upload`）を使って署名（※パスワードは手元で直接入力）
- [ ] **内部テスト（Internal testing）で実機確認**してから製品版へ昇格する

### 2-2. Google Play「データセーフティ」申告の下書き

今回の作り直しで **Google ML Kit を廃止し、オフライン版 Tesseract.js に統一** したため、外部SDKへの診断情報送信がなくなりました。

| 質問項目 | 回答の目安 | 根拠・補足 |
|---|---|---|
| アプリは必須のユーザーデータタイプのいずれかを収集または共有していますか？ | **いいえ** | 記録・写真・★は端末内（IndexedDB）のみ保存。開発者サーバー・分析SDK・広告SDKへの送信なし |
| プライバシーポリシーのURL | Web版 `privacy.html` の公開URL | `https://<公開ドメイン>/privacy.html` |

> **補足**: 「Webで写真を探す」（Google画像検索）や「さけのわ」のリンクは、利用者が明示的にボタンを押して外部サイトを開く動作であり、Google Play のデータセーフティ上「アプリによるユーザーデータ収集」には該当しません。

### 2-3. Google Play ストア掲載・リリースノートの下書き

#### 新機能・更新情報（リリースノート案：旧版利用者への引き継ぎ案内を最優先）
```text
【大切なお知らせ：アップデート前のバックアップのお願い】
このバージョン（2.1.0）からアプリの仕組みを新しくしたため、以前のAndroid版の記録は自動では引き継がれません。
アップデート前に、必ず旧アプリの「設定」→「データを書き出す」でバックアップファイルを保存してください。
アップデート後は「設定」→「データのバックアップ」→「読み込み」から、保存したファイルを読み込むと記録・写真・★を復元できます（重複せず追加されます）。

主な変更点：
・全国日本酒図鑑（さけのわデータ 3,304銘柄）とおすすめ料理（500品）を搭載
・ラベル文字読み取りを完全オフライン化
・記録のPDF保存・印刷に対応
・Web版と同じバックアップ形式に対応
```

#### ストア掲載に必要な素材・設定
- [x] アプリアイコン: `512×512 px`（[assets/icon-playstore-512.png](file:///d:/Antigravity/酒ログATG/assets/icon-playstore-512.png)）
- [x] フィーチャーグラフィック: `1024×500 px`（[assets/feature-graphic-1024x500.png](file:///d:/Antigravity/酒ログATG/assets/feature-graphic-1024x500.png)）
- [ ] スマホ用スクリーンショット: 2枚以上（推奨4〜6枚：ホーム、酒の記録、全国図鑑、おすすめ料理、記録詳細など）
- [ ] アプリのアクセス権限申告: 「特別なアクセス権なしですべての機能を利用可能」（会員登録なし）
- [ ] 広告の申告: **「いいえ、アプリには広告は含まれていません」**（現在 `AD_SETTINGS.enabled = false` のため）
- [ ] コンテンツレーティング（IARC）: お酒（アルコール）を記録するアプリとして正直に回答
- [ ] ターゲットユーザー層: **18歳以上**（未成年向けではない）

---

## 3. iPhone版（App Store）公開チェックリスト

> **有料アカウントが必要**: 公開・TestFlight には **Apple Developer Program（有料・年額99ドル）** と **Mac + Xcode** が必要です。詳しいビルド手順は [docs/ios-mac-setup.md](file:///d:/Antigravity/酒ログATG/docs/ios-mac-setup.md) を参照してください。

### 3-1. App Store Connect「App のプライバシー」申告の下書き
- 「このAppからデータを収集しますか？」→ **いいえ、このAppからはデータを収集しません（Data Not Collected）**
- プライバシーポリシーURL → Web版 `privacy.html` の公開URL

### 3-2. 提出前に必要な素材・設定
- [x] **アプリアイコンの差し替え**: `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`（1024×1024・透過なしRGB PNG）へ組み込み済み。
- [ ] **スクリーンショット**: iPhone 6.7インチ（例: `1290×2796`）必須（必要に応じて iPad 用も）
- [ ] **サポートURL**: お問い合わせ先または Web版トップページのURL
- [ ] **年齢制限指定**: アルコールに関する記述あり（17+ 相当の設問に正直に回答）
- [ ] **輸出コンプライアンス**: `Info.plist` に `ITSAppUsesNonExemptEncryption = false` を設定済み
- [ ] **審査担当者へのメモ（App Review Information）下書き**:
  ```text
  ・会員登録やログインは不要です。すべての記録・写真・お気に入りは端末内（IndexedDB）のみに保存されます。
  ・ラベル文字読み取りはアプリ内同梱データで完全オフライン動作します。
  ・全国日本酒図鑑は「さけのわデータ（https://sakenowa.com）」を利用規約に基づき帰属表示付きで利用しています。
  ```
