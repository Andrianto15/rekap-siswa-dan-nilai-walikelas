import { NextResponse } from 'next/server';
import { createAdminClient, createClient } from '@/lib/supabase/server';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_PASSWORD_LENGTH = 8;
const MAX_FULL_NAME_LENGTH = 120;

// PATCH/PUT: Update user profile and auth metadata
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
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

    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: 'ID pengguna tidak valid' }, { status: 400 });
    }

    const body = await request.json();
    const { full_name, role, password } = body;

    if (role !== undefined && role !== 'admin' && role !== 'guru') {
      return NextResponse.json({ error: 'Role tidak valid (harus admin atau guru)' }, { status: 400 });
    }

    let cleanFullName: string | undefined;
    if (full_name !== undefined) {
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
      cleanFullName = full_name.trim();
    }

    let cleanPassword: string | undefined;
    if (password !== undefined && String(password).trim() !== '') {
      if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
        return NextResponse.json(
          { error: `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter` },
          { status: 400 }
        );
      }
      cleanPassword = password;
    }

    const supabaseAdmin = await createAdminClient();

    // Update Auth credentials/metadata BEFORE updating public.profiles so auth failures leave profiles untouched.
    const authUpdatePayload: { user_metadata?: Record<string, unknown>; password?: string } = {};
    if (cleanFullName || role) {
      authUpdatePayload.user_metadata = {
        ...(cleanFullName ? { full_name: cleanFullName } : {}),
        ...(role ? { role } : {}),
      };
    }
    if (cleanPassword) {
      authUpdatePayload.password = cleanPassword;
    }

    if (Object.keys(authUpdatePayload).length > 0) {
      const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(id, authUpdatePayload);
      if (authError) {
        return NextResponse.json(
          { error: authError.message || 'Gagal memperbarui kredensial auth pengguna' },
          { status: 400 }
        );
      }
    }

    const updateData: { full_name?: string; role?: 'admin' | 'guru'; updated_at: string } = {
      updated_at: new Date().toISOString(),
    };
    if (cleanFullName) updateData.full_name = cleanFullName;
    if (role) updateData.role = role;

    const { data: updatedProfile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .update(updateData)
      .eq('id', id)
      .is('deleted_at', null)
      .select()
      .single();

    if (profileError) {
      return NextResponse.json({ error: profileError.message }, { status: 400 });
    }

    return NextResponse.json({ user: updatedProfile });
  } catch {
    return NextResponse.json(
      { error: 'Gagal memperbarui data pengguna.' },
      { status: 500 }
    );
  }
}

// DELETE: Soft delete user profile
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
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

    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: 'ID pengguna tidak valid' }, { status: 400 });
    }

    // Prevent admin from deleting themselves
    if (user.id === id) {
      return NextResponse.json({ error: 'Tidak dapat menghapus akun Anda sendiri' }, { status: 400 });
    }

    const supabaseAdmin = await createAdminClient();

    // Soft delete active profile
    const nowIso = new Date().toISOString();
    const { error: deleteError } = await supabaseAdmin
      .from('profiles')
      .update({
        deleted_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', id)
      .is('deleted_at', null);

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 400 });
    }

    // Ban the auth user so deleted users/admins cannot sign in or reuse existing sessions.
    const { error: banError } = await supabaseAdmin.auth.admin.updateUserById(id, {
      ban_duration: '876000h',
    });

    if (banError) {
      await supabaseAdmin
        .from('profiles')
        .update({
          deleted_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);

      return NextResponse.json(
        { error: 'Gagal menonaktifkan akun auth pengguna' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, message: 'User berhasil dihapus' });
  } catch {
    return NextResponse.json(
      { error: 'Gagal menghapus akun pengguna.' },
      { status: 500 }
    );
  }
}
