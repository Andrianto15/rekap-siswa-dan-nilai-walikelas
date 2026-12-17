import { NextResponse } from 'next/server';
import { createAdminClient, createClient } from '@/lib/supabase/server';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_FULL_NAME_LENGTH = 120;
export async function GET() {
  try {
    const supabaseUser = await createClient();
    const {
      data: { user },
    } = await supabaseUser.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: currentProfile } = await supabaseUser
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .is('deleted_at', null)
      .single();

    if (currentProfile?.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const supabaseAdmin = await createAdminClient();
    const { data: profiles, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (profileError) {
      return NextResponse.json({ error: profileError.message }, { status: 400 });
    }

    // Paginate auth users so emails remain populated beyond 50 accounts.
    const userEmailMap = new Map<string, string>();
    const perPage = 1000;
    for (let page = 1; page <= 20; page += 1) {
      const { data: authData, error: authListError } = await supabaseAdmin.auth.admin.listUsers({
        page,
        perPage,
      });
      if (authListError) {
        return NextResponse.json({ error: authListError.message }, { status: 500 });
      }
      const batch = authData?.users || [];
      for (const u of batch) {
        if (u.email) userEmailMap.set(u.id, u.email);
      }
      if (batch.length < perPage) break;
    }

    const enrichedProfiles = (profiles || []).map((p) => ({
      ...p,
      email: userEmailMap.get(p.id) || '-',
    }));

    return NextResponse.json({ users: enrichedProfiles });
  } catch {
    return NextResponse.json(
      { error: 'Gagal memuat daftar pengguna.' },
      { status: 500 }
    );
  }
}

// POST: Create a new user with Auth & Profile
export async function POST(request: Request) {
  try {
    const supabaseUser = await createClient();
    const {
      data: { user },
    } = await supabaseUser.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: currentProfile } = await supabaseUser
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .is('deleted_at', null)
      .single();

    if (currentProfile?.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await request.json();
    const { email, password, full_name, role } = body;

    if (!email || !password || !full_name) {
      return NextResponse.json({ error: 'Email, password, and name are required' }, { status: 400 });
    }

    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      return NextResponse.json({ error: 'Format email tidak valid' }, { status: 400 });
    }

    if (
      typeof full_name !== 'string' ||
      full_name.trim().length === 0 ||
      full_name.trim().length > MAX_FULL_NAME_LENGTH
    ) {
      return NextResponse.json(
        { error: `Nama lengkap wajib diisi (maksimal ${MAX_FULL_NAME_LENGTH} karakter)` },
        { status: 400 }
      );
    }

    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json(
        { error: `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter` },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanFullName = full_name.trim();

    const resolvedRole = role ?? 'guru';
    if (resolvedRole !== 'admin' && resolvedRole !== 'guru') {
      return NextResponse.json({ error: 'Role tidak valid (harus admin atau guru)' }, { status: 400 });
    }

    const supabaseAdmin = await createAdminClient();

    // Create user in Supabase Auth
    const { data: newAuthUser, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: cleanEmail,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: cleanFullName,
        role: resolvedRole,
      },
    });

    if (authError || !newAuthUser.user) {
      return NextResponse.json({ error: authError?.message || 'Failed to create user' }, { status: 400 });
    }

    // Upsert into public.profiles
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .upsert({
        id: newAuthUser.user.id,
        full_name: cleanFullName,
        role: resolvedRole,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(newAuthUser.user.id);
      return NextResponse.json({ error: profileError.message }, { status: 400 });
    }

    return NextResponse.json({
      user: {
        ...profile,
        email: newAuthUser.user.email,
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Gagal membuat akun pengguna.' },
      { status: 500 }
    );
  }
}
