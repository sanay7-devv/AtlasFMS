import { Router, type RequestHandler } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { ApiError, forbidden, parse, principal } from '../../shared/http.ts';
import { transaction } from '../../shared/db.ts';

const uuid=z.string().uuid();
export const bookingInput=z.object({
  id:uuid,venueId:uuid,
  startsAt:z.string().datetime({offset:true}),endsAt:z.string().datetime({offset:true}),
  purpose:z.string().trim().min(1).max(160),headcount:z.number().int().min(1).max(100000),
  requirements:z.string().trim().max(1000)
}).strict().superRefine((v,ctx)=>{
  const start=Date.parse(v.startsAt),end=Date.parse(v.endsAt);
  if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)
    ctx.addIssue({code:'custom',path:['endsAt'],message:'End must be after start.'});
});
const decisionInput=z.discriminatedUnion('decision',[
  z.object({decision:z.literal('approve')}).strict(),
  z.object({decision:z.literal('reject'),reason:z.string().trim().min(1).max(500)}).strict()
]);
const notFound=()=>new ApiError(404,'NOT_FOUND','Booking or venue not found.');
const overlap='other.starts_at < b.ends_at AND other.ends_at > b.starts_at';
const fields=`b.id,b.venue_id,b.club_id,b.starts_at,b.ends_at,b.purpose,b.headcount,b.requirements,
  b.status,b.created_at,b.decided_at,b.rejection_reason,v.name AS venue_name,v.capacity,
  v.location,v.equipment,c.name AS club_name,
  EXISTS(SELECT 1 FROM booking_requests other WHERE other.fest_id=b.fest_id
    AND other.venue_id=b.venue_id AND other.id<>b.id AND other.status='approved' AND ${overlap}) AS conflict`;
const joins='FROM booking_requests b JOIN venues v ON v.id=b.venue_id AND v.fest_id=b.fest_id JOIN clubs c ON c.id=b.club_id AND c.fest_id=b.fest_id';

export function bookingRoutes(pool:pg.Pool,authenticate:RequestHandler,allow:(...roles:('admin'|'organiser')[])=>RequestHandler){
  const router=Router();
  router.get('/venues',authenticate,allow('admin','organiser'),async(_req,res)=>{
    const user=principal(res);
    const venues=await pool.query('SELECT id,code,name,location,capacity,equipment FROM venues WHERE fest_id=$1 ORDER BY name',[user.festId]);
    const approved=await pool.query(`SELECT id,venue_id,starts_at,ends_at FROM booking_requests
      WHERE fest_id=$1 AND status='approved' ORDER BY starts_at`,[user.festId]);
    res.json({venues:venues.rows,approved:approved.rows});
  });
  router.get('/bookings',authenticate,allow('admin','organiser'),async(_req,res)=>{
    const user=principal(res);
    const result=await pool.query(`SELECT ${fields} ${joins}
      WHERE b.fest_id=$1 AND ($2::uuid IS NULL OR b.club_id=$2)
      ORDER BY CASE WHEN b.status='pending' THEN 0 ELSE 1 END,b.created_at DESC,b.id`,
      [user.festId,user.role==='admin'?null:user.clubId]);
    res.json({bookings:result.rows});
  });
  router.post('/bookings',authenticate,allow('organiser'),async(req,res)=>{
    const user=principal(res),input=parse(bookingInput,req.body);
    if(!user.clubId)throw forbidden();
    const result=await transaction(pool,async client=>{
      const venue=await client.query(`SELECT v.capacity,f.starts_at,f.ends_at
        FROM venues v JOIN fests f ON f.id=v.fest_id WHERE v.fest_id=$1 AND v.id=$2`,
        [user.festId,input.venueId]);
      const v=venue.rows[0];
      if(!v)throw notFound();
      if(input.headcount>v.capacity)throw new ApiError(400,'CAPACITY','Headcount exceeds venue capacity.');
      if(Date.parse(input.startsAt)<new Date(v.starts_at).getTime()||Date.parse(input.endsAt)>new Date(v.ends_at).getTime())
        throw new ApiError(400,'FEST_WINDOW','Booking must be within the fest dates.');
      const inserted=await client.query(`INSERT INTO booking_requests(id,fest_id,venue_id,club_id,requested_by,
        starts_at,ends_at,purpose,headcount,requirements) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT(id) DO NOTHING RETURNING id`,
        [input.id,user.festId,input.venueId,user.clubId,user.id,input.startsAt,input.endsAt,input.purpose,input.headcount,input.requirements]);
      if(inserted.rowCount){
        await client.query(`INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id)
          VALUES($1,$2,'booking_requested','booking',$3)`,[user.festId,user.id,input.id]);
      } else {
        const same=await client.query(`SELECT id FROM booking_requests WHERE id=$1 AND fest_id=$2 AND venue_id=$3
          AND club_id=$4 AND requested_by=$5 AND starts_at=$6 AND ends_at=$7 AND purpose=$8 AND headcount=$9 AND requirements=$10`,
          [input.id,user.festId,input.venueId,user.clubId,user.id,input.startsAt,input.endsAt,input.purpose,input.headcount,input.requirements]);
        if(!same.rowCount)throw new ApiError(409,'REQUEST_ID_USED','Request identifier already used. Refresh requests.');
      }
      return {created:Boolean(inserted.rowCount),id:input.id};
    });
    res.status(result.created?201:200).json({id:result.id});
  });
  router.get('/bookings/availability',authenticate,allow('admin','organiser'),async(_req,res)=>{
    const user=principal(res);
    const [festRes,venuesRes,blocksRes]=await Promise.all([
      pool.query('SELECT id,name,starts_at,ends_at FROM fests WHERE id=$1',[user.festId]),
      pool.query('SELECT id,code,name,location,capacity,equipment FROM venues WHERE fest_id=$1 ORDER BY name',[user.festId]),
      pool.query(
        `SELECT b.id,b.venue_id AS "venueId",b.club_id AS "clubId",c.name AS "clubName",
                b.starts_at AS "startsAt",b.ends_at AS "endsAt",b.status,
                CASE WHEN $2::boolean OR b.club_id=$3 THEN b.purpose ELSE 'Reserved slot' END AS title,
                (b.club_id=$3) AS mine
         FROM booking_requests b
         JOIN clubs c ON c.id=b.club_id AND c.fest_id=b.fest_id
         WHERE b.fest_id=$1 AND b.status IN ('pending','approved')
         ORDER BY b.starts_at,b.id`,
        [user.festId,user.role==='admin',user.clubId],
      ),
    ]);
    res.json({fest:festRes.rows[0],venues:venuesRes.rows,blocks:blocksRes.rows});
  });

  router.post('/bookings/check',authenticate,allow('organiser'),async(req,res)=>{
    const user=principal(res);
    if(!user.clubId)throw forbidden();
    const input=parse(z.object({
      venueId:uuid,
      startsAt:z.string().datetime({offset:true}),
      endsAt:z.string().datetime({offset:true}),
      headcount:z.number().int().min(1).max(100000),
    }).strict(),req.body);
    const startMs=Date.parse(input.startsAt),endMs=Date.parse(input.endsAt);
    if(!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<=startMs){
      throw new ApiError(400,'INVALID_TIME','End time must be after start time.');
    }
    const venuesRes=await pool.query<{id:string;name:string;capacity:number;location:string}>(
      'SELECT id,name,capacity,location FROM venues WHERE fest_id=$1 ORDER BY capacity,name',
      [user.festId],
    );
    const targetVenue=venuesRes.rows.find(v=>v.id===input.venueId);
    if(!targetVenue)throw notFound();

    const holdsRes=await pool.query<{
      id:string;venue_id:string;club_id:string;club_name:string;purpose:string;status:string;starts_at:Date;ends_at:Date;
    }>(
      `SELECT b.id,b.venue_id,b.club_id,c.name AS club_name,b.purpose,b.status,b.starts_at,b.ends_at
       FROM booking_requests b JOIN clubs c ON c.id=b.club_id AND c.fest_id=b.fest_id
       WHERE b.fest_id=$1 AND b.status IN ('approved','pending')
       ORDER BY b.starts_at`,
      [user.festId],
    );
    const overlaps=(aStart:number,aEnd:number,bStart:number,bEnd:number)=>aStart<bEnd&&aEnd>bStart;
    const conflicting=holdsRes.rows.find(h=>h.venue_id===input.venueId&&overlaps(startMs,endMs,h.starts_at.getTime(),h.ends_at.getTime()));
    const conflict=conflicting?{
      id:conflicting.id,
      venueId:conflicting.venue_id,
      clubName:conflicting.club_name,
      title:conflicting.club_id===user.clubId?conflicting.purpose:'Reserved slot',
      status:conflicting.status,
      startsAt:conflicting.starts_at.toISOString(),
      endsAt:conflicting.ends_at.toISOString(),
      mine:conflicting.club_id===user.clubId,
    }:null;

    const freeRooms=venuesRes.rows
      .filter(v=>v.id!==input.venueId&&v.capacity>=input.headcount)
      .filter(v=>!holdsRes.rows.some(h=>h.venue_id===v.id&&h.status==='approved'&&overlaps(startMs,endMs,h.starts_at.getTime(),h.ends_at.getTime())))
      .map(v=>({venueId:v.id,name:v.name,capacity:v.capacity,location:v.location}));

    // Free windows in the requested room on the same IST calendar day (08:00–23:00).
    const durationMs=endMs-startMs;
    const istOffsetMs=5.5*60*60*1000;
    const istDate=new Date(startMs+istOffsetMs).toISOString().slice(0,10);
    const dayOpenMs=Date.parse(`${istDate}T08:00:00+05:30`);
    const dayCloseMs=Date.parse(`${istDate}T23:00:00+05:30`);
    const roomApproved=holdsRes.rows
      .filter(h=>h.venue_id===input.venueId&&h.status==='approved'&&overlaps(dayOpenMs,dayCloseMs,h.starts_at.getTime(),h.ends_at.getTime()))
      .map(h=>[Math.max(dayOpenMs,h.starts_at.getTime()),Math.min(dayCloseMs,h.ends_at.getTime())] as [number,number])
      .sort((a,b)=>a[0]-b[0]);
    const freeTimes:{startsAt:string;endsAt:string}[]=[];
    let cursor=dayOpenMs;
    for(const [s,e] of roomApproved){
      if(s-cursor>=durationMs&&freeTimes.length<4){
        freeTimes.push({startsAt:new Date(cursor).toISOString(),endsAt:new Date(cursor+durationMs).toISOString()});
      }
      cursor=Math.max(cursor,e);
    }
    if(dayCloseMs-cursor>=durationMs&&freeTimes.length<4){
      freeTimes.push({startsAt:new Date(cursor).toISOString(),endsAt:new Date(cursor+durationMs).toISOString()});
    }

    res.json({conflict,freeRooms,freeTimes,overCapacity:input.headcount>targetVenue.capacity});
  });

  router.post('/bookings/:id/cancel',authenticate,allow('organiser'),async(req,res)=>{
    const id=parse(uuid,req.params.id),user=principal(res);
    if(!user.clubId)throw forbidden();
    const outcome=await transaction(pool,async client=>{
      const found=await client.query(
        'SELECT id,status,starts_at FROM booking_requests WHERE id=$1 AND fest_id=$2 AND club_id=$3 FOR UPDATE',
        [id,user.festId,user.clubId],
      );
      const b=found.rows[0];
      if(!b)throw notFound();
      if(b.status==='cancelled')return {status:'cancelled'};
      if(b.status==='rejected')throw new ApiError(409,'ALREADY_REJECTED','Rejected bookings cannot be cancelled.');
      if(b.status==='approved'){
        const msUntilStart=new Date(b.starts_at).getTime()-Date.now();
        if(msUntilStart<48*60*60*1000){
          throw new ApiError(400,'TOO_LATE_TO_CANCEL','Approved bookings can only be cancelled at least 48 hours (2 days) before the event.');
        }
      }
      await client.query(
        `UPDATE booking_requests SET status='cancelled',cancelled_at=now(),cancelled_by=$1 WHERE id=$2 AND fest_id=$3`,
        [user.id,id,user.festId],
      );
      await client.query(
        `INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id) VALUES($1,$2,'booking_cancelled','booking',$3)`,
        [user.festId,user.id,id],
      );
      return {status:'cancelled'};
    });
    res.json(outcome);
  });

  router.post('/bookings/:id/decision',authenticate,allow('admin'),async(req,res)=>{
    const id=parse(uuid,req.params.id),input=parse(decisionInput,req.body),user=principal(res);
    const outcome=await transaction(pool,async client=>{
      // READ COMMITTED gives the overlap query a fresh snapshot after the lock is acquired.
      await client.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      const found=await client.query('SELECT venue_id FROM booking_requests WHERE fest_id=$1 AND id=$2',[user.festId,id]);
      if(!found.rowCount)throw notFound();
      const venue=await client.query('SELECT id,capacity FROM venues WHERE fest_id=$1 AND id=$2 FOR UPDATE',[user.festId,found.rows[0].venue_id]);
      if(!venue.rowCount)throw notFound();
      const booking=await client.query('SELECT * FROM booking_requests WHERE fest_id=$1 AND id=$2 FOR UPDATE',[user.festId,id]);
      const b=booking.rows[0];
      if(!b)throw notFound();
      const target=input.decision==='approve'?'approved':'rejected';
      if(b.status===target&&(target==='approved'||b.rejection_reason===(input.decision==='reject'?input.reason:null)))return {status:target};
      if(b.status!=='pending')throw new ApiError(409,'ALREADY_DECIDED','This request has already been decided.');
      if(input.decision==='approve'){
        if(b.headcount>venue.rows[0].capacity)throw new ApiError(409,'CAPACITY','Venue capacity changed.');
        const conflict=await client.query(`SELECT 1 FROM booking_requests WHERE fest_id=$1 AND venue_id=$2
          AND status='approved' AND starts_at < $3 AND ends_at > $4 LIMIT 1`,
          [user.festId,b.venue_id,b.ends_at,b.starts_at]);
        if(conflict.rowCount)throw new ApiError(409,'BOOKING_CONFLICT','An approved booking overlaps this slot. Choose another time or reject.');
      }
      await client.query(`UPDATE booking_requests SET status=$1,decided_by=$2,decided_at=now(),rejection_reason=$3
        WHERE id=$4 AND fest_id=$5`,[target,user.id,input.decision==='reject'?input.reason:null,id,user.festId]);
      await client.query(`INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id)
        VALUES($1,$2,$3,'booking',$4)`,[user.festId,user.id,'booking_'+target,id]);
      return {status:target};
    });
    res.json(outcome);
  });
  return router;
}
