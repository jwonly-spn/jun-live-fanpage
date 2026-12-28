// 시즌3 시험용 가상 PostgreSQL(PGLITE_ENTRY). 진짜 SQL 파일을 그대로 올린다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export async function realDb(){
  const {PGlite}=await import(pathToFileURL(process.env.PGLITE_ENTRY).href);
  const db=new PGlite();
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
  await db.exec(readFileSync(new URL('../supabase/migrations/20261228_kg_s3.sql',import.meta.url),'utf8'));
  await db.exec('set role anon');
  for(const t of ['room','wallet','user','meta','adjust'])await assert.rejects(db.query('select * from public.kg_s3_'+t),/permission denied/);
  await assert.rejects(db.query("select public.kg_s3_draw('먼치','[]',0,0)"),/permission denied/);
  await db.exec('set role service_role;');
  const one=async(q,params=[])=>(await db.query(q,params)).rows[0].val;
  const J=JSON.stringify;
  const store={
    s3Read:(...a)=>one('select public.kg_s3_read($1,$2,$3,$4) as val',a),
    s3Write:p=>one('select public.kg_s3_write($1) as val',[J(p)]),
    s3Board:(...a)=>one('select public.kg_s3_board($1,$2) as val',a),
    s3Due:async(...a)=>(await db.query('select public.kg_s3_due($1,$2) as val',a)).rows.map(r=>r.val),
    s3Claim:n=>one('select public.kg_s3_claim($1) as val',[n]),
    s3Admin:()=>one('select public.kg_s3_admin() as val'),
    s3SetBalls:(...a)=>one('select public.kg_s3_set_balls($1,$2,$3,$4,$5) as val',a),
    s3Draw:(w,r,n,e)=>one('select public.kg_s3_draw($1,$2,$3,$4) as val',[w,J(r),n,e]),
  };
  const rows=async(q,p)=>(await db.query(q,p)).rows;
  return {db,store,rows};
}
