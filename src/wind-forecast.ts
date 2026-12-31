// JMA regional three-hour forecasts, quoted without spatial or numerical interpolation.
const AREAS = {
  '080010': '茨城県北部', '080020': '茨城県南部', '120010': '千葉県北西部',
  '120020': '千葉県北東部', '120030': '千葉県南部', '130010': '東京都 東京地方', '140010': '神奈川県東部',
} as const;
type AreaCode = keyof typeof AREAS;
const AREA_BY_STATION: Record<string, AreaCode> = {
  TK:'130010', CB:'120010', CS:'120020', KZ:'120030', QL:'120010', MR:'120030', TT:'120030', ZF:'120030',
  D1:'080010', D2:'080020', D3:'080020', HM:'140010', KW:'140010', QN:'140010', QS:'140010', YK:'140010', Z1:'140010',
};
const SOURCE = 'https://www.jma.go.jp/bosai/wdist/timeseries.html';
const DIRECTIONS = new Set(['北','北東','東','南東','南','南西','西','北西']);
const RANGES: ReadonlyArray<readonly [number, number | null]> = [[0,2],[3,5],[6,9],[10,14],[15,19],[20,null]];
const HOUR=3600000, DAY=24*HOUR;
type WindSlot = { start_at:string; end_at:string; direction:string|null; min_m_s:number|null; max_m_s:number|null; status:'available'|'missing' };
type WindStatus = 'available'|'outside_horizon'|'unavailable'|'busy'|'stale'|'invalid_data'|'no_data';
export type WindForecast = { status:WindStatus; area_code:AreaCode|null; area_name:string|null; source_url:string; issued_at:string|null; valid_until:string|null; info_type:string|null; slots:WindSlot[] };
type Parsed = { issuedAt:number; issuedText:string; validUntil:number; infoType:string; slots:WindSlot[] };
const JST_OFFSET=9*HOUR;
export function japanDateAt(now:number, offset=0):string { return new Date(now+JST_OFFSET+offset*DAY).toISOString().slice(0,10); }
function jstText(ms:number):string {return new Date(ms+JST_OFFSET).toISOString().slice(0,19)+'+09:00';}
function exactJst(x:unknown):number|null {
  if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/.test(x))return null;
  const v=Date.parse(x);return Number.isFinite(v)&&jstText(v)===x?v:null;
}
// Publishing times are 05/11/17 JST; allow a short publishing-delay window, never use yesterday's forecast beyond it.
function expiryFor(issued:number):number {
  const day=Date.parse(japanDateAt(issued)+'T00:00:00+09:00');
  const next=[5,11,17,29].map(hour=>day+hour*HOUR).find(t=>t>issued) ?? day+29*HOUR;
  return next+30*60000;
}
export function windAreaForStation(code:string):AreaCode|null {return Object.prototype.hasOwnProperty.call(AREA_BY_STATION,code)?AREA_BY_STATION[code]:null;}
function empty(status:WindStatus,area:AreaCode|null):WindForecast {return {status,area_code:area,area_name:area?AREAS[area]:null,source_url:SOURCE,issued_at:null,valid_until:null,info_type:null,slots:[]};}
function parseData(raw:unknown,area:AreaCode,now:number):Parsed|'stale'|'invalid_data' {
  if(!raw||typeof raw!=='object')return 'invalid_data';
  const j=raw as { firstAreaCode?:unknown; reportDateTime?:unknown; infoType?:unknown; areaTimeSeries?:{timeDefines?:unknown;wind?:unknown}};
  const issued=exactJst(j.reportDateTime);
  if(j.firstAreaCode!==area||issued===null||issued>now+2*60000||!['発表','訂正'].includes(String(j.infoType)))return 'invalid_data';
  const validUntil=expiryFor(issued);if(now>=validUntil)return 'stale';
  const ts=j.areaTimeSeries?.timeDefines,ws=j.areaTimeSeries?.wind;
  if(!Array.isArray(ts)||!Array.isArray(ws)||ts.length!==ws.length||ts.length<1||ts.length>16)return 'invalid_data';
  const slots:WindSlot[]=[];let prev=-Infinity;
  for(let i=0;i<ts.length;i++){
    const t=ts[i];const start=exactJst(t?.dateTime);
    if(start===null||t.duration!=='PT3H'||(start+JST_OFFSET)%(3*HOUR)!==0||start<Date.parse(japanDateAt(issued)+'T00:00:00+09:00')||start<=prev||start+3*HOUR>Date.parse(japanDateAt(issued,2)+'T00:00:00+09:00'))return 'invalid_data';
    prev=start;
    const w=ws[i];const blank:WindSlot={start_at:jstText(start),end_at:jstText(start+3*HOUR),direction:null,min_m_s:null,max_m_s:null,status:'missing'};
    if(w===null||w===undefined||(w.direction===''&&(w.speed===0||w.speed==null)&&!w.range)){slots.push(blank);continue;}
    if(typeof w!=='object'||!Number.isInteger(w.speed)||w.speed<1||w.speed>6||typeof w.range!=='string'||typeof w.direction!=='string')return 'invalid_data';
    const [min,max]=RANGES[w.speed-1];
    if(w.range.trim()!==(max===null?`${min}`:`${min} ${max}`))return 'invalid_data';
    const direction=DIRECTIONS.has(w.direction)?w.direction:(w.direction===''||w.direction==='風向なし')&&w.speed===1?null:undefined;
    if(direction===undefined)return 'invalid_data';
    slots.push({...blank,direction,min_m_s:min,max_m_s:max,status:'available'});
  }
  return {issuedAt:issued,issuedText:String(j.reportDateTime),validUntil,infoType:String(j.infoType),slots};
}
async function boundedJson(response:Response):Promise<unknown> {
  const size=Number(response.headers.get('content-length'));if(size>65536)throw Error('oversized');
  if(!response.body)throw Error('empty');const reader=response.body.getReader();let total=0;const chunks:Uint8Array[]=[];
  try{for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>65536){await reader.cancel();throw Error('oversized');}chunks.push(value);}}
  finally{reader.releaseLock();}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function createWindLoader(fetcher:typeof fetch = (input,init)=>fetch(input,init),clock=()=>Date.now()) {
  const cache=new Map<AreaCode,{until:number;data:Parsed|'stale'|'invalid_data'|'unavailable'}>();
  const inFlight=new Map<AreaCode,Promise<Parsed|'stale'|'invalid_data'|'unavailable'>>();
  const latestIssue=new Map<AreaCode,number>();
  async function obtain(area:AreaCode){
    const cached=cache.get(area);const now=clock();if(cached&&cached.until>now)return cached.data;
    const current=inFlight.get(area);if(current)return current;
    // Limit only uncached distinct areas per instance; no queue or retry. Saturation is not an upstream failure.
    if(inFlight.size>=2)return 'busy' as const;
    const pending=(async():Promise<Parsed|'stale'|'invalid_data'|'unavailable'>=>{
      let data:Parsed|'stale'|'invalid_data'|'unavailable'='unavailable';
      try{const r=await fetcher(`https://www.jma.go.jp/bosai/jmatile/data/wdist/VPFD/${area}.json`,{signal:AbortSignal.timeout(4500),redirect:'error'});
        if(r.ok)data=parseData(await boundedJson(r),area,clock());
      }catch{data='unavailable';}
      if(typeof data!=='string'){
        const latest=latestIssue.get(area);if(latest!==undefined&&data.issuedAt<latest)data='stale';else latestIssue.set(area,data.issuedAt);
      }
      const until=clock()+(typeof data==='string'?60000:10*60000);
      cache.set(area,{until:typeof data==='string'?until:Math.min(until,data.validUntil),data});return data;
    })();inFlight.set(area,pending);try{return await pending;}finally{inFlight.delete(area);}
  }
  return async(station:string,date:string):Promise<WindForecast>=>{
    const area=windAreaForStation(station),now=clock();
    if(date!==japanDateAt(now)&&date!==japanDateAt(now,1))return empty('outside_horizon',area);
    if(!area)return empty('invalid_data',null);
    const parsed=await obtain(area);if(typeof parsed==='string')return empty(parsed,area);
    if(clock()>=parsed.validUntil)return empty('stale',area);
    const slots=parsed.slots.filter(s=>s.start_at.startsWith(date)&&Date.parse(s.end_at)>clock());
    return {...empty(slots.some(s=>s.status==='available')?'available':'no_data',area),issued_at:parsed.issuedText,valid_until:jstText(parsed.validUntil),info_type:parsed.infoType,slots};
  };
}
export const getWindForecast=createWindLoader();
