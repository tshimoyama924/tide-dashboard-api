const {test}=require('node:test');const assert=require('node:assert/strict');
const {createWindLoader,windAreaForStation,japanDateAt}=require('../dist/src/wind-forecast.js');
const fixtures=Object.fromEntries(['080010','080020','120010','120020','120030','130010','140010'].map(c=>[c,require('./fixtures/wind/'+c+'.json')]));
const now=Date.parse('2026-12-31T16:10:00+09:00'),date='2027-01-01';
const res=j=>new Response(JSON.stringify(j),{status:200,headers:{'content-type':'application/json'}});
const getCode=url=>String(url).match(/\/(\d{6})\.json$/)[1];
const fixtureFetch=async url=>res(fixtures[getCode(url)]);
test('all 17 stations use verified seven regions and all four spot weather references match',async()=>{
 const stations=require('../stations.json');const {fishingSpots}=require('../dist/src/fishing-spots.js');
 assert.equal(stations.length,17);assert.equal(new Set(stations.map(s=>windAreaForStation(s.station_code))).size,7);assert.deepEqual(fishingSpots.map(s=>windAreaForStation(s.weather_reference_station_code)),['120010','130010','140010','140010']);
 const load=createWindLoader(fixtureFetch,()=>now);for(const s of stations){const r=await load(s.station_code,date);assert.equal(r.status,'available');assert.equal(r.slots.length,8);assert.equal(r.slots[0].start_at,'2027-01-01T00:00:00+09:00');assert.equal(r.slots.at(-1).end_at,'2027-01-02T00:00:00+09:00');assert.equal(r.issued_at,'2026-12-31T11:00:00+09:00');}
});
test('JST today remains only unexpired slots; past and day after tomorrow do not fetch',async()=>{let calls=0;const l=createWindLoader(async url=>{calls++;return fixtureFetch(url)},()=>now);const r=await l('TK','2026-12-31');assert.equal(r.slots.length,3);assert.match(r.slots[0].start_at,/T15:00/);for(const d of ['2026-12-30','2027-01-02','2028-01-01'])assert.equal((await l('TK',d)).status,'outside_horizon');assert.equal(calls,1);assert.equal(japanDateAt(Date.parse('2026-12-31T15:00:00Z')),'2027-01-01');});
test('each actual fixture value matches source direction/category, no interpolation',async()=>{const l=createWindLoader(fixtureFetch,()=>now);for(const [s,c] of [['CB','120010'],['TK','130010'],['HM','140010'],['QS','140010']]){const r=await l(s,date);const w=fixtures[c].areaTimeSeries.wind.slice(4);assert.deepEqual(r.slots.map(a=>[a.direction,a.min_m_s,a.max_m_s]),w.map(a=>[a.direction,...a.range.split(' ').map(Number)]));}});
test('same area coalesces concurrent requests, non-expired reuse, separate areas independent',async()=>{let calls=0;let clock=now;const l=createWindLoader(async url=>{calls++;await new Promise(r=>setTimeout(r,10));return fixtureFetch(url)},()=>clock);await Promise.all([l('HM',date),l('QS',date),l('KW',date),l('TK',date)]);assert.equal(calls,2);await l('HM',date);assert.equal(calls,2);clock+=11*60000;await l('QS',date);assert.equal(calls,3);});
test('six categories, no-direction 0–2, 20+ open-ended, missing distinct',async()=>{let j=structuredClone(fixtures['140010']);j.areaTimeSeries.wind[4]={speed:1,direction:'',range:'0 2'};j.areaTimeSeries.wind[5]={speed:6,direction:'北',range:'20'};j.areaTimeSeries.wind[6]=null;const l=createWindLoader(async()=>res(j),()=>now);const r=await l('HM',date);assert.deepEqual([r.slots[0].direction,r.slots[0].min_m_s,r.slots[0].max_m_s,r.slots[0].status],[null,0,2,'available']);assert.deepEqual([r.slots[1].min_m_s,r.slots[1].max_m_s],[20,null]);assert.equal(r.slots[2].status,'missing');assert.equal(r.slots[2].min_m_s,null);});
test('bad schema, wrong region, invalid time, duplicate or range mismatch stop safely',async()=>{for(const modify of [j=>j.firstAreaCode='130010',j=>j.areaTimeSeries.wind.pop(),j=>j.areaTimeSeries.timeDefines[1].dateTime=j.areaTimeSeries.timeDefines[0].dateTime,j=>j.areaTimeSeries.timeDefines[1].duration='PT1H',j=>j.areaTimeSeries.wind[4].range='5 10',j=>j.areaTimeSeries.wind[4].direction='南南東',j=>j.reportDateTime='2027-01-01T11:00:00+09:00']){const j=structuredClone(fixtures['140010']);modify(j);const r=await createWindLoader(async()=>res(j),()=>now)('HM',date);assert.equal(r.status,'invalid_data');assert.deepEqual(r.slots,[]);}});
test('retired source after next publication plus grace, no stale fallback',async()=>{let t=now,calls=0;const l=createWindLoader(async url=>{calls++;return fixtureFetch(url)},()=>t);assert.equal((await l('HM',date)).status,'available');t=Date.parse('2026-12-31T17:31:00+09:00');const r=await l('HM',date);assert.equal(r.status,'stale');assert.equal(calls,2);assert.deepEqual(r.slots,[]);});
test('correction updates after cache expiry; lower issuance rejected; failure cooldown',async()=>{let t=now,calls=0;let j=structuredClone(fixtures['140010']);const l=createWindLoader(async()=>{calls++;return res(j)},()=>t);assert.equal((await l('HM',date)).info_type,'発表');j=structuredClone(j);j.reportDateTime='2026-12-31T16:15:00+09:00';j.infoType='訂正';t+=11*60000;assert.equal((await l('HM',date)).info_type,'訂正');j=fixtures['140010'];t+=11*60000;assert.equal((await l('HM',date)).status,'stale');assert.equal(calls,3);let failures=0;const f=createWindLoader(async()=>{failures++;throw Error('offline')},()=>t);assert.equal((await f('HM',date)).status,'unavailable');assert.equal((await f('QS',date)).status,'unavailable');assert.equal(failures,1);});
test('oversized and malformed JSON fail closed; unknown station does not fetch',async()=>{for(const fake of [async()=>new Response('x'.repeat(66000)),async()=>new Response('not json')])assert.equal((await createWindLoader(fake,()=>now)('HM',date)).status,'unavailable');let n=0;const r=await createWindLoader(async()=>{n++;return res({})},()=>now)('constructor',date);assert.equal(r.status,'invalid_data');assert.equal(n,0);});

test('at most two distinct cold areas; cached and in-flight hits allowed, busy neither queued nor failure-cached',async()=>{
 let calls=0,active=0,peak=0; const gates=[];
 const l=createWindLoader(async url=>{calls++;active++;peak=Math.max(peak,active);await new Promise(r=>gates.push(r));active--;return fixtureFetch(url)},()=>now);
 const first=l('HM',date),second=l('TK',date),shared=l('QS',date);
 assert.equal((await l('CB',date)).status,'busy'); assert.equal(calls,2);assert.equal(peak,2);
 gates.splice(0).forEach(r=>r());const ready=await Promise.all([first,second,shared]);assert.ok(ready.every(r=>r.status==='available'));
 const third=l('CB',date),fourth=l('D1',date);
 assert.equal((await l('HM',date)).status,'available'); assert.equal((await l('CS',date)).status,'busy');
 gates.splice(0).forEach(r=>r());assert.ok((await Promise.all([third,fourth])).every(r=>r.status==='available'));assert.equal(calls,4);assert.equal(peak,2);
});
test('deadline abort yields unavailable and same-area 60s failure cache without retry',async()=>{
 let calls=0,t=now;const start=performance.now();
 const l=createWindLoader(async(url,init)=>{calls++;return new Promise((resolve,reject)=>{const keep=setTimeout(()=>reject(Error('test guard')),5500);init.signal.addEventListener('abort',()=>{clearTimeout(keep);reject(init.signal.reason)},{once:true})})},()=>t);
 const r=await l('HM',date);const elapsed=performance.now()-start;assert.equal(r.status,'unavailable');assert.ok(elapsed>=4300&&elapsed<5500,elapsed);assert.equal((await l('QS',date)).status,'unavailable');assert.equal(calls,1);
 console.log('bounded deadline ms=',elapsed.toFixed(1));
});
