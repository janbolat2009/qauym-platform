import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { completeGoogleLogin } from '@/server/auth/google';
import { getSession,setSessionCookie } from '@/server/auth/session';
import { env } from '@/server/env';

export async function GET(req:NextRequest) {
  const store=await cookies();
  const raw=store.get('kaum_google_oauth')?.value;
  store.delete({name:'kaum_google_oauth',path:'/api/auth/google'});
  try {
    const expected=JSON.parse(raw||'null') as {state:string;session:string|null}|null;
    const code=req.nextUrl.searchParams.get('code');
    if(!expected||!code||expected.state!==req.nextUrl.searchParams.get('state'))return Response.redirect(env.appUrl+'/login?error=state',303);
    const session=expected.session?await getSession():null;
    if(expected.session&&(session?.status!=='ok'||session.sessionId!==expected.session))return Response.redirect(env.appUrl+'/login?error=state',303);
    const result=await completeGoogleLogin(code,session?.status==='ok'?session.userId:undefined);
    await setSessionCookie(result.token);
    return Response.redirect(env.appUrl+result.next,303);
  }catch{return Response.redirect(env.appUrl+'/login?error=provider',303)}
}
