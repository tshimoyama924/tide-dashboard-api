const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {HttpRequest}=require('@azure/functions');
const {BlobServiceClient}=require('@azure/storage-blob');
const {GetFishingForecast}=require('../dist/src/functions/GetFishingForecast.js');
const {GetStations}=require('../dist/src/functions/GetStations.js');
const {fishingSpots}=require('../dist/src/fishing-spots.js');
const stations=require('../stations.json');
const date='2027-01-08';
const before=BlobServiceClient.fromConnectionString;
const beforeFetch=global.fetch;
const calls=[];
// Source: JMA public 2027 celestial tide tables, converted to JSON by this project.
// https://www.data.jma.go.jp/kaiyou/db/tide/suisan/station2027.php
const years=structuredClone(require('./fixtures/reference-2027.json'));
// For the null-value test, create a synthetic missing hour in HM on a different date only.
years.HM.days['2027-01-09']={...years.HM.days['2027-01-09'],hourly:[1,null]};
process.env.AZURE_STORAGE_CONNECTION_STRING='fake-test-only';
process.env.STATIONS_CONNECTION_STRING='fake-test-only';
BlobServiceClient.fromConnectionString=()=>({getContainerClient:container=>({getBlobClient:blob=>({download:async()=>{
  calls.push(container+'/'+blob);
  let data=container==='master'?stations:blob.includes('/2027/')?years[blob.split('/').at(-1).split('.')[0]]:undefined;
  if (!data) return {};
  return {etag:'"legacy-etag"',readableStreamBody:Readable.from([JSON.stringify(data)])};
}})})});
global.fetch=async url=>{
  calls.push(String(url)); return new Response(JSON.stringify([{reportDatetime:'2027-01-07T17:00:00+09:00',timeSeries:[]}]));
};
after(()=>{BlobServiceClient.fromConnectionString=before;global.fetch=beforeFetch;delete process.env.AZURE_STORAGE_CONNECTION_STRING;delete process.env.STATIONS_CONNECTION_STRING});
const ctx={log(){}};
const req=(path,params,headers={})=>new HttpRequest({method:'GET',url:'https://fixture.invalid/api/v1/'+path+'?'+new URLSearchParams(params),headers});
const get=(params)=>GetFishingForecast(req('fishing-forecast',params),ctx);
test('old stations endpoint remains unchanged, optional spot discovery has own response without legacy etag',async()=>{
  const old=await GetStations(req('stations',{}),ctx);
  assert.deepEqual(old.jsonBody,stations);
  const newer=await GetStations(req('stations',{include_spots:'1'},{'if-none-match':'"legacy-etag"'}),ctx);
  assert.equal(newer.status,200);
  assert.deepEqual(newer.jsonBody.stations,stations);
  assert.equal(newer.jsonBody.fishing_spots.length,4);
  assert.equal(newer.headers.ETag,undefined);
  assert.equal((await GetStations(req('stations',{include_spots:'0'}),ctx)).status,400);
});
test('all four actual source datasets match exactly; no data duplication or extra fetch for forecast references',async()=>{
 for (const spot of fishingSpots){
   const old=await get({station_code:spot.reference_station_code,date});
   const response=await get({spot_id:spot.spot_id,date});
   assert.equal(old.status,200);assert.equal(response.status,200);
   const {jsonBody:body}=response;
   assert.equal(body.fishing_spot.spot_id,spot.spot_id);
   assert.equal(body.station.station_code,spot.reference_station_code);
   assert.equal(body.tide.meta.reference_station.station_code,spot.reference_station_code);
   assert.equal(body.tide.meta.method,'reference_station');
   assert.equal(body.tide.meta.datum.station_code,spot.reference_station_code);
   assert.equal(body.meta.weather_reference.temperature_reference_station_code,spot.weather_reference_station_code);
   assert.deepEqual(body.tide.hourly_cm,old.jsonBody.tide.hourly_cm);
   assert.deepEqual(body.tide.high,old.jsonBody.tide.high);
   assert.deepEqual(body.tide.low,old.jsonBody.tide.low);
   assert.equal(old.jsonBody.fishing_spot,undefined);
   assert.equal(old.jsonBody.tide.meta.method,undefined);
   assert.deepEqual(body.tide.hourly_cm,years[spot.reference_station_code].days[date].hourly);
 }
 const tideReads=calls.filter(c=>c.startsWith('data/'));
 assert.equal(tideReads.length,3);
 assert.equal(new Set(tideReads).size,3);
 assert.equal(calls.filter(c=>c.startsWith('https://www.jma.go.jp/')).length,3);
});
test('missing hours are null, date validation and unknown or mutually exclusive id rejected',async()=>{
  const r=await get({spot_id:'honmoku',date:'2027-01-09'});
  assert.equal(r.status,200);assert.equal(r.jsonBody.tide.hourly_cm.length,24);
  assert.equal(r.jsonBody.tide.hourly_cm[0],1);
  assert.equal(r.jsonBody.tide.hourly_cm.slice(1).every(x=>x===null),true);
  assert.equal((await get({spot_id:'missing',date})).status,404);
  assert.equal((await get({spot_id:'honmoku',station_code:'HM',date})).status,400);
  assert.equal((await get({spot_id:'honmoku',date:'2027-02-29'})).status,400);
  assert.equal((await get({spot_id:'honmoku',date:'2026-12-31'})).status,404);
});
