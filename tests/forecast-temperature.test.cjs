const test = require('node:test');
const assert = require('node:assert/strict');
const { getForecastTemperature, temperaturePoints } = require('../dist/src/forecast-temperature.js');

const today = '2026-12-31';
const tomorrow = '2027-01-01';
const time = (day, hh) => `${day}T${hh}:00:00+09:00`;
const area = (code, name, values) => ({ area: { code, name }, ...values });
const tokyo = temps => area('44132', '東京', { temps });
const report = (issued, timeDefines, areas) => ({ reportDatetime: issued, timeSeries: [{ timeDefines, areas }] });
const get = (forecasts, date = tomorrow) => getForecastTemperature(forecasts, '130000', 'TK', date);

test('matches official area and exact Japanese date across New Year, keeping zero and negative', () => {
    const r = report(time(today, '17'), [time(tomorrow, '09'), time(tomorrow, '00')],
        [area('44172', '大島', { temps: ['15', '8'] }), tokyo(['0', '-3'])]);
    assert.deepEqual(get([r]), { temp_min: -3, temp_max: 0, area: { code: '44132', name: '東京' },
        report_datetime: time(today, '17'), kind: 'short' });
    assert.equal(get([r], today), null);
});

test('11:00 bulletin with duplicate same-day max must not display a fabricated low', () => {
    const r = report(time(today, '11'), [time(today, '09'), time(today, '00'), time(tomorrow, '00'), time(tomorrow, '09')], [tokyo(['8', '8', '5', '16'])]);
    assert.equal(get([r], today).temp_min, null);
    assert.equal(get([r], today).temp_max, 8);
    assert.equal(get([r]).temp_min, 5);
});

test('weekly fallback only matches the same point and day; empty strings are not 0', () => {
    const dates = [time(tomorrow, '00')];
    const short = report(time(today, '17'), dates, [tokyo([' '])]);
    const weekly = report(time(today, '11'), dates, [
        area('44172', '大島', { tempsMin: [2], tempsMax: [10] }),
        area('44132', '東京', { tempsMin: [''], tempsMax: ['0'] }),
    ]);
    const v = get([short, weekly]);
    assert.equal(v.temp_min, null);
    assert.equal(v.temp_max, 0);
    assert.equal(v.kind, 'weekly');
    assert.equal(v.report_datetime, time(today, '11'));
    weekly.timeSeries[0].areas.pop();
    assert.equal(get([short, weekly]), null);
});

test('matches separate Chiba temperature points and covers the 17 listed tide stations', () => {
    const r = report(time(today, '17'), [time(tomorrow, '00'), time(tomorrow, '09')], [
        area('45212', '千葉', { temps: [1, 12] }), area('45148', '銚子', { temps: [6, 14] }),
        area('45401', '館山', { temps: [8, 17] }),
    ]);
    for (const [code, point] of [['CB','千葉'], ['CS','銚子'], ['TT','館山']]) {
        assert.equal(getForecastTemperature([r], '120000', code, tomorrow).area.name, point);
    }
    for (const s of require('../stations.json')) assert.ok(temperaturePoints[s.office_code][s.station_code]);
    assert.equal(getForecastTemperature([r], '120000', 'TK', tomorrow), null);
    assert.equal(get(undefined), null);
});

test('keeps available low or high without merging different issue times', () => {
    const short = report(time(today, '17'), [time(tomorrow, '00'), time(tomorrow, '09')], [tokyo(['-2', '---'])]);
    const weekly = report(time(today, '11'), [time(tomorrow, '00')], [area('44132', '東京', { tempsMin: [0], tempsMax: [3] })]);
    assert.equal(get([short, weekly]).temp_min, -2);
    assert.equal(get([short, weekly]).temp_max, null);
});
