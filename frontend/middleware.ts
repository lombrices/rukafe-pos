import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  const token = request.cookies.get('rukafe_session')?.value;
  let validSession = false;
  if (token) {
    try {
      const response = await fetch(`${process.env.API_INTERNAL_URL ?? 'http://localhost:3001'}/api/v1/auth/me`, {
        headers: { cookie: `rukafe_session=${token}` }, cache: 'no-store',
      });
      validSession = response.ok;
    } catch { validSession = false; }
  }
  if (!validSession && request.nextUrl.pathname !== '/login') {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  if (validSession && request.nextUrl.pathname === '/login') {
    return NextResponse.redirect(new URL('/vender', request.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ['/vender', '/ventas', '/carta', '/inventario', '/dashboard', '/login'] };
