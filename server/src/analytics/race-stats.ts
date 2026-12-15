import { db } from '../db.js';
import { formatDriverName, mapCar, mapDriver, mapRace } from '../mappers.js';
import { fallbackIdentity, latestIdentities } from './standings.js';

async function history(filter: {driverId?:string;carId?:string;trackId?:string}) {
  const values: string[]=[]; const conditions=["r.status='completed'"];
  for(const [column,value] of [['rr.driver_id',filter.driverId],['rr.car_id',filter.carId],['r.track_id',filter.trackId]] as const)
    if(value){values.push(value);conditions.push(`${column}=$${values.length}`);}
  const rows=(await db.query(`select rr.*,r.raced_at,r.track_id,r.championship_id,t.name track_name,
    ch.name championship_name,d.name driver_name,d.nickname,c.name car_name,c.color_hex
    from race_results rr join races r on r.id=rr.race_id join drivers d on d.id=rr.driver_id
    join cars c on c.id=rr.car_id left join tracks t on t.id=r.track_id
    left join championships ch on ch.id=r.championship_id where ${conditions.join(' and ')}
    order by r.raced_at desc nulls last`,values)).rows;
  return rows.map(r=>({raceId:r.race_id,racedAt:r.raced_at?String(r.raced_at):undefined,trackId:r.track_id??undefined,
    trackName:r.track_name??undefined,championshipId:r.championship_id??undefined,championshipName:r.championship_name??undefined,
    driverId:r.driver_id,driverName:formatDriverName({name:r.driver_name,nickname:r.nickname}),carId:r.car_id,carName:r.car_name,
    carColorHex:r.color_hex,gridPosition:r.grid_position,position:r.position,pointsAwarded:r.points_awarded}));
}
export const driverHistory=(id:string)=>history({driverId:id});
export const carHistory=(id:string)=>history({carId:id});

function breakdown(rows:Awaited<ReturnType<typeof history>>, key:(r:any)=>{id:string;label:string;colorHex?:string}) {
  const groups=new Map<string,any>();
  for(const r of rows){const k=key(r),v=groups.get(k.id)??{...k,races:0,wins:0,podiums:0,points:0,avgFinish:null,bestFinish:null,sum:0,count:0};
    v.races++;v.points+=r.pointsAwarded;v.sum+=r.position;v.count++;v.bestFinish=v.bestFinish===null?r.position:Math.min(v.bestFinish,r.position);if(r.position===1)v.wins++;if(r.position<=3)v.podiums++;groups.set(k.id,v);}
  return [...groups.values()].map(({sum,count,...v})=>({...v,avgFinish:count?sum/count:null})).sort((a,b)=>b.points-a.points||b.wins-a.wins);
}
export const driverByCar=async(id:string)=>breakdown(await driverHistory(id),r=>({id:r.carId,label:r.carName,colorHex:r.carColorHex}));
export const driverByTrack=async(id:string)=>breakdown(await driverHistory(id),r=>({id:r.trackId??'unknown',label:r.trackName??'—'}));
export const carByDriver=async(id:string)=>breakdown(await carHistory(id),r=>({id:r.driverId,label:r.driverName}));
export const carByTrack=async(id:string)=>breakdown(await carHistory(id),r=>({id:r.trackId??'unknown',label:r.trackName??'—'}));

export async function driverStats(){
  const [drivers,rows,identities]=await Promise.all([db.query('select * from drivers'),history({}),latestIdentities()]);
  return drivers.rows.map(mapDriver).map(d=>{const all=rows.filter(r=>r.driverId===d.id),identity=identities.get(d.id)??fallbackIdentity(d.name);return{
    driverId:d.id,driverName:formatDriverName(d),nickname:d.nickname,abbreviation:identity.abbreviation,number:identity.number,isLegend:d.isLegend,
    races:all.length,wins:all.filter(r=>r.position===1).length,podiums:all.filter(r=>r.position<=3).length,
    points:all.reduce((s,r)=>s+r.pointsAwarded,0),
    avgFinish:all.length?all.reduce((s,r)=>s+r.position,0)/all.length:null};}).sort((a,b)=>b.points-a.points||b.wins-a.wins||b.podiums-a.podiums);
}
export async function carStats(){
  const [cars,rows]=await Promise.all([db.query('select * from cars'),history({})]);
  return cars.rows.map(mapCar).map(c=>{const all=rows.filter(r=>r.carId===c.id);return{
    carId:c.id,carName:c.name,colorHex:c.colorHex,races:all.length,wins:all.filter(r=>r.position===1).length,
    podiums:all.filter(r=>r.position<=3).length};}).sort((a,b)=>b.wins-a.wins||b.races-a.races);
}
export async function trackDrivers(id:string){const rows=await history({trackId:id}),groups=new Map<string,any>();
  for(const r of rows){const v=groups.get(r.driverId)??{driverId:r.driverId,driverName:r.driverName,races:0,wins:0,podiums:0,avgFinish:null,bestFinish:null,sum:0,count:0};
    v.races++;v.sum+=r.position;v.count++;v.bestFinish=v.bestFinish===null?r.position:Math.min(v.bestFinish,r.position);if(r.position===1)v.wins++;if(r.position<=3)v.podiums++;groups.set(r.driverId,v);}
  return [...groups.values()].map(({sum,count,...v})=>({...v,avgFinish:count?sum/count:null})).sort((a,b)=>b.wins-a.wins||b.races-a.races);}
export async function trackCars(id:string){const rows=await history({trackId:id}),groups=new Map<string,any>();
  for(const r of rows){const v=groups.get(r.carId)??{carId:r.carId,carName:r.carName,colorHex:r.carColorHex,races:0,wins:0,podiums:0,avgFinish:null,bestFinish:null,sum:0,count:0};
    v.races++;v.sum+=r.position;v.count++;v.bestFinish=v.bestFinish===null?r.position:Math.min(v.bestFinish,r.position);if(r.position===1)v.wins++;if(r.position<=3)v.podiums++;groups.set(r.carId,v);}
  return [...groups.values()].map(({sum,count,...v})=>({...v,avgFinish:count?sum/count:null})).sort((a,b)=>b.wins-a.wins||b.races-a.races);}

export async function trackCornerSpins(trackId: string) {
  const rows = (
    await db.query(
      "select telemetry from races where track_id=$1 and status='completed'",
      [trackId]
    )
  ).rows;
  const spins = new Map<number, number>();
  for (const row of rows) {
    const events = Array.isArray(row.telemetry) ? row.telemetry : [];
    for (const event of events as Array<{
      type?: string;
      outcome?: string;
      cornerOrder?: number;
    }>) {
      const isSpin =
        (event.type === 'corner_attempt' && event.outcome === 'spin') ||
        event.type === 'corner_spin';
      if (!isSpin || event.cornerOrder == null) continue;
      spins.set(event.cornerOrder, (spins.get(event.cornerOrder) ?? 0) + 1);
    }
  }
  return [...spins.entries()]
    .map(([order, count]) => ({ order, spins: count }))
    .sort((a, b) => a.order - b.order);
}
export async function headToHead(id:string){const rows=await history({}),mine=rows.filter(r=>r.driverId===id),groups=new Map<string,any>();
  for(const m of mine)for(const o of rows.filter(r=>r.raceId===m.raceId&&r.driverId!==id)){const v=groups.get(o.driverId)??{opponentId:o.driverId,opponentName:o.driverName,wins:0,losses:0,draws:0},mp=m.position,op=o.position;mp<op?v.wins++:mp>op?v.losses++:v.draws++;groups.set(o.driverId,v);}
  return [...groups.values()].sort((a,b)=>b.wins-a.wins||a.losses-b.losses);}
export async function bestFinish(id:string){const rows=(await driverHistory(id)).sort((a,b)=>a.position-b.position||String(b.racedAt??'').localeCompare(String(a.racedAt??'')));const r=rows[0];return r?{position:r.position,racedAt:r.racedAt,trackName:r.trackName}:null;}

function pickTopMemberDriver(
  byDriver: Map<string, number>,
  driverName: Map<string, string>
) {
  let topDriverId = '';
  let topDriverUses = 0;
  for (const [driverId, uses] of byDriver) {
    if (uses > topDriverUses) {
      topDriverUses = uses;
      topDriverId = driverId;
      continue;
    }
    if (uses === topDriverUses && uses > 0 && driverId !== topDriverId) {
      const current = driverName.get(topDriverId) ?? '';
      const candidate = driverName.get(driverId) ?? '';
      if (candidate.localeCompare(current) < 0) topDriverId = driverId;
    }
  }
  return { topDriverId, topDriverUses };
}

function raceIncludesAllMembers(
  raceDriverIds: Iterable<string>,
  memberIds: readonly string[]
) {
  if (!memberIds.length) return false;
  const present = new Set(raceDriverIds);
  return memberIds.every((id) => present.has(id));
}

async function associationQualifiedRaces(associationId: string) {
  const memberIds = (
    await db.query(
      'select driver_id from association_members where association_id=$1',
      [associationId]
    )
  ).rows.map((row) => String(row.driver_id));
  if (!memberIds.length) return { memberIds, races: [] as ReturnType<typeof mapRace>[], resultsByRace: new Map<string, Array<{ driverId: string; carId: string }>>() };

  const raceRows = (
    await db.query("select * from races where status='completed'")
  ).rows;
  const raceIds = raceRows.map((row) => String(row.id));
  const resultRows = raceIds.length
    ? (
        await db.query(
          'select race_id, driver_id, car_id from race_results where race_id = any($1::uuid[])',
          [raceIds]
        )
      ).rows
    : [];
  const resultsByRace = new Map<string, Array<{ driverId: string; carId: string }>>();
  for (const row of resultRows) {
    const raceId = String(row.race_id);
    const list = resultsByRace.get(raceId) ?? [];
    list.push({
      driverId: String(row.driver_id),
      carId: String(row.car_id),
    });
    resultsByRace.set(raceId, list);
  }

  const races = raceRows
    .map(mapRace)
    .filter((race) => {
      let drivers = (resultsByRace.get(race.id) ?? []).map((r) => r.driverId);
      const entries = Array.isArray(race.entries)
        ? (race.entries as Array<{ driverId: string; carId: string }>)
        : [];
      if (!drivers.length && entries.length) {
        drivers = entries.map((e) => String(e.driverId));
      }
      return raceIncludesAllMembers(drivers, memberIds);
    });

  return { memberIds, races, resultsByRace };
}

export async function racesByAssociation(associationId: string) {
  const { races } = await associationQualifiedRaces(associationId);
  return [...races].sort((a, b) =>
    String(b.racedAt ?? b.createdAt ?? '').localeCompare(
      String(a.racedAt ?? a.createdAt ?? '')
    )
  );
}

export async function associationQualifiedRaceIds(associationId: string) {
  const { races } = await associationQualifiedRaces(associationId);
  return races.map((race) => race.id);
}

export async function associationCarUsage(associationId: string) {
  const { memberIds, races, resultsByRace } =
    await associationQualifiedRaces(associationId);
  const memberSet = new Set(memberIds);
  const [carRows, driverRows] = await Promise.all([
    db.query('select * from cars'),
    db.query('select * from drivers'),
  ]);
  const carById = new Map(
    carRows.rows.map((row) => [String(row.id), mapCar(row)])
  );
  const driverName = new Map(
    driverRows.rows.map((row) => [
      String(row.id),
      formatDriverName({ name: String(row.name), nickname: row.nickname as string | undefined }),
    ])
  );
  const uses = new Map<string, number>();
  const memberUsesByCar = new Map<string, Map<string, number>>();
  for (const race of races) {
    let rows = resultsByRace.get(race.id) ?? [];
    const entries = Array.isArray(race.entries)
      ? (race.entries as Array<{ driverId: string; carId: string }>)
      : [];
    if (!rows.length && entries.length) {
      rows = entries.map((entry) => ({
        driverId: String(entry.driverId),
        carId: String(entry.carId),
      }));
    }
    for (const { driverId, carId } of rows) {
      if (!memberSet.has(driverId)) continue;
      uses.set(carId, (uses.get(carId) ?? 0) + 1);
      const byDriver = memberUsesByCar.get(carId) ?? new Map<string, number>();
      byDriver.set(driverId, (byDriver.get(driverId) ?? 0) + 1);
      memberUsesByCar.set(carId, byDriver);
    }
  }
  return [...uses.entries()]
    .map(([carId, count]) => {
      const car = carById.get(carId);
      const { topDriverId, topDriverUses } = pickTopMemberDriver(
        memberUsesByCar.get(carId) ?? new Map(),
        driverName
      );
      return {
        carId,
        carName: car?.name ?? carId,
        colorHex: car?.colorHex ?? '#000000',
        uses: count,
        topDriverId,
        topDriverName: topDriverId ? driverName.get(topDriverId) ?? '—' : '—',
        topDriverUses,
      };
    })
    .sort((a, b) => b.uses - a.uses);
}
