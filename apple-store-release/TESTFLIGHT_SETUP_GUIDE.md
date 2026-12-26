# SakeLog プレミアムV2 — App Store / TestFlight リリース手順書（Windows 完結版）

Mac を使わず、Windows PC と **GitHub Actions（クラウド Mac）** だけで、自分の iPhone（TestFlight）へ自動アップロード＆ App Store 審査提出まで進める手順書です。
証明書の手動変換（`.p12` 等）は一切不要で、**GitHub の Secrets に 4 項目を登録するだけ**で自動署名・自動アップロードまで完了します。

> **前提**: Apple Developer Program（年額 \$99）に加入済みであること。
> すでに別アプリ（不動産マッチング等）で取得済みの **Team ID** と **App Store Connect API キー（`.p8`）** は、同じ Apple Developer アカウント内であればそのまま使い回せます（新しく発行しても構いません）。

---

## 事前に確認すること（プライバシーポリシーの公開 URL）

App Store にアプリを提出するには、インターネット上で誰でも開ける **プライバシーポリシー URL** と **サポート URL** が必要です。

- 本プロジェクトの [privacy.html](../www/privacy.html)（連絡先・iPhone版の権限・オフライン処理などを記載済み）を、Cloudflare Pages または GitHub Pages などの HTTPS URL で公開しておくと、そのまま **プライバシーポリシー URL** と **サポート URL** に指定できます。
- TestFlight（自分の iPhone での動作確認）の段階では、まだ公開 URL が決まっていなくても先にテストできます。

---

## ステップ 0：このプロジェクトを GitHub リポジトリへアップロードする

クラウド Mac（GitHub Actions）を動かすため、このフォルダ（`酒ログATG`）を GitHub のリポジトリ（プライベートでも可）にプッシュします。

- まだ GitHub リポジトリを作っていない場合は、GitHub で新規リポジトリ（例：`sakelog-v2`）を作成してください。
- ※署名鍵（`.jks`・`.p8`）やパスワードは **絶対にリポジトリに入れないでください**（`apple-store-release/.gitignore` で自動生成フォルダは除外済みです）。

---

## ステップ 1：まず無料で「署名なしビルドテスト」を動かす（所要：約 5 分）

Apple の秘密情報を登録する前に、クラウド Mac 上で問題なくビルドできるか確認します。

1. GitHub リポジトリの **Actions** タブを開く
2. 左の一覧から **「iOS Cloud Build Test (Free / No Signing)」** を選ぶ
3. 右上の **「Run workflow」** → 緑の **「Run workflow」** を押す
4. 約 5〜8 分待ち、**緑のチェック（✅）** になればビルド成功です！
   - ここで最新 Xcode、iOS 15.0+ 設定、オフライン文字認識データ（`jpn.traineddata`）、全国図鑑データ、1024×1024 透過なしアプリアイコンがすべて組み込まれることが確認されます。

---

## ステップ 2：Apple Developer と App Store Connect でアプリを登録する（所要：約 5 分）

Windows のブラウザで以下の 2 か所を設定します。

### 2-1. Bundle ID（アプリ固有の識別子）を登録
1. https://developer.apple.com/account/resources/identifiers/list を開く
2. 左上の **「＋」** → **App IDs** → **App** を選択
3. 以下を入力して **Continue** → **Register**
   - **Description**: `SakeLog Premium V2`
   - **Bundle ID（Explicit）**: `com.sakelog.premiumv2.ios`
   - ※もし「すでに使われている」と出た場合は、`com.sakelog.premiumv2.jp.ios` のように変え、[capacitor.config.json](./capacitor.config.json) の `appId` も同じ値に合わせてください。
4. 画面右上に表示される **Team ID（10 桁の英数字）** をメモしておきます。

### 2-2. App Store Connect で新規 App を作成
1. https://appstoreconnect.apple.com/apps を開く
2. 左上の **「＋」** → **新規 App** をクリック
3. 以下を入力して **作成** をクリック
   - **プラットフォーム**: `iOS`
   - **名前**: `SakeLog プレミアムV2`（すでに他社で使われている場合は `SakeLog V2 - 日本酒の記録と図鑑` 等に調整）
   - **プライマリ言語**: `日本語`
   - **バンドル ID**: 先ほど作成した `com.sakelog.premiumv2.ios` を選択
   - **SKU**: `sakelog-v2-ios-001`（管理用 ID・利用者には見えません）

---

## ステップ 3：GitHub Secrets に 4 項目を登録する（所要：約 3 分）

1. App Store Connect の API キー画面を開く（既存のチームキーを使う場合は新規発行不要）：
   - https://appstoreconnect.apple.com/access/integrations/api
   - 新しく作る場合は **「＋（API キーを生成）」** → 名前 `GitHub Actions Release` → アクセス **App Manager**（または **Admin**）
   - **Issuer ID**、**Key ID**、**`.p8` ファイル**（1回しかダウンロードできないので大切に保管）を控える
2. このリポジトリの GitHub Secrets 画面を開く：
   - `https://github.com/<あなたのユーザー名>/<リポジトリ名>/settings/secrets/actions`
3. **「New repository secret」** から以下の **4 つ** を登録します（名前は完全一致）：

| Name（完全一致） | Value（貼り付ける値） |
| :--- | :--- |
| `APPLE_TEAM_ID` | 10 桁の Team ID |
| `APP_STORE_CONNECT_API_KEY_ID` | API キーの Key ID（10 桁の英数字） |
| `APP_STORE_CONNECT_API_ISSUER_ID` | API キー画面上部の Issuer ID（UUID 形式） |
| `APP_STORE_CONNECT_API_KEY_P8` | `.p8` ファイルをメモ帳で開き、`-----BEGIN PRIVATE KEY-----` から `-----END PRIVATE KEY-----` まで全文そのまま貼り付け |

---

## ステップ 4：クラウド Mac から TestFlight へ自動アップロード！（所要：約 8 分）

1. GitHub リポジトリの **Actions** タブ → **「iOS TestFlight Release (App Store Connect)」** を開く
2. **「Run workflow」** をクリックし、以下を入力：
   - `marketing_version`: `2.1.0`
   - `build_number`: `1`（2 回目以降のアップロードでは `2`, `3`, ... と 1 つずつ増やす）
3. 緑の **「Run workflow」** を押して 5〜8 分待つ
4. 緑チェック（✅）が付いたら、約 10〜15 分後に App Store Connect の **「TestFlight」** タブにビルドが表示されます。
   - ※処理中に「輸出コンプライアンス」を聞かれた場合は、`Info.plist` に `ITSAppUsesNonExemptEncryption = false` を設定済みなので自動で通ります。

---

## ステップ 5：自分の iPhone（TestFlight）で実機確認 → 審査提出

1. 自分の iPhone に Apple 公式アプリ **「TestFlight」** をインストールする。
2. App Store Connect → **TestFlight** → **内部テスト** で自分のメールアドレスを追加すると、iPhone に通知が届きインストールできます。
3. iPhone 実機で次の項目を確認してください：
   - [ ] アプリ起動後、ホーム・酒の記録・図鑑・おすすめ料理・設定の 5 タブが崩れず表示される
   - [ ] 記録の新規登録・写真撮影（カメラ許可）・写真ライブラリ選択・編集・削除ができる
   - [ ] 機内モード（オフライン）でも「ラベルの文字読み取り」と「全国図鑑（3,304 銘柄）」「おすすめ料理（500 品）」が動く
   - [ ] 全国図鑑で「さけのわデータを利用しています」リンクと「この銘柄を記録する」ボタンが見える・押せる
   - [ ] 「Webで写真を探す」を押すと Google 画像検索が開く
   - [ ] 詳細画面の「PDFで保存・印刷」で iOS のプリント画面が開く
   - [ ] 設定 → 「データのバックアップ」で JSON 書き出し（「"ファイル"に保存」で 1 ファイルだけ保存される）と読み込みが動く
   - [ ] 設定 → 「プライバシーポリシー」がアプリ内で開く
   - [ ] 画面内に Android / Google Play / Chrome / LINE の案内が出ていない
4. 問題がなければ、[AppStore入力コピペ集.txt](./AppStore入力コピペ集.txt) を使って App Store Connect の審査情報を入力し、**TestFlight で確認した同じビルドを選んで審査提出** します。

---

## PC ブラウザで iOS アプリ表示をプレビューする方法（スクショ撮影にも便利）

手元の Windows PC や iPhone の Safari で URL の末尾に `?platform=ios` を付けて開くと、iOS アプリ実行時と同じ表示モード（Web 版専用案内を非表示、iPhone 版の文言表示）をすぐ確認できます。
通常表示に戻すときは `?platform=web` を付けて開きます。
