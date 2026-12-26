# iPhone版（iOS）Mac ビルド・確認・公開手順書

この手順書は、Windows で作成した Capacitor（Webコードをスマホアプリとして包む仕組み）の iOS プロジェクト（`ios/`）を、**Mac でビルド・動作確認・App Store 提出する手順**をまとめたものです。

---

## 1. Windows で完了していること／Mac が必要なこと

| 作業内容 | 実行場所 | 状態 | 費用 |
|---|---|---|---|
| Web共通コード（`www/`）とオフラインOCRの同期 | Windows | **完了済み** | 無料 |
| `ios/` プロジェクト一式の生成（Bundle ID: `com.sakelog.app`） | Windows | **完了済み** | 無料 |
| `Info.plist` の日本語権限文言（カメラ・写真ライブラリ・暗号化免除）設定 | Windows | **完了済み** | 無料 |
| バージョン設定（`2.1.0` / ビルド番号 `3`） | Windows | **完了済み** | 無料 |
| iOS ネイティブ印刷・PDF保存プラグイン（`SakeLogPrintPlugin.swift`）配置 | Windows | **完了済み** | 無料 |
| CocoaPods（iOS用部品管理ツール）によるプラグイン組み込み（`pod install`） | **Mac** | 未実施 | 無料 |
| Xcode でのビルド・iPhone シミュレーター確認 | **Mac** | 未実施 | 無料 |
| 手元の iPhone 実機での長期テスト・TestFlight・App Store 公開 | **Mac** | 未実施 | **有料**（Apple Developer Program 年額99ドル） |

> **有料アカウントについて**:
> Mac に Xcode（Apple公式の開発アプリ）を入れれば、**シミュレーター上でのビルドと動作確認までは無料**で行えます。
> App Store での公開や TestFlight（テスト配信）を行う段階で、**Apple Developer Program（有料・年額99ドル）** への登録が必要になります。

---

## 2. Mac 側の事前準備

1. **Xcode** を Mac の App Store からインストールし、一度起動して利用規約に同意する。
2. ターミナル（Macのコマンド入力画面）で以下を確認・導入する：
   - **Node.js**（v20 以上推奨）: `node -v` で確認
   - **CocoaPods**（iOSの部品を入れるツール）: 未導入なら以下を実行
     ```bash
     sudo gem install cocoapods
     ```
     （または Homebrew がある場合: `brew install cocoapods`）

---

## 3. プロジェクトを Mac に移して初期化する

Windows のプロジェクトフォルダを Mac にコピーします（USBメモリや Git など）。
※ `node_modules/`・`android/.gradle/`・`android/app/build/` はコピー不要です（容量が大きくOS依存のため）。

Mac のターミナルでプロジェクトのフォルダに移動し、次の順に実行します：

```bash
# 1. Node.js のパッケージを入れ直す
npm install

# 2. 最新の www/ を iOS プロジェクトへ同期する(この中で pod install も実行されます)
npx cap sync ios
```

もし `pod install` が自動で走らなかった場合やエラーが出た場合は、次を手動で実行します：

```bash
cd ios/App
pod install
cd ../..
```

---

## 4. Xcode で開いてビルド・シミュレーター確認する

**重要**: Xcode では必ず `.xcodeproj` ではなく **`.xcworkspace`** を開いてください（`.xcworkspace` の方にプラグイン部品が含まれています）。

```bash
open ios/App/App.xcworkspace
```
（または `npx cap open ios`）

### Xcode 上での設定
1. 左側の一覧で一番上の青いアイコン **App** をクリックし、中央の **TARGETS → App** を選ぶ。
2. **General** タブで次を確認する：
   - Display Name: `SakeLog プレミアムV2`
   - Bundle Identifier: `com.sakelog.app`
   - Version: `2.1.0` / Build: `3`
3. **Signing & Capabilities** タブを開く：
   - **Automatically manage signing** にチェックを入れる。
   - **Team** にご自身の Apple ID（または Apple Developer Program のチーム）を選ぶ。
   - ※ 署名証明書やパスワードは Xcode がご自身の Apple ID で安全に管理します。ソースコードには書き込まれません。
4. 画面上部の実行先デバイスで iPhone シミュレーター（例: `iPhone 16`）を選び、再生ボタン（▶）を押して起動する。

---

## 5. iPhone シミュレーター／実機で確認するチェックリスト

- [ ] アプリがエラーなく起動し、画面下部タブ5つ（ホーム / 酒の記録 / 図鑑 / おすすめ料理 / 設定）が切り替わる
- [ ] `web-v2-backup-sample.json` を読み込むと **3件追加**、もう一度読み込むと **0件（重複なし）** になる
- [ ] 記録を編集して保存しても、登録日時（`createdAt`）と `id` が変わらない
- [ ] 「書き出し」で共有シートが開き、「"ファイル"に保存」で JSON ファイルを保存でき、Web版・Android版で読み込める
- [ ] カメラ撮影・写真ライブラリ選択で日本語の許可ダイアログが出て、縦長写真も正しい向きで保存・拡大表示できる（※カメラ撮影は実機で確認）
- [ ] 「代表写真のラベルから読み取る」が機内モード（オフライン）でも動き、空欄のみ入力される
- [ ] 「Webで写真を探す」「さけのわデータを利用しています」リンクがアプリ内ブラウザ（Safari View Controller）で開く
- [ ] 設定の「プライバシーポリシー」がアプリ内シートでオフライン表示される
- [ ] 記録詳細の「PDFで保存・印刷」・一覧の「PDFにまとめる」で iOS のプリント画面が開き、2本指拡大→共有→「"ファイル"に保存」で PDF 保存できる
- [ ] 全国図鑑で **3,304銘柄** が表示され、検索・都道府県・並べ替え・★・詳細（f5/f6未確定表示・下部固定の「この銘柄を記録する」）が動く
- [ ] iPhone SE 等の小さい画面・iOS の「大きな文字」設定でボタンが見つけられ、押せる

---

## 6. App Store への提出準備（Apple Developer Program 登録後）

1. **アプリアイコン**: `ios/App/App/Assets.xcassets/AppIcon.appiconset/` に `1024×1024`（透過なし PNG）のアイコン画像を差し替える（現在は Capacitor の仮アイコンが入っています）。
2. **アーカイブ作成**: Xcode 上部の実行先を **Any iOS Device (arm64)** に変更し、メニューから **Product → Archive** を実行。
3. **アップロード**: 完了後に開く Organizer 画面で **Distribute App → App Store Connect → Upload** を選ぶ。
4. **App Store Connect での主な入力項目**（詳細は段階4のチェックリスト参照）:
   - プライバシーポリシーURL（Web版の `privacy.html` の公開URL）
   - App のプライバシー（データ収集なし）
   - 年齢制限指定: 日本酒（アルコール）を扱う記録アプリのため、審査の質問でアルコールに関する項目を正しく申告する
   - 審査メモ: 「会員登録不要・データは端末内保存のみ・さけのわデータ帰属表示あり」と記載するとスムーズです
