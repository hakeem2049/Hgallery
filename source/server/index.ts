import {mutate} from './core.ts';
import {cairoMidnight} from './session-expiry.ts';
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,apikey,x-hakim-session','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Cache-Control':'no-store'};
const env=(k:string)=>Deno.env.get(k)||'';
const publicKeys=()=>{try{return Object.values(JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS')))}catch{return []}};
const secret=()=>{try{const keys=JSON.parse(env('SUPABASE_SECRET_KEYS'));return keys.default||Object.values(keys)[0]||env('SUPABASE_SERVICE_ROLE_KEY')}catch{return env('SUPABASE_SERVICE_ROLE_KEY')}};
function response(data:any,status=200){return Response.json(data,{status,headers:CORS});}
function fail(message:string,status=400):never{throw Object.assign(new Error(message),{status})}
async function db(path:string,method='GET',body?:any){const key=secret();const headers:any={apikey:key,'Content-Type':'application/json',Prefer:'return=representation'};if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key;const r=await fetch(env('SUPABASE_URL')+'/rest/v1/'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});const text=await r.text();let data:any;try{data=text?JSON.parse(text):null}catch{data=null}if(!r.ok){console.error('Database request failed',r.status,data?.code);fail(data?.code==='23505'?'اسم المستخدم موجود بالفعل':'تعذر الاتصال بقاعدة البيانات',503)}return data;}
const rpc=(name:string,args:any)=>db('rpc/'+name,'POST',args);
const hex=(a:ArrayBuffer)=>Array.from(new Uint8Array(a)).map(x=>x.toString(16).padStart(2,'0')).join('');
const token=()=>hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
async function digest(s:string){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))}
async function hashPassword(p:string,salt:string){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(p),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:new TextEncoder().encode(salt)},k,256))}
function same(a:string,b:string){let d=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)d|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return d===0}
function username(v:any){const x=String(v||'').trim().toLowerCase();if(!/^[a-z0-9_.-]{3,40}$/.test(x))fail('اسم المستخدم من ٣ إلى ٤٠ حرف إنجليزي أو رقم');return x}
function password(v:any){const x=String(v||'');if(x.length<10||x.length>128)fail('كلمة المرور من ١٠ إلى ١٢٨ حرفًا');return x}
function name(v:any){const x=String(v||'').trim();if(!x||x.length>100)fail('اكتب اسم الموظف');return x}
async function audit(actor:string,action:string,subject:string){await db('hakim_auth_audit','POST',{id:crypto.randomUUID(),actor,action,subject})}
async function session(req:Request){const t=req.headers.get('x-hakim-session');if(!t||t.length!==64)return null;const rows=await db('hakim_sessions?token_hash=eq.'+await digest(t)+'&expires_at=gt.'+encodeURIComponent(new Date().toISOString())+'&select=staff_id,expires_at');if(!rows.length)return null;const staff=await db('hakim_staff?id=eq.'+rows[0].staff_id+'&active=eq.true&select=id,name,username,role,is_owner');return staff[0]?{...staff[0],isOwner:staff[0].is_owner,sessionExpiresAt:rows[0].expires_at}:null}
async function issue(u:any){const t=token(),expiresAt=cairoMidnight();await db('hakim_sessions','POST',{token_hash:await digest(t),staff_id:u.id,expires_at:expiresAt});return {ok:true,token:t,expiresAt}}
export async function handle(req:Request){if(req.method==='OPTIONS')return new Response('ok',{headers:CORS});try{
 if(![...publicKeys(),env('SUPABASE_ANON_KEY')].filter(Boolean).includes(req.headers.get('apikey')||''))fail('مفتاح اتصال المشروع غير صحيح',401);
 const path=new URL(req.url).pathname.split('/').pop();if(path==='health'){await db('hakim_ledger?id=eq.1&select=id');return response({ok:true})}
 if(!['GET','POST'].includes(req.method))fail('طلب غير مسموح',405);const actor=await session(req);
 if(path==='auth'&&req.method==='GET'){const staff=await db('hakim_staff?select=id&limit=1');return response({needsSetup:!staff.length,canSetup:true,actor,users:actor?.role==='admin'?(await db('hakim_staff?select=id,username,name,role,active,is_owner,created_at&order=created_at')).map((u:any)=>({...u,isOwner:u.is_owner})):[],audit:actor?.role==='admin'?await db('hakim_auth_audit?order=at.desc&limit=50'):[]})}

 if(path==='guide'&&req.method==='GET'){
  if(!actor)fail('سجل الدخول',401);
  const rows=await db('hakim_guide?select=id,parent_id,title,kind,body,image_data,position,updated_at,updated_by&order=position.asc');
  return response({items:rows,canEdit:actor.role==='admin'});
 }
 if(path==='guide'&&req.method==='POST'){
  if(!actor)fail('سجل الدخول',401);
  if(actor.role!=='admin')fail('للمسؤول فقط',403);
  const b=await req.json();const title=String(b.title||'').trim(),body=String(b.body||'');
  if(b.action==='delete'){
   if(!/^[0-9a-f-]{36}$/i.test(String(b.id)))fail('معرف غير صحيح');
   await db('hakim_guide?id=eq.'+b.id,'DELETE');await audit(actor.name,'حذف بند دليل العمل',b.id);return response({ok:true});
  }
  if(!title||title.length>160||body.length>100000)fail('راجع عنوان ومحتوى البند');
  if(!['section','article','prompt','rule'].includes(b.kind))fail('نوع غير صحيح');
  const image=b.image_data==null?null:String(b.image_data);
  if(image&&(image.length>160000||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image)))fail('الصورة كبيرة أو غير مدعومة');
  const row={title,body,kind:b.kind,parent_id:b.parent_id||null,position:Math.max(0,Math.min(100000,Number(b.position)||0)),image_data:image,updated_at:new Date().toISOString(),updated_by:actor.name};
  if(row.parent_id&&!/^[0-9a-f-]{36}$/i.test(row.parent_id))fail('قسم غير صحيح');
  if(b.action==='create'){await db('hakim_guide','POST',row);}
  else if(b.action==='update'){
   if(!/^[0-9a-f-]{36}$/i.test(String(b.id)))fail('معرف غير صحيح');
   if(row.parent_id===b.id)fail('لا يمكن وضع القسم داخل نفسه');
   await db('hakim_guide?id=eq.'+b.id,'PATCH',row);
  }else fail('إجراء غير صحيح');
  await audit(actor.name,b.action==='create'?'إضافة بند دليل العمل':'تعديل بند دليل العمل',title);
  return response({ok:true});
 }

 if(path==='ledger'&&req.method==='GET'){if(!actor)fail('سجل الدخول باسم المستخدم وكلمة المرور',401);const r=(await db('hakim_ledger?id=eq.1'))[0];const s=r.payload;return response({state:{...s,owner:undefined,orders:s.orders||[],users:[],audit:actor.role==='admin'?s.audit:[]},revision:r.revision,role:actor.role,user:actor.name,username:actor.username})}
 if(req.method!=='POST')fail('الصفحة غير موجودة',404);if(Number(req.headers.get('content-length')||0)>10*1024*1024)fail('الملف أكبر من الحد المسموح');const b=await req.json();
 if(path==='auth'){
  if(b.action==='login'){const uname=String(b.username||'').trim().toLowerCase().slice(0,40),pwd=String(b.password||'');if(pwd.length>128)fail('بيانات الدخول غير صحيحة',401);const key=await digest('login:'+uname);if(await rpc('hakim_attempt',{p_key:key})>10)fail('محاولات كثيرة؛ حاول بعد ١٥ دقيقة',429);const u=(await db('hakim_staff?username=eq.'+encodeURIComponent(uname)))[0];const hash=await hashPassword(pwd,u?.salt||'invalid-account-dummy');if(!u||!u.active||!same(hash,u.password_hash))fail('اليوزر أو كلمة المرور غير صحيحة',401);await db('hakim_attempts?key=eq.'+key,'DELETE');await db('hakim_sessions?expires_at=lt.'+encodeURIComponent(new Date().toISOString()),'DELETE');await audit(u.name,'تسجيل دخول',u.username);return response(await issue(u));}
  if(b.action==='setup'){const attempts=await rpc('hakim_attempt',{p_key:await digest('setup')});if(attempts>10)fail('محاولات كثيرة؛ حاول بعد ١٥ دقيقة',429);const uname=username(b.username),display=name(b.name),pwd=password(b.password),salt=token(),hash=await hashPassword(pwd,salt),recovery=token(),id=crypto.randomUUID();const ok=await rpc('hakim_setup',{p_code_hash:await digest(String(b.setupCode||'').trim()),p_id:id,p_username:uname,p_name:display,p_hash:hash,p_salt:salt,p_recovery:await digest(recovery)});if(!ok)fail('كود التهيئة غير صحيح أو تم إنشاء حساب المسؤول بالفعل',403);await audit(display,'إعداد حساب المسؤول',uname);return response({...await issue({id}),recoveryCode:recovery});}
  if(b.action==='recover'){if(await rpc('hakim_attempt',{p_key:await digest('recovery')})>10)fail('محاولات كثيرة؛ حاول بعد ١٥ دقيقة',429);const pwd=password(b.password);const u=(await db('hakim_staff?is_owner=eq.true'))[0];if(!u||!same(await digest(String(b.recoveryCode||'').trim()),u.recovery_hash||''))fail('كود الاستعادة غير صحيح',403);const salt=token();await rpc('hakim_staff_update',{p_id:u.id,p_name:u.name,p_role:'admin',p_active:true,p_hash:await hashPassword(pwd,salt),p_salt:salt});await audit(u.name,'استعادة كلمة مرور المسؤول',u.username);return response({ok:true,username:u.username});}
  if(!actor)fail('سجل الدخول',401);
  if(b.action==='logout'){await db('hakim_sessions?token_hash=eq.'+await digest(req.headers.get('x-hakim-session')||''),'DELETE');await audit(actor.name,'تسجيل خروج',actor.username);return response({ok:true})}
  if(actor.role!=='admin')fail('للمسؤول فقط',403);
  if(b.action==='create'){const uname=username(b.username),display=name(b.name),pwd=password(b.password);if(!['admin','cashier'].includes(b.role))fail('اختر الصلاحية');const salt=token();await db('hakim_staff','POST',{id:crypto.randomUUID(),username:uname,name:display,password_hash:await hashPassword(pwd,salt),salt,role:b.role});await audit(actor.name,'إنشاء حساب',display+' (@'+uname+')');return response({ok:true});}
  if(b.action==='update'){const target=(await db('hakim_staff?id=eq.'+encodeURIComponent(b.id)))[0];if(!target)fail('الحساب غير موجود');if(!['admin','cashier'].includes(b.role))fail('اختر الصلاحية');const active=b.active===true;if((target.is_owner||target.id===actor.id)&&(!active||b.role!=='admin'))fail('لا يمكن تعطيل حساب المالك أو إلغاء صلاحيتك');const salt=b.password?token():null;await rpc('hakim_staff_update',{p_id:target.id,p_name:name(b.name),p_role:b.role,p_active:active,p_hash:salt?await hashPassword(password(b.password),salt):null,p_salt:salt});await audit(actor.name,'تعديل حساب وإلغاء جلساته',target.username);return response({ok:true})}
  fail('طلب غير معروف');
 }
 if(path==='ledger'){if(!actor)fail('سجل الدخول',401);const r=(await db('hakim_ledger?id=eq.1'))[0];if(b.revision!==r.revision)fail('تم تحديث الحسابات؛ اضغط تحديث وحاول مجددًا',409);let s;try{s=mutate(structuredClone(r.payload),b,actor)}catch(e:any){fail(e.message,e.status||400)};const committed=await rpc('hakim_commit',{p_payload:s,p_revision:r.revision});if(!committed)fail('تعارض تحديث؛ اضغط تحديث وحاول مجددًا',409);return response({ok:true})}
 fail('الصفحة غير موجودة',404);
 }catch(e:any){return response({error:e.status?e.message:'تعذر إتمام الطلب؛ تحقق من الاتصال وحاول مرة أخرى'},e.status||500)}}
Deno.serve(handle);
