import { Router,type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { ApiError,forbidden,parse,principal,type Principal } from '../../shared/http.ts';
import { transaction } from '../../shared/db.ts';
import { couponPattern,newCouponCode,encryptCouponCode,decryptCouponCode } from '../../shared/coupon-code.ts';
import { hashToken } from '../../shared/security.ts';

const uuid=z.string().uuid();
const amount=z.number().int().min(100).max(1000000);
export const topupInput=z.object({requestId:uuid,amountPaise:amount}).strict();
export const issueInput=topupInput.extend({vendorId:uuid}).strict();
const code=z.string().trim().regex(couponPattern,'Invalid coupon code format.');
const verifyInput=z.object({code}).strict();
const redeemInput=verifyInput.extend({requestId:uuid}).strict();
const invalid=()=>new ApiError(404,'INVALID_COUPON','Coupon not found.');
const used=()=>new ApiError(409,'ALREADY_REDEEMED','This coupon has already been redeemed.');
const expired=()=>new ApiError(409,'EXPIRED','This coupon has expired.');
const duplicate=()=>new ApiError(409,'REQUEST_ID_USED','Request identifier already used with different details.');
const MAX_BALANCE=10000000;

async function lockWallet(db:pg.PoolClient,u:Principal){
  await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
  await db.query('INSERT INTO wallets(fest_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[u.festId,u.id]);
  return (await db.query<{balance_paise:number}>('SELECT balance_paise FROM wallets WHERE fest_id=$1 AND user_id=$2 FOR UPDATE',[u.festId,u.id])).rows[0]!.balance_paise;
}
async function festWindow(db:pg.PoolClient,u:Principal){
  const f=(await db.query<{active:boolean;ends_at:Date;closed_at:Date|null}>('SELECT clock_timestamp()>=starts_at AND clock_timestamp()<ends_at AND closed_at IS NULL AS active,ends_at,closed_at FROM fests WHERE id=$1',[u.festId])).rows[0];
  if(!f?.active)throw new ApiError(409,'FEST_CLOSED',f?.closed_at?'The fest window has been closed by the administrator.':'Mock wallet operations are available during the configured demo fest.');
  return f;
}
type Operation={kind:'topup'|'coupon_issued';amount_paise:number;balance_after_paise:number;coupon_id:string|null;vendor_id:string|null};
async function previous(db:pg.PoolClient,u:Principal,requestId:string){
  return (await db.query<Operation>(`SELECT e.kind,e.amount_paise,e.balance_after_paise,e.coupon_id,c.vendor_id
    FROM wallet_entries e LEFT JOIN coupons c ON c.id=e.coupon_id
    WHERE e.fest_id=$1 AND e.user_id=$2 AND e.request_id=$3`,[u.festId,u.id,requestId])).rows[0];
}
type CouponRow={id:string;vendor_id:string;amount_paise:number;expires_at:Date;vendor_name:string;expired:boolean};
type Receipt={coupon_id:string;amount_paise:number;redeemed_at:Date;request_id:string;redeemed_by:string};
async function findCoupon(db:pg.Pool|pg.PoolClient,u:Principal,value:string,lock=false){
  const result=await db.query<CouponRow>(`SELECT c.id,c.vendor_id,c.amount_paise,c.expires_at,v.name AS vendor_name,
    c.expires_at<=clock_timestamp() AS expired FROM coupons c JOIN vendors v ON (v.fest_id,v.id)=(c.fest_id,c.vendor_id)
    WHERE c.fest_id=$1 AND c.token_hash=$2 ${lock?'FOR UPDATE OF c':''}`,[u.festId,hashToken(value)]);
  const coupon=result.rows[0];
  if(!coupon)throw invalid();
  if(!u.vendorId||coupon.vendor_id!==u.vendorId)throw new ApiError(403,'WRONG_VENDOR','Coupon is for another merchant.');
  return coupon;
}
async function redemption(db:pg.Pool|pg.PoolClient,id:string){
  return (await db.query<Receipt>('SELECT coupon_id,amount_paise,redeemed_at,request_id,redeemed_by FROM coupon_redemptions WHERE coupon_id=$1',[id])).rows[0];
}
const receipt=(r:Receipt)=>({couponId:r.coupon_id,amountPaise:r.amount_paise,redeemedAt:r.redeemed_at});
export function walletRoutes(pool:pg.Pool,authenticate:RequestHandler,allow:(...roles:('attendee'|'outsider'|'vendor')[])=>RequestHandler,key:Buffer|null){
  const router=Router();
  const serviceReady:RequestHandler=(_req,_res,next)=>{
    if(!key)return next(new ApiError(503,'WALLET_DISABLED','Demo coupon key is not configured.'));
    next();
  };
  router.get('/wallet',authenticate,allow('attendee','outsider'),serviceReady,async(_req,res)=>{
    const u=principal(res);
    const result=await transaction(pool,async db=>{
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
      const balance=(await db.query<{balance_paise:number}>('SELECT balance_paise FROM wallets WHERE fest_id=$1 AND user_id=$2',[u.festId,u.id])).rows[0]?.balance_paise??0;
      const vendors=(await db.query('SELECT id,name FROM vendors WHERE fest_id=$1 ORDER BY name',[u.festId])).rows;
      const entries=(await db.query(`SELECT id,kind,amount_paise,balance_after_paise,coupon_id,created_at
        FROM wallet_entries WHERE fest_id=$1 AND user_id=$2 ORDER BY created_at DESC,id LIMIT 100`,[u.festId,u.id])).rows;
      const coupons=(await db.query(`SELECT c.id,c.vendor_id,v.name AS vendor_name,c.amount_paise,c.created_at,c.expires_at,
        CASE WHEN r.coupon_id IS NOT NULL THEN 'redeemed' WHEN c.expires_at<=clock_timestamp() THEN 'expired' ELSE 'active' END AS status
        FROM coupons c JOIN vendors v ON (v.fest_id,v.id)=(c.fest_id,c.vendor_id)
        LEFT JOIN coupon_redemptions r ON r.coupon_id=c.id WHERE c.fest_id=$1 AND c.user_id=$2
        ORDER BY c.created_at DESC,c.id LIMIT 100`,[u.festId,u.id])).rows;
      return {balancePaise:balance,vendors,entries,coupons};
    });
    res.json(result);
  });
  router.post('/wallet/topup',authenticate,allow('attendee','outsider'),serviceReady,async(req,res)=>{
    const input=parse(topupInput,req.body),u=principal(res);
    const output=await transaction(pool,async db=>{
      const balance=await lockWallet(db,u);
      const old=await previous(db,u,input.requestId);
      if(old){
        if(old.kind!=='topup'||old.amount_paise!==input.amountPaise)throw duplicate();
        return {balancePaise:old.balance_after_paise,replayed:true};
      }
      await festWindow(db,u);
      const updated=balance+input.amountPaise;
      if(updated>MAX_BALANCE)throw new ApiError(409,'BALANCE_LIMIT','Demo wallet balance limit exceeded.');
      const id=randomUUID();
      await db.query('UPDATE wallets SET balance_paise=$1 WHERE fest_id=$2 AND user_id=$3',[updated,u.festId,u.id]);
      await db.query(`INSERT INTO wallet_entries(id,fest_id,user_id,request_id,kind,amount_paise,balance_after_paise)
        VALUES($1,$2,$3,$4,'topup',$5,$6)`,[id,u.festId,u.id,input.requestId,input.amountPaise,updated]);
      await db.query("INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id) VALUES($1,$2,'mock_topup','wallet_entry',$3)",[u.festId,u.id,id]);
      return {balancePaise:updated,replayed:false};
    });
    res.status(output.replayed?200:201).json(output);
  });
  router.post('/wallet/coupons',authenticate,allow('attendee','outsider'),serviceReady,async(req,res)=>{
    const input=parse(issueInput,req.body),u=principal(res);
    const output=await transaction(pool,async db=>{
      const balance=await lockWallet(db,u);
      const old=await previous(db,u,input.requestId);
      if(old){
        if(old.kind!=='coupon_issued'||old.amount_paise!==input.amountPaise||old.vendor_id!==input.vendorId)throw duplicate();
        return {couponId:old.coupon_id,balancePaise:old.balance_after_paise,replayed:true};
      }
      const fest=await festWindow(db,u);
      const vendor=await db.query('SELECT id FROM vendors WHERE fest_id=$1 AND id=$2',[u.festId,input.vendorId]);
      if(!vendor.rowCount)throw new ApiError(404,'VENDOR_NOT_FOUND','Merchant not found.');
      if(balance<input.amountPaise)throw new ApiError(409,'INSUFFICIENT_FUNDS','Insufficient mock wallet balance.');
      const id=randomUUID(),value=newCouponCode(),updated=balance-input.amountPaise;
      await db.query(`INSERT INTO coupons(id,fest_id,user_id,vendor_id,amount_paise,token_hash,token_encrypted,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[id,u.festId,u.id,input.vendorId,input.amountPaise,hashToken(value),encryptCouponCode(value,id,key!),fest.ends_at]);
      await db.query('UPDATE wallets SET balance_paise=$1 WHERE fest_id=$2 AND user_id=$3',[updated,u.festId,u.id]);
      await db.query(`INSERT INTO wallet_entries(id,fest_id,user_id,request_id,kind,amount_paise,balance_after_paise,coupon_id)
        VALUES($1,$2,$3,$4,'coupon_issued',$5,$6,$7)`,[randomUUID(),u.festId,u.id,input.requestId,input.amountPaise,updated,id]);
      await db.query("INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id) VALUES($1,$2,'coupon_issued','coupon',$3)",[u.festId,u.id,id]);
      return {couponId:id,balancePaise:updated,replayed:false};
    });
    res.status(output.replayed?200:201).json(output);
  });
  router.get('/wallet/coupons/:id/code',authenticate,allow('attendee','outsider'),serviceReady,async(req,res)=>{
    const id=parse(uuid,req.params.id),u=principal(res);
    const result=(await pool.query<{token_encrypted:string;token_hash:string;expired:boolean;redeemed:boolean}>(
      `SELECT c.token_encrypted,c.token_hash,c.expires_at<=clock_timestamp() AS expired,
        EXISTS(SELECT 1 FROM coupon_redemptions r WHERE r.coupon_id=c.id) AS redeemed
        FROM coupons c WHERE c.id=$1 AND c.fest_id=$2 AND c.user_id=$3`,[id,u.festId,u.id])).rows[0];
    if(!result)throw invalid();
    if(result.redeemed)throw used();
    if(result.expired)throw expired();
    const value=decryptCouponCode(result.token_encrypted,id,key!,result.token_hash);
    res.json({code:value});
  });
  router.post('/vendor/coupons/verify',authenticate,allow('vendor'),serviceReady,async(req,res)=>{
    const input=parse(verifyInput,req.body),u=principal(res);
    const c=await findCoupon(pool,u,input.code);
    if(await redemption(pool,c.id))throw used();
    if(c.expired)throw expired();
    res.json({couponId:c.id,amountPaise:c.amount_paise,merchant:c.vendor_name,expiresAt:c.expires_at});
  });
  router.post('/vendor/coupons/redeem',authenticate,allow('vendor'),serviceReady,async(req,res)=>{
    const input=parse(redeemInput,req.body),u=principal(res);
    const output=await transaction(pool,async db=>{
      await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      const c=await findCoupon(db,u,input.code,true);
      const old=await redemption(db,c.id);
      if(old){
        if(old.request_id===input.requestId&&old.redeemed_by===u.id)return {receipt:receipt(old),replayed:true};
        throw used();
      }
      // Recheck time after the lock wait; pre-lock SELECT timestamp may be stale.
      if((await db.query<{expired:boolean}>('SELECT expires_at<=clock_timestamp() AS expired FROM coupons WHERE id=$1',[c.id])).rows[0]!.expired)
        throw expired();
      const inserted=(await db.query<Receipt>(`INSERT INTO coupon_redemptions(coupon_id,fest_id,vendor_id,amount_paise,request_id,redeemed_by)
        SELECT id,fest_id,vendor_id,amount_paise,$2::uuid,$3::uuid FROM coupons WHERE id=$1::uuid AND expires_at>clock_timestamp() ON CONFLICT DO NOTHING RETURNING coupon_id,amount_paise,redeemed_at,request_id,redeemed_by`,
        [c.id,input.requestId,u.id])).rows[0];
      if(!inserted){
        if((await db.query<{expired:boolean}>('SELECT expires_at<=clock_timestamp() AS expired FROM coupons WHERE id=$1',[c.id])).rows[0]!.expired)throw expired();
        throw duplicate();
      }
      await db.query("INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id) VALUES($1,$2,'coupon_redeemed','coupon',$3)",[u.festId,u.id,c.id]);
      return {receipt:receipt(inserted),replayed:false};
    });
    res.status(output.replayed?200:201).json(output);
  });
  router.get('/vendor/redemptions',authenticate,allow('vendor'),serviceReady,async(_req,res)=>{
    const u=principal(res);if(!u.vendorId)throw forbidden();
    const sales=(await pool.query('SELECT coalesce(sum(amount_paise),0)::text AS total,count(*)::text AS count FROM coupon_redemptions WHERE fest_id=$1 AND vendor_id=$2',[u.festId,u.vendorId])).rows[0];
    const items=(await pool.query('SELECT coupon_id,amount_paise,redeemed_at FROM coupon_redemptions WHERE fest_id=$1 AND vendor_id=$2 ORDER BY redeemed_at DESC,coupon_id LIMIT 100',[u.festId,u.vendorId])).rows;
    res.json({totalPaise:sales.total,count:sales.count,items});
  });
  return router;
}

