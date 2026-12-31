// Phase 1: references only, not predictions at the fishing spot itself.
// Master is bundled with the application; existing tide/forecast caches and blobs remain unchanged.
export const mappingVersion = "2026-12-29-v1";
export const stationSource = "https://www.data.jma.go.jp/kaiyou/db/tide/suisan/station2027.php";
export const referenceNotice = "釣り場そのものの潮位ではなく、近隣の気象庁潮位表の参照値です。現地実測精度は未検証です。潮流・波・航海安全情報ではありません。";
type Spot = {
    spot_id: string;
    name: string;
    waterbody: string;
    reference_station_code: string;
    weather_reference_station_code: string;
    location_source: string;
    mapping_basis: string;
};
export const fishingSpots: readonly Spot[] = [
    { spot_id: "kemigawahama-east", name: "検見川浜東突堤", waterbody: "東京湾奥・千葉側", reference_station_code: "CB", weather_reference_station_code: "CB", location_source: "https://tsuriba-guide.com/tsuriba-guide/tokyo-bay/kemigawa_higashi/", mapping_basis: "湾奥東岸の近隣公式点。千葉QL・千葉港CB比較済み。港内外・船橋側との差は残る。" },
    { spot_id: "wakasu", name: "若洲海浜公園", waterbody: "東京湾奥・東京側", reference_station_code: "TK", weather_reference_station_code: "TK", location_source: "https://www.tptc.co.jp/park/03_10/fishing", mapping_basis: "東京港側の公式点。河口・運河・防波堤固有の差は未測定。" },
    { spot_id: "daikoku", name: "大黒海づり施設", waterbody: "東京湾・横浜港外側", reference_station_code: "HM", weather_reference_station_code: "QS", location_source: "https://www.city.yokohama.lg.jp/business/kyoso/public-facility/kaku-katsuyou/kowan/20210518115255731.files/0025_20210729.pdf#page=5", mapping_basis: "大黒ふ頭先端は湾側の本牧HMを代表点とする。横浜QS・川崎KW等との差を比較。航路内外の現地点精度は未検証。" },
    { spot_id: "honmoku", name: "本牧海づり施設", waterbody: "東京湾・横浜港外側", reference_station_code: "HM", weather_reference_station_code: "HM", location_source: "https://www.city.yokohama.lg.jp/kenko-iryo-fukushi/fukushi-kaigo/fuku-machi/barrierfree/shisetsu/shisetsu/06094.html", mapping_basis: "本牧ふ頭の近隣公式本牧点。観測点と釣り桟橋は同一地点ではない。" },
];
export function findSpot(id: string): Spot | undefined {
    return fishingSpots.find(s => s.spot_id === id);
}
export function spotTideMetadata(station: { station_code: string; name: string }, year: number) {
    return {
        method: "reference_station",
        reference_station: { station_code: station.station_code, name: station.name },
        datum: { type: "JMA_tide_table_datum", station_code: station.station_code, year, unit: "cm" },
        time_zone: "Asia/Tokyo",
        source_url: `https://ds.data.jma.go.jp/gmd/kaiyou/data/db/tide/suisan/txt/${year}/${station.station_code}.txt`,
        processing: "気象庁の予測値をJSONに変換し、釣り場の参照点に対応付け（潮高・時刻は未補正）",
        mapping_version: mappingVersion,
        limitations: referenceNotice,
        verified_scope: "reference_prediction_only",
    } as const;
}
