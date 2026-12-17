// Explicit, representative JMA temperature points for the existing tide stations.
// These are forecast locations, not measurements at the fishing spot.
// Validate both office and tide code; never silently select the first area.
export const temperaturePoints: Readonly<Record<string, Readonly<Record<string, string>>>> = {
    "130000": { TK: "44132" }, // 東京
    "120000": { CB: "45212", QL: "45212", KZ: "45212", CS: "45148",
        MR: "45401", TT: "45401", ZF: "45401" }, // 千葉 / 銚子 / 館山
    "080000": { D1: "40201", D2: "40201", D3: "40201" }, // 水戸
    "140000": { HM: "46106", KW: "46106", QN: "46106", QS: "46106",
        YK: "46106", Z1: "46106" }, // 横浜
};

export type ForecastTemperature = {
    temp_min: number | null;
    temp_max: number | null;
    area: { code: string; name: string };
    report_datetime: string;
    kind: "short" | "weekly";
};

type Area = {
    area?: { code?: string; name?: string };
    temps?: unknown[];
    tempsMin?: unknown[];
    tempsMax?: unknown[];
};
type Series = { timeDefines?: string[]; areas?: Area[] };
type Report = { reportDatetime?: string; timeSeries?: Series[] };
const array = <T>(value: T[] | undefined): T[] => Array.isArray(value) ? value : [];
const jstTime = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}):\d{2}\+09:00$/;

function numberOrNull(value: unknown): number | null {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value !== "string" || !/^[+-]?\d+$/.test(value.trim())) return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

export function getForecastTemperature(
    forecast: unknown, officeCode: string, stationCode: string, date: string,
): ForecastTemperature | null {
    if (!Object.prototype.hasOwnProperty.call(temperaturePoints, officeCode)) return null;
    const office = temperaturePoints[officeCode];
    if (!Object.prototype.hasOwnProperty.call(office, stationCode)) return null;
    const code = office[stationCode];
    const reports: Report[] = Array.isArray(forecast) ? forecast : [forecast as Report];

    function lookup(report: Report | undefined, kind: "short" | "weekly"): ForecastTemperature | null {
        const reportDatetime = report?.reportDatetime;
        const issued = typeof reportDatetime === "string" ? jstTime.exec(reportDatetime) : null;
        if (!issued || date < issued[1]) return null;
        for (const series of array(report?.timeSeries)) {
            const area = array(series?.areas).find(a => a?.area?.code === code);
            const name = area?.area?.name;
            if (!name) continue;
            const times = array(series.timeDefines);
            const indexAt = (time: string) => times.findIndex(t => {
                const m = typeof t === "string" ? jstTime.exec(t) : null;
                return m?.[1] === date && m[2] === time;
            });
            const dailyIdx = indexAt("00:00");
            let low: number | null;
            let high: number | null;
            if (kind === "short" && Array.isArray(area.temps)) {
                // The 11:00 bulletin can duplicate today's maximum in its
                // 00:00 slot. Only read that slot as a low for future dates.
                low = date > issued[1] ? numberOrNull(area.temps[dailyIdx]) : null;
                high = numberOrNull(area.temps[indexAt("09:00")]);
            } else if (kind === "weekly" && (Array.isArray(area.tempsMin) || Array.isArray(area.tempsMax))) {
                low = numberOrNull(area.tempsMin?.[dailyIdx]);
                high = numberOrNull(area.tempsMax?.[dailyIdx]);
            } else continue;
            if ((low === null && high === null) || (low !== null && high !== null && low > high)) continue;
            return { temp_min: low, temp_max: high, area: { code, name }, report_datetime: reportDatetime, kind };
        }
        return null;
    }

    // Keep each displayed pair and its issuance time from one bulletin.
    return lookup(reports[0], "short") ?? lookup(reports[1] ?? reports[0], "weekly");
}
