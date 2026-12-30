import { Router,type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type pg from 'pg';
import { transaction } from '../../shared/db.ts';
import { ApiError,parse,principal,type Principal } from '../../shared/http.ts';
import { hashToken,type Role } from '../../shared/security.ts';
import { newEntryCode,encryptEntryCode,decryptEntryCode,invitePattern,passPattern } from '../../shared/entry-code.ts';

const uuid=z.string().uuid();
const instant=z.string().datetime({offset:true});
export const guestInput=z.object({requestId:uuid,alias:z.string().trim().min(1).max(80),eventName:z.string().trim().min(1).max(100),venueId:uuid,reportingAt:instant,eventAt:instant,logistics:z.string().trim().max(500)}).strict().refine(v=>Date.parse(v.eventAt)>=Date.parse(v.reportingAt),'Event must follow reporting time.');
const verifyInput=z.object({code:z.string().trim().regex(passPattern,'Invalid entry pass format.')}).strict();
const checkinInput=verifyInput.extend({requestId:uuid}).strict();
const notFound=()=>new ApiError(404,'INVALID_PASS','Entry pass not found.');
const expired=()=>new ApiError(409,'EXPIRED','Entry pass has expired.');
const used=()=>new ApiError(409,'ALREADY_CHECKED_IN','This pass has already been checked in.');
const duplicate=()=>new ApiError(409,'REQUEST_ID_USED','Request identifier already used with different details.');
const controlsInput=z.object({festClosed:z.boolean().optional(),entryPaused:z.boolean().optional()}).strict().refine(v=>v.festClosed!==undefined||v.entryPaused!==undefined,'Specify festClosed or entryPaused.');
type Window={starts_at:Date;ends_at:Date;closed:boolean;manually_closed:boolean};
async function window(db:pg.PoolClient,festId:string){
  const f=(await db.query<Window>('SELECT starts_at,ends_at,(clock_timestamp()>=ends_at OR closed_at IS NOT NULL) AS closed,closed_at IS NOT NULL AS manually_closed FROM fests WHERE id=$1',[festId])).rows[0];
  if(!f||f.closed)throw new ApiError(409,'FEST_CLOSED',f?.manually_closed?'The fest window has been closed by the administrator.':'The demo fest is closed.');return f;
}
async function checkEntryControls(db:pg.Pool|pg.PoolClient,festId:string,kind:'guest'|'attendee'){
  const c=(await db.query<{closed:boolean;entry_paused:boolean}>('SELECT closed_at IS NOT NULL AS closed,entry_paused_at IS NOT NULL AS entry_paused FROM fests WHERE id=$1',[festId])).rows[0];
  if(c?.closed)throw new ApiError(409,'FEST_CLOSED','The fest window has been closed by the administrator.');
  if(kind==='attendee'&&c?.entry_paused)throw new ApiError(409,'ENTRY_PAUSED','Attendee entry is currently paused by the administrator due to crowd control.');
}
async function createPass(db:pg.PoolClient,key:Buffer,festId:string,person:{attendeeId:string|null;guestId:string|null},f:Window){
  const id=randomUUID(),code=newEntryCode('pass');
  await db.query('INSERT INTO entry_passes(id,fest_id,attendee_id,guest_id,token_hash,token_encrypted,valid_from,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,festId,person.attendeeId,person.guestId,hashToken(code),encryptEntryCode(code,id,'pass',key),f.starts_at,f.ends_at]);
  return {id,code};
}
type PassRecord={id:string;kind:'guest'|'attendee';name:string;valid_from:Date;expires_at:Date;not_started:boolean;expired:boolean;disabled:boolean};
async function findPass(db:pg.Pool|pg.PoolClient,u:Principal,value:string,lock=false){
  const p=(await db.query<PassRecord>(`SELECT p.id,CASE WHEN p.guest_id IS NOT NULL THEN 'guest' ELSE 'attendee' END AS kind,
    coalesce(g.alias,a.display_name) AS name,p.valid_from,p.expires_at,clock_timestamp()<p.valid_from AS not_started,
    clock_timestamp()>=p.expires_at AS expired,a.disabled_at IS NOT NULL AS disabled
    FROM entry_passes p LEFT JOIN guests g ON g.id=p.guest_id LEFT JOIN users a ON a.id=p.attendee_id
    WHERE p.fest_id=$1 AND p.token_hash=$2 ${lock?'FOR UPDATE OF p':''}`,[u.festId,hashToken(value)])).rows[0];
  if(!p||p.disabled)throw notFound();return p;
}
type Checkin={pass_id:string;checked_at:Date;gate_user_id:string;request_id:string};
async function priorCheckin(db:pg.Pool|pg.PoolClient,id:string){return (await db.query<Checkin>('SELECT pass_id,checked_at,gate_user_id,request_id FROM checkins WHERE pass_id=$1',[id])).rows[0];}
const checkinReceipt=(p:PassRecord,r:Checkin)=>({passId:p.id,kind:p.kind,name:p.name,checkedAt:r.checked_at});
function validTime(p:Pick<PassRecord,'expired'|'not_started'>){if(p.expired)throw expired();if(p.not_started)throw new ApiError(409,'NOT_ACTIVE','Entry pass is not yet valid.');}
const guestColumns=`g.id,g.alias,g.event_name,g.reporting_at,g.event_at,g.logistics,v.name AS venue_name,c.checked_at`;
const guestJoins=`FROM guests g JOIN venues v ON (g.fest_id,g.venue_id)=(v.fest_id,v.id) JOIN entry_passes p ON p.guest_id=g.id LEFT JOIN checkins c ON c.pass_id=p.id`;

export function attendanceRoutes(pool:pg.Pool,authenticate:RequestHandler,allow:(...roles:Role[])=>RequestHandler,key:Buffer|null){
  const router=Router();
  const ready:RequestHandler=(_req,_res,next)=>key?next():next(new ApiError(503,'ENTRY_DISABLED','Entry key is not configured.'));
  router.get('/admin/guests',authenticate,allow('admin'),ready,async(_req,res)=>{
    const u=principal(res);const result=await pool.query(`SELECT ${guestColumns} ${guestJoins} WHERE g.fest_id=$1 ORDER BY g.reporting_at,g.id LIMIT 100`,[u.festId]);res.json({guests:result.rows});
  });
  router.post('/admin/guests',authenticate,allow('admin'),ready,async(req,res)=>{
    const u=principal(res),input=parse(guestInput,req.body);
    const output=await transaction(pool,async db=>{
      // Serialize invitation retries for this admin, including two first requests.
      await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await db.query('SELECT user_id FROM role_memberships WHERE user_id=$1 FOR UPDATE',[u.id]);
      const old=(await db.query('SELECT id,alias,event_name,venue_id,reporting_at,event_at,logistics FROM guests WHERE fest_id=$1 AND created_by=$2 AND request_id=$3',[u.festId,u.id,input.requestId])).rows[0];
      if(old){if(old.alias!==input.alias||old.event_name!==input.eventName||old.venue_id!==input.venueId||+old.reporting_at!==Date.parse(input.reportingAt)||+old.event_at!==Date.parse(input.eventAt)||old.logistics!==input.logistics)throw duplicate();return {guestId:old.id,replayed:true};}
      const f=await window(db,u.festId);
      if(Date.parse(input.reportingAt)<+f.starts_at||Date.parse(input.eventAt)>=+f.ends_at)throw new ApiError(400,'OUTSIDE_FEST','Reporting and event must fall within fest dates.');
      if(!(await db.query('SELECT id FROM venues WHERE fest_id=$1 AND id=$2',[u.festId,input.venueId])).rowCount)throw new ApiError(404,'VENUE_NOT_FOUND','Venue not found.');
      const id=randomUUID(),invite=newEntryCode('invite');
      await db.query(`INSERT INTO guests(id,fest_id,created_by,request_id,alias,event_name,venue_id,reporting_at,event_at,logistics,invite_hash,invite_encrypted)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,[id,u.festId,u.id,input.requestId,input.alias,input.eventName,input.venueId,input.reportingAt,input.eventAt,input.logistics,hashToken(invite),encryptEntryCode(invite,id,'invite',key!)]);
      await createPass(db,key!,u.festId,{guestId:id,attendeeId:null},f);
      await db.query("INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id) VALUES($1,$2,'guest_registered','guest',$3)",[u.festId,u.id,id]);
      return {guestId:id,replayed:false};
    });res.status(output.replayed?200:201).json(output);
  });
  router.get('/admin/guests/:id/invitation',authenticate,allow('admin'),ready,async(req,res)=>{
    const u=principal(res),id=parse(uuid,req.params.id);
    const g=(await pool.query('SELECT g.invite_hash,g.invite_encrypted,clock_timestamp()>=f.ends_at AS expired FROM guests g JOIN fests f ON f.id=g.fest_id WHERE g.id=$1 AND g.fest_id=$2',[id,u.festId])).rows[0];
    if(!g)throw new ApiError(404,'NOT_FOUND','Guest not found.');if(g.expired)throw expired();res.json({invitation:decryptEntryCode(g.invite_encrypted,id,'invite',key!,g.invite_hash)});
  });
  // Invitation token in a POST body, never a request URL or log. No login needed.
  router.post('/guest/invitation',ready,async(req,res)=>{
    const {invitation}=parse(z.object({invitation:z.string().trim().regex(invitePattern,'Invalid invitation format.')}).strict(),req.body);
    const g=(await pool.query(`SELECT ${guestColumns},p.id AS pass_id,p.token_hash,p.token_encrypted,p.valid_from,p.expires_at,clock_timestamp()>=p.expires_at AS expired ${guestJoins} WHERE g.invite_hash=$1`,[hashToken(invitation)])).rows[0];
    if(!g)throw new ApiError(404,'INVALID_INVITATION','Invitation not found.');if(g.expired)throw expired();
    const {pass_id,token_hash,token_encrypted,expired:_,...details}=g;void _;
    res.json({...details,code:decryptEntryCode(token_encrypted,pass_id,'pass',key!,token_hash)});
  });
  router.post('/entry/pass',authenticate,allow('attendee','outsider'),ready,async(req,res)=>{
    parse(z.object({}).strict(),req.body);const u=principal(res);
    const result=await transaction(pool,async db=>{
      await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await db.query('SELECT user_id FROM role_memberships WHERE user_id=$1 FOR UPDATE',[u.id]);
      const f=await window(db,u.festId);
      const prior=(await db.query('SELECT id,token_hash,token_encrypted,valid_from,expires_at FROM entry_passes WHERE fest_id=$1 AND attendee_id=$2',[u.festId,u.id])).rows[0];
      if(prior){const check=await priorCheckin(db,prior.id);return {code:decryptEntryCode(prior.token_encrypted,prior.id,'pass',key!,prior.token_hash),valid_from:prior.valid_from,expires_at:prior.expires_at,checked_at:check?.checked_at??null};}
      const pass=await createPass(db,key!,u.festId,{attendeeId:u.id,guestId:null},f);
      await db.query("INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id) VALUES($1,$2,'entry_pass_created','entry_pass',$3)",[u.festId,u.id,pass.id]);
      return {code:pass.code,valid_from:f.starts_at,expires_at:f.ends_at,checked_at:null};
    });res.json(result);
  });
  router.post('/gate/verify',authenticate,allow('gate'),ready,async(req,res)=>{
    const u=principal(res),{code}=parse(verifyInput,req.body),p=await findPass(pool,u,code);
    if(await priorCheckin(pool,p.id))throw used();validTime(p);await checkEntryControls(pool,u.festId,p.kind);res.json({passId:p.id,kind:p.kind,name:p.name,expiresAt:p.expires_at});
  });
  router.post('/gate/checkin',authenticate,allow('gate'),ready,async(req,res)=>{
    const u=principal(res),input=parse(checkinInput,req.body);
    const result=await transaction(pool,async db=>{
      await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');const p=await findPass(db,u,input.code,true);
      const old=await priorCheckin(db,p.id);if(old){if(old.gate_user_id===u.id&&old.request_id===input.requestId)return {receipt:checkinReceipt(p,old),replayed:true};throw used();}
      await checkEntryControls(db,u.festId,p.kind);
      const time=(await db.query<Pick<PassRecord,'not_started'|'expired'>>('SELECT clock_timestamp()<valid_from AS not_started,clock_timestamp()>=expires_at AS expired FROM entry_passes WHERE id=$1',[p.id])).rows[0]!;validTime(time);
      const inserted=(await db.query<Checkin>(`INSERT INTO checkins(pass_id,fest_id,gate_user_id,request_id)
        SELECT id,fest_id,$2::uuid,$3::uuid FROM entry_passes WHERE id=$1::uuid AND valid_from<=clock_timestamp() AND expires_at>clock_timestamp()
        ON CONFLICT DO NOTHING RETURNING pass_id,checked_at,gate_user_id,request_id`,[p.id,u.id,input.requestId])).rows[0];
      if(!inserted){const latest=(await db.query<Pick<PassRecord,'not_started'|'expired'>>('SELECT clock_timestamp()<valid_from AS not_started,clock_timestamp()>=expires_at AS expired FROM entry_passes WHERE id=$1',[p.id])).rows[0]!;validTime(latest);throw duplicate();}
      await db.query("INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id) VALUES($1,$2,'entry_checked_in','entry_pass',$3)",[u.festId,u.id,p.id]);return {receipt:checkinReceipt(p,inserted),replayed:false};
    });res.status(result.replayed?200:201).json(result);
  });
  router.get('/gate/history',authenticate,allow('gate'),async(_req,res)=>{
    const u=principal(res);const items=(await pool.query(`SELECT c.pass_id,c.checked_at,CASE WHEN p.guest_id IS NOT NULL THEN 'guest' ELSE 'attendee' END AS kind,coalesce(g.alias,a.display_name) AS name
      FROM checkins c JOIN entry_passes p ON p.id=c.pass_id LEFT JOIN guests g ON g.id=p.guest_id LEFT JOIN users a ON a.id=p.attendee_id
      WHERE c.fest_id=$1 AND c.gate_user_id=$2 ORDER BY c.checked_at DESC LIMIT 100`,[u.festId,u.id])).rows;res.json({items});
  });
  router.post('/admin/fest-controls',authenticate,allow('admin'),async(req,res)=>{
    const u=principal(res),input=parse(controlsInput,req.body);
    const controls=await transaction(pool,async db=>{
      const current=(await db.query<{closed_at:Date|null;entry_paused_at:Date|null}>('SELECT closed_at,entry_paused_at FROM fests WHERE id=$1 FOR UPDATE',[u.festId])).rows[0];
      if(!current)throw new ApiError(404,'NOT_FOUND','Fest not found.');
      const nextClosed=input.festClosed===undefined?current.closed_at:(input.festClosed?(current.closed_at??new Date()):null);
      const nextPaused=input.entryPaused===undefined?current.entry_paused_at:(input.entryPaused?(current.entry_paused_at??new Date()):null);
      const updated=(await db.query<{closed_at:Date|null;entry_paused_at:Date|null}>('UPDATE fests SET closed_at=$2,entry_paused_at=$3 WHERE id=$1 RETURNING closed_at,entry_paused_at',[u.festId,nextClosed,nextPaused])).rows[0]!;
      if(input.festClosed!==undefined)await db.query("INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id) VALUES($1,$2,$3,'fest',$1)",[u.festId,u.id,input.festClosed?'fest_window_closed':'fest_window_reopened']);
      if(input.entryPaused!==undefined)await db.query("INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id) VALUES($1,$2,$3,'fest',$1)",[u.festId,u.id,input.entryPaused?'attendee_entry_paused':'attendee_entry_resumed']);
      return {festClosed:Boolean(updated.closed_at),closedAt:updated.closed_at,entryPaused:Boolean(updated.entry_paused_at),entryPausedAt:updated.entry_paused_at};
    });res.json(controls);
  });
  router.get('/admin/dashboard',authenticate,allow('admin'),async(_req,res)=>{
    const u=principal(res);const snapshot=await transaction(pool,async db=>{
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
      const fest=(await db.query<{closed_at:Date|null;entry_paused_at:Date|null}>('SELECT closed_at,entry_paused_at FROM fests WHERE id=$1',[u.festId])).rows[0];
      const bookings=(await db.query("SELECT count(*) FILTER(WHERE status='pending')::int AS pending,count(*) FILTER(WHERE status='approved')::int AS approved,count(*) FILTER(WHERE status='rejected')::int AS rejected FROM booking_requests WHERE fest_id=$1",[u.festId])).rows[0];
      const sales=(await db.query(`SELECT coalesce(sum(amount_paise),0)::text AS total,count(*)::int AS count FROM (SELECT amount_paise FROM vendor_payments WHERE fest_id=$1 UNION ALL SELECT amount_paise FROM coupon_redemptions WHERE fest_id=$1) s`,[u.festId])).rows[0];
      const attendance=(await db.query(`SELECT count(*) FILTER(WHERE p.guest_id IS NOT NULL)::int AS guests,count(*) FILTER(WHERE p.attendee_id IS NOT NULL)::int AS attendees,count(*)::int AS total FROM checkins c JOIN entry_passes p ON p.id=c.pass_id WHERE c.fest_id=$1`,[u.festId])).rows[0];
      const merchants=(await db.query(`SELECT v.id,v.name,coalesce(sum(s.amount_paise),0)::text AS total,count(s.amount_paise)::int AS count FROM vendors v LEFT JOIN (SELECT fest_id,vendor_id,amount_paise FROM vendor_payments UNION ALL SELECT fest_id,vendor_id,amount_paise FROM coupon_redemptions) s ON (s.fest_id,s.vendor_id)=(v.fest_id,v.id) WHERE v.fest_id=$1 GROUP BY v.id,v.name ORDER BY v.name`,[u.festId])).rows;
      const recent=(await db.query(`SELECT action,entity_type,occurred_at,id::text FROM audit_events WHERE fest_id=$1 AND action IN ('booking_approved','booking_rejected','coupon_redeemed','vendor_payment_completed','guest_registered','entry_checked_in','fest_window_closed','fest_window_reopened','attendee_entry_paused','attendee_entry_resumed','event_published','event_rejected','fund_requested','fund_approved','fund_rejected','fund_disbursed','bill_submitted','bill_approved','bill_rejected','bill_reimbursed','announcement_published','announcement_hidden') ORDER BY occurred_at DESC,id DESC LIMIT 15`,[u.festId])).rows;
      const venuesCount=(await db.query<{total:number}>('SELECT count(*)::int AS total FROM venues WHERE fest_id=$1',[u.festId])).rows[0]!.total;
      const showCheckins=(await db.query<{total:number}>('SELECT count(*)::int AS total FROM event_passes WHERE fest_id=$1 AND checked_at IS NOT NULL',[u.festId])).rows[0]!.total;
      const pendingProposals=(await db.query<{total:number}>("SELECT count(*)::int AS total FROM fest_events WHERE fest_id=$1 AND status='pending'",[u.festId])).rows[0]!.total;
      const pendingFunds=(await db.query<{total:number}>("SELECT count(*)::int AS total FROM fund_requests WHERE fest_id=$1 AND status='pending'",[u.festId])).rows[0]!.total;
      const pendingBills=(await db.query<{total:number}>("SELECT count(*)::int AS total FROM reimbursement_bills WHERE fest_id=$1 AND status='submitted'",[u.festId])).rows[0]!.total;
      const previewBookings=(await db.query<{id:string;club_name:string;venue_name:string;purpose:string;starts_at:Date}>(
        `SELECT r.id::text AS id,c.name AS club_name,v.name AS venue_name,r.purpose,r.starts_at
         FROM booking_requests r
         JOIN clubs c ON c.id=r.club_id
         JOIN venues v ON v.id=r.venue_id
         WHERE r.fest_id=$1 AND r.status='pending'
         ORDER BY r.created_at ASC
         LIMIT 3`,
        [u.festId],
      )).rows.map(r=>({id:r.id,clubName:r.club_name,venueName:r.venue_name,purpose:r.purpose,startsAt:r.starts_at.toISOString()}));
      const previewProposals=(await db.query<{id:string;title:string;category:string;venue_name:string;starts_at:Date}>(
        `SELECT id::text AS id,title,category,venue_name,starts_at
         FROM fest_events
         WHERE fest_id=$1 AND status='pending'
         ORDER BY starts_at ASC
         LIMIT 3`,
        [u.festId],
      )).rows.map(r=>({id:r.id,title:r.title,category:r.category,venueName:r.venue_name,startsAt:r.starts_at.toISOString()}));
      const previewFunds=(await db.query<{id:string;club_name:string;title:string;requested_paise:number;created_at:Date}>(
        `SELECT f.id::text AS id,c.name AS club_name,f.title,f.requested_paise,f.created_at
         FROM fund_requests f
         JOIN clubs c ON c.id=f.club_id
         WHERE f.fest_id=$1 AND f.status='pending'
         ORDER BY f.created_at ASC
         LIMIT 3`,
        [u.festId],
      )).rows.map(r=>({id:r.id,clubName:r.club_name,title:r.title,requestedPaise:r.requested_paise,createdAt:r.created_at.toISOString()}));
      const previewBills=(await db.query<{id:string;club_name:string;vendor_name:string;amount_paise:number;bill_date:string;created_at:Date}>(
        `SELECT b.id::text AS id,c.name AS club_name,b.vendor_name,b.amount_paise,b.bill_date::text AS bill_date,b.created_at
         FROM reimbursement_bills b
         JOIN clubs c ON c.id=b.club_id
         WHERE b.fest_id=$1 AND b.status='submitted'
         ORDER BY b.created_at ASC
         LIMIT 3`,
        [u.festId],
      )).rows.map(r=>({id:r.id,clubName:r.club_name,vendorName:r.vendor_name,amountPaise:r.amount_paise,billDate:r.bill_date,createdAt:r.created_at.toISOString()}));
      const updatedAt=(await db.query('SELECT transaction_timestamp() AS at')).rows[0].at;
      return {
        bookings,
        sales,
        attendance,
        merchants,
        recent,
        updatedAt,
        venuesCount,
        showCheckins,
        queues:{pendingBookings:bookings.pending,pendingProposals,pendingFunds,pendingBills},
        queuePreviews:{bookings:previewBookings,proposals:previewProposals,funds:previewFunds,bills:previewBills},
        controls:{festClosed:Boolean(fest?.closed_at),closedAt:fest?.closed_at??null,entryPaused:Boolean(fest?.entry_paused_at),entryPausedAt:fest?.entry_paused_at??null},
      };
    });res.json(snapshot);
  });
  return router;
}
