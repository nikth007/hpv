import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api-error';
import { login, setSession } from '@/lib/auth';
import { loginSchema } from '@/lib/validators';
import { auditLog } from '@/lib/audit';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    // A malformed login is answered exactly like a wrong one: never tell a caller
    // which half of the credential pair failed, or that it failed validation.
    const parsed = loginSchema.safeParse(body);
    const user = parsed.success ? await login(parsed.data.username, parsed.data.password) : null;
    if (!user) return NextResponse.json({ error: 'Invalid username or password' }, { status: 401 });
    await setSession(user);
    await auditLog(user, 'LOGIN', 'user', user.id, { username: user.username, role: user.role });
    return NextResponse.json({ user });
  } catch (error) {
    return errorResponse(error, 'auth/login');
  }
}
