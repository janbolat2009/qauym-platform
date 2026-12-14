import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { googleAuthorizeUrl } from '@/server/auth/google';
import { getSession } from '@/server/auth/session';
import { env,googleConfigured } from '@/server/env';

export async function GET(req:NextRequest) {
  if(!googleConfigured())return Response.redirect(env.appUrl+'/login?error=not_configured',303);
  const link=req.nextUrl.searchParams.get('link')==='1';
  const session=link?await getSession():null;
  if(link&&session?.status!=='ok')return Response.redirect(env.appUrl+'/login',303);
  const state=randomBytes(24).toString('base64url');
  (await cookies()).set('kaum_google_oauth',JSON.stringify({state,session:session?.status==='ok'?session.sessionId:null}),{httpOnly:true,secure:env.appUrl.startsWith('https:'),sameSite:'lax',maxAge:600,path:'/api/auth/google'});
  return Response.redirect(googleAuthorizeUrl(state),303);
}
