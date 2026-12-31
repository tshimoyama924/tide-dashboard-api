# 釣り場参照方式（第1段階・非公開検証）
既存v1の引数・戻り値・認証は変更しない。以下の明示的なオプションのみ追加する。
- GET /api/v1/stations?include_spots=1 : `{stations: Station[], fishing_spots: Spot[], mapping_version}`。stationsの17観測地点は不変。Spotはspot_id、name、waterbody、reference_station_code、weather_reference_station_code、location_source、mapping_basis。
- GET /api/v1/fishing-forecast?spot_id=honmoku&date=2027-01-08 : 普通の釣行予報にfishing_spot、tide.meta（method、reference_station、datum、time_zone、source_url、processing、mapping_version、limitations、verified_scope）、meta.weather_referenceを追加。stationには実際の潮汐参照点を返す。station_codeとspot_idの同時指定不可。不明spot_idは取得不可。既存v1/tides、他のAPIは不変。
- 釣り場固有の予測や観測点との精度保証は行わない。釣り場別の値を複製しない。参照点の潮位表基準面、cm、JST、無補正。気象予報は独立した参照地域であり、釣り場現地の観測ではない。
- 現段階ではデータ追加不要。既存のCB/TK/HMを利用。4釣り場マスターはコードに含み新しいストレージ・認証・サービス不要。
- 利用規約： https://www.jma.go.jp/jma/kishou/info/coment.html ／ https://www.data.jma.go.jp/kaiyou/db/tide/suisan/explanation.html 。公式値をJSON化・対応付けしたことと出典を表示。海保データは今回不採用。
- 旧APIは引数なし・station_code指定の契約を保持する。新UIは新マスター取得に失敗時に既存一覧へ戻る。ゲートウェイでは既存2ルートのみ、spot_idを4件、include_spots=1を明示的に許可し、キャッシュキーを別にする。既存キー、Origin、レート制限、日付・対象年、メソッド制限は不変。ゲートウェイ本番ソースと照合してから変更を検討する。

## 2026-12-31 極値差の追加検証（G1）
2027年本牧HM・横浜QS公式テキストを再取得。365日各24値、欠損なし、各地点満潮698＋干潮698。相互最近傍・同種・180分内で1394組。最大41分は3/17干潮（HM 06:16 133cm、QS 06:57 133cm）。同じ高さでも平坦な潮位では極値時刻が動く。9/10と9/11の跨日例も照合した。
対応しないイベントは各地点2件ずつ（満潮と干潮1組）。QS 2/1 04:08・130cm／05:50・129cm、HM 9/9 15:25・147cm／17:31・145cm。元の公式値に存在し、他地点の同種イベントとは対応しない。日付境界や欠測の誤りではなく小幅な局所的極値の違いと整合。観測による理由特定は未実施。補間/補正しない。参照点はHM維持、現地精度未検証を表示、潮時差・誤差保証なし。
公式原文： https://ds.data.jma.go.jp/gmd/kaiyou/data/db/tide/suisan/txt/2027/HM.txt ／ https://ds.data.jma.go.jp/gmd/kaiyou/data/db/tide/suisan/txt/2027/QS.txt
