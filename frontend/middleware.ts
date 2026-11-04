import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

// Public paths — accessible without login
const PUBLIC_PATHS = [
  '/',
  '/login',
  '/register',
  '/sitemap.xml',
  '/robots.txt',
]

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const token = request.cookies.get('kivviq_token')?.value

  const isPublicPath = PUBLIC_PATHS.includes(pathname)

  // Not logged in + trying to access protected path
  if (!token && !isPublicPath) {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('from', pathname)
    return NextResponse.redirect(loginUrl)
  }

  // Logged in + trying to access login/register
  if (token && (pathname === '/login' || pathname === '/register')) {
    return NextResponse.redirect(new URL('/runs', request.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|.*\\.png$).*)',
  ],
}