# fishing-forecast API 外部仕様（v1）

## 1. 概要

`fishing-forecast` API は、**釣行の意思決定支援**を目的としたオーケストレータ API である。

以下の情報を **1リクエスト** で統合して返却する。

- 釣り場（station）情報
- 指定日の潮汐情報（潮位・満潮・干潮）
- 指定日の短期天気予報（天気・風・波・降水確率）
- 週間天気予報（7日分）

バックエンドと UI を分離する前提で設計されており、Web / モバイル / アプリで共通利用できる。

---

## 2. エンドポイント

```
GET /api/v1/fishing-forecast
```

### クエリパラメータ

| 名前 | 型 | 必須 | 説明 |
|---|---|---|---|
| station_code | string | ✓ | 釣り場コード（例: CS, TK） |
| date | string (YYYY-MM-DD) | ✓ | 取得対象日 |

### リクエスト例

```
GET /api/v1/fishing-forecast?station_code=CS&date=2026-01-15
```

---

## 3. データソース

| 種別 | ソース |
|---|---|
| 釣り場マスタ | Blob Storage（stations.json） |
| 潮汐 | 自前 Tide API（JMA 原データ） |
| 天気予報 | 気象庁（JMA） forecast API |
| 天気コード | 自前 weather-codes API（任意） |

---

## 4. エリア解決ロジック（重要）

### 4.1 station のエリア属性

stations.json には以下の情報を持つ。

- `area_code`：行政・地域区分（例: 香取・海匝 = 120021）
- `forecast_area_code`：JMA 天気予報取得用エリアコード（例: 北東部 = 120020）

```json
{
  "station_code": "CS",
  "area_code": "120021",
  "forecast_area_code": "120020"
}
```

### 4.2 JMA API との対応関係

JMA の天気予報 API では、**必ずしも細分化された area_code が返却されない**。

例：千葉県（120000）

| 分類 | JMA短期予報で出現 |
|---|---|
| 120010 北西部 | ✓ |
| 120020 北東部 | ✓ |
| 120030 南部 | ✓ |
| 120021 香取・海匝 | ✗ |

そのため、**stations.json 側で「代表となる forecast_area_code」を明示的に定義**する。

### 4.3 解決ルール

1. `forecast_area_code` が存在する場合
   - それを用いて short forecast（天気・風・波・降水確率）を取得

2. `forecast_area_code` が null の場合
   - `area_code` を直接使用

使用したコードはレスポンス `meta` に記録される。

---

## 5. レスポンス仕様

### 5.1 全体構造

```json
{
  "station": {...},
  "date": "YYYY-MM-DD",
  "tide": {...},
  "today": {...},
  "weekly": [...],
  "meta": {...}
}
```

---

### 5.2 station

```json
"station": {
  "station_code": "CS",
  "name": "銚子漁港",
  "office_code": "120000",
  "area_code": "120021",
  "area_name": "香取・海匝",
  "forecast_area_code": "120020"
}
```

---

### 5.3 tide

```json
"tide": {
  "hourly_cm": [74, 89, 101, ...],
  "high": [
    { "time": "04:10", "height_cm": 112 },
    { "time": "12:20", "height_cm": 125 }
  ],
  "low": [
    { "time": "07:10", "height_cm": 107 },
    { "time": "20:41", "height_cm": 22 }
  ],
  "meta": {
    "source": "JMA",
    "year": 2026,
    "dataVersion": "2026"
  }
}
```

---

### 5.4 today（短期予報）

```json
"today": {
  "weather": {
    "code": "211",
    "text_ja": "くもり昼過ぎから晴れ",
    "icon": "211.svg"
  },
  "wind_text": "北西の風後南西の風やや強い海上では南西の風強い",
  "wave_text": "２メートル後３メートルうねりを伴う",
  "pop": [
    { "time": "00:00", "value": 0 },
    { "time": "06:00", "value": 10 },
    { "time": "12:00", "value": 0 },
    { "time": "18:00", "value": 0 }
  ]
}
```

※ 対象日が forecast 初日でない場合、値が null になることがある（JMA仕様）。

---

### 5.5 weekly（週間予報）

```json
"weekly": [
  {
    "date": "2026-01-17",
    "weather": { "code": "201", "icon": "201.svg" },
    "pop": 30,
    "temp_min": 6,
    "temp_max": 15,
    "reliability": "A"
  }
]
```

---

### 5.6 meta

```json
"meta": {
  "forecast_source": "JMA",
  "forecast_report_datetime": "2026-01-14T17:00:00+09:00",
  "weekly_temp_area": {
    "name": "銚子",
    "code": "45148"
  },
  "used_area_code": "120020",
  "used_pop_area_code": "120020"
}
```

---

## 6. 設計上の注意点

- `null` は **データ欠損ではなく JMA 提供仕様による未提供** を意味する
- API は「欠けた情報を補完しない」方針（UI 側で表現制御）
- 週間・短期の境界日は JMA の構造に依存

---

## 7. 想定ユースケース

- 釣行前日の可否判断
- 潮位×風×波の同時確認
- UI ダッシュボード / モバイルアプリ / 将来のネイティブアプリ

---

## 8. バージョン

- v1：潮汐＋短期天気＋週間天気の統合（2026-01）

---

以上


### 選択日の気温（後方互換の追加フィールド）

`temperature` は選択日の気温予報。なければ `null`。取得できたときは
`{ temp_min, temp_max, area: {name, code}, report_datetime, kind }`。
気温は摂氏、未提供の最低・最高は個別に `null`。 `kind` は `short` または `weekly`。
気象庁の既存予報応答内の短期を優先し、値がなければ同日・同地点の週間を使う。
釣り場そのものの実測値ではなく、明示した代表予報地点の値。未対応地点や別地点に推測で補完しない。
既存の `today`、`weekly`、`meta` は変更しない。

検証: `npm run build && node --test tests/*.test.cjs`

## 認証・第1段階非公開候補
Azure Functions は function 認証。公開UIには既存Workerの2ルートのみ許可し、関数キーをUIへ渡さない。旧 station_code と date は変更なし。現行の temperature は日別予報値（temp_min/temp_max/area/report_datetime/kind、提供なしはnull）。候補では station_code または spot_id のいずれか一つと date を指定。spot_id のみ追加メタ情報、未定義はAzure404（Worker側400）、気象参照欠落503（Worker側502）、重複または同時指定400。詳細は [釣り場参照方式](fishing-spots-phase1.md) と [OpenAPI](openapi.v1.yaml)。

## 第2段階・地域風予報（非公開候補）

`include_wind=1` を明示した場合のみ任意フィールド `wind_forecast` を返却する。従来クエリはJSON、取得回数、キャッシュ契約とも不変。値・二重指定の不正は400。区域7種（既存17地点の一次細分区域）を固定し、釣り場は気象参照点の区域を使用。気象庁が発表する地域時系列予報の3時間枠・代表風向・最大風速の6階級をそのまま転載。0〜2、3〜5、6〜9、10〜14、15〜19、20以上 m/s（上限なしはnull）。風向なしと欠測を区別する。
- JSONソース：`https://www.jma.go.jp/bosai/jmatile/data/wdist/VPFD/{区域コード}.json`。出典 [気象庁 地域時系列予報](https://www.jma.go.jp/bosai/wdist/timeseries.html)。JST当日・翌日、終了前の枠に限定。取得不能・古い発表・不正形式・対象外・予報なしは別statusで既存潮位/気象を維持。
- 発表05/11/17 JST、その次回発表+30分で期限切れ。訂正は同一/より新しい発表を採用し、旧発表への逆戻りを拒否。キャッシュ区域単位10分以内、取得失敗60秒、期限切れ値を返さない。同一インスタンスの同一区域を共有し、未キャッシュの異なる区域は暫定2件まで。3件目は待機・再試行せず busy を返す（全インスタンス共通の上限ではない）。最大64KiB、4.5秒で中止。Workerの既存認証/レート制限保持、opt-inのみ別cache key・60秒TTL。外部取得追加は最大7区域の必要分、インスタンス間で完全共有する保証なし。
- 状態 `available`, `outside_horizon`, `unavailable`, `busy`, `stale`, `invalid_data`, `no_data`、区間別 `available`/`missing`。欠測補間なし、平均/瞬間風速に換算しない。源データ仕様変更時は表示停止。
- UIの風予報チェックは初期OFF。UIは発表時刻、区域名、対象時間、m/s、出典・転載・現地の実測/安全判断ではない注意を表示。旧Workerの400時は風パラメータ除去で1回のみ既存取得を試し、429/その他では再試行しない。
