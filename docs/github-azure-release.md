# 潮汐 API の承認付き本番リリース

- 対象は `func-tide-dashboard-dev`（名前に dev があるが api.tsuriba-guide.com の本番を兼ねる、Windows Consumption Y1）。Cloudflare Pages / WordPress は別工程。
- GitHub で production Environment を先に作成し、デプロイ元ブランチを main のみ、承認者をたかしに限定する。設定後、Production 承認が必須であることを確認してから OIDC を有効化。
- Azure 側はデプロイ専用のユーザー割り当てマネージド ID を使用する。フェデレーションの issuer は `https://token.actions.githubusercontent.com`、audience は `api://AzureADTokenExchange`、subject は `repo:tshimoyama924/tide-dashboard-api:environment:production` の完全一致。対象の関数アプリだけに Website Contributor を付与し、サブスクリプションやリソースグループ全体に権限を付与しない。アプリの実行時IDやBlobへの権限は変えない。
- production Environment の Variables に AZURE_CLIENT_ID / AZURE_TENANT_ID / AZURE_SUBSCRIPTION_ID を設定。これらは識別子のみ。パスワード、発行プロファイル、接続文字列は登録しない。
- main にワークフローを置いたあと、Actions → Azure Functions release → Run workflow（deploy をオフ）でビルドだけ検証。成功後に、承認済みの main コミットでのみ deploy をオンにして起動。production の承認後に実行する。マージやプッシュだけでは本番は変更しない。
- 公開直前の正常ZIPを控え、公開APIで観測点・潮汐と今回の変更項目を確認してから画面を更新。問題があれば保管した正常ZIPをAzureの既存手段で再配備し、公開レスポンスを確認。恒久的な切り戻しは対象変更を戻すPRを作り、同じ承認付きワークフローを使う。
- 既存稼働ZIPで確認した直接依存バージョンに固定し、これまでずれていた package-lock.json を更新。関数ランタイムの設定や既存のApp Serviceプランは変更しない。GitHub Actionsの成果物は最短1日保持。GitHubの標準ランナーだけを使い、新規有料機能は使わない。
