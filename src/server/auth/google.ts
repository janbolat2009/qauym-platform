import 'server-only';
import { env } from '../env';
import { getDb } from '../db/client';
import { createSession } from './session';
import { forbidden, conflict } from '../errors';

const callback=()=>env.appUrl+'/api/auth/google/callback';
export function googleAuthorizeUrl(state:string) {
  return 'https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({client_id:env.google.clientId,redirect_uri:callback(),response_type:'code',scope:'openid email profile',state,prompt:'select_account'});
}
export async function completeGoogleLogin(code:string,linkUserId?:string) {
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({code,client_id:env.google.clientId,client_secret:env.google.clientSecret,redirect_uri:callback(),grant_type:'authorization_code'}),cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw forbidden();
  const token=await response.json() as {access_token?:string};
  if(!token.access_token)throw forbidden();
  const info=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+token.access_token},cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!info.ok)throw forbidden();
  const user=await info.json() as {sub?:string;email?:string;email_verified?:boolean;name?:string;picture?:string};
  if(!user.sub||!user.email||user.email_verified!==true)throw forbidden('Не подтверждён email Google');
  const db=await getDb();
  return db.tx(async q=>{
    const [existing]=await q.query('select * from profiles where google_sub=$1 or lower(email)=lower($2) order by (google_sub=$1) desc nulls last limit 1',[user.sub,user.email]);
    if(existing&&(existing.google_sub!==user.sub&&existing.id!==linkUserId||linkUserId&&existing.id!==linkUserId))throw conflict('Войдите в существующий профиль и привяжите Google в настройках');
    let profile=existing;
    if(linkUserId) {
      const [p]=await q.query('select * from profiles where id=$1 for update',[linkUserId]);
      if(!p||p.is_demo||(p.google_sub&&p.google_sub!==user.sub))throw forbidden();
      [profile]=await q.query('update profiles set google_sub=$2,email=coalesce(email,$3) where id=$1 returning *',[p.id,user.sub,user.email]);
    } else if(!profile) {
      [profile]=await q.query('insert into profiles(google_sub,email,display_name) values($1,$2,$3) returning *',[user.sub,user.email,(user.name||'Участник').slice(0,80)]);
    }
    if(profile.is_demo)throw forbidden();
    return {token:await createSession(q,profile.id,{membership:'member',provider:'google'}),next:linkUserId?'/app/settings':profile.onboarded_at?'/app':'/onboarding'};
  });
}
