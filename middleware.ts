import { NextRequest, NextResponse } from 'next/server';

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const uid = req.cookies.get('uid')?.value;

  if (pathname.startsWith('/table') && !uid) {
    return NextResponse.redirect(new URL('/auth/login', req.url));
  }



  return NextResponse.next();
}

export const config = {
  matcher: ['/table/:path*', '/auth/login', '/auth/register'],
};