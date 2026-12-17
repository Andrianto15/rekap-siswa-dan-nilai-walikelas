/* eslint-disable @typescript-eslint/no-explicit-any */
import { PUT, DELETE } from '@/app/api/admin/users/[id]/route';
import { createAdminClient, createClient } from '@/lib/supabase/server';

jest.mock('@/lib/supabase/server');

const ADMIN_UUID = '00000000-0000-4000-8000-000000000001';
const TARGET_UUID = '00000000-0000-4000-8000-000000000002';

describe('API /api/admin/users/[id]', () => {
  let mockUserClient: any;
  let mockAdminClient: any;

  beforeEach(() => {
    jest.clearAllMocks();

    mockUserClient = {
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: ADMIN_UUID, email: 'admin@school.test' } },
        }),
      },
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            is: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: { role: 'admin' },
              }),
            }),
          }),
        }),
      }),
    };

    mockAdminClient = {
      from: jest.fn().mockReturnValue({
        update: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            is: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({
                  data: { id: TARGET_UUID, full_name: 'Updated Name', role: 'admin' },
                  error: null,
                }),
              }),
              error: null,
            }),
            error: null,
          }),
        }),
      }),
      auth: {
        admin: {
          updateUserById: jest.fn().mockResolvedValue({ data: {}, error: null }),
        },
      },
    };

    (createClient as jest.Mock).mockResolvedValue(mockUserClient);
    (createAdminClient as jest.Mock).mockResolvedValue(mockAdminClient);
  });

  describe('PUT handler', () => {
    it('should return 400 for invalid UUID id', async () => {
      const req = new Request('http://localhost/api/admin/users/not-a-uuid', {
        method: 'PUT',
        body: JSON.stringify({ full_name: 'Updated Name' }),
      });

      const response = await PUT(req, { params: Promise.resolve({ id: 'not-a-uuid' }) });
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toContain('ID pengguna tidak valid');
    });

    it('should update user auth credentials before profile and return user', async () => {
      const callOrder: string[] = [];
      mockAdminClient.auth.admin.updateUserById.mockImplementationOnce(async () => {
        callOrder.push('auth');
        return { data: {}, error: null };
      });
      const origFrom = mockAdminClient.from;
      mockAdminClient.from = jest.fn((table: string) => {
        callOrder.push(`profile:${table}`);
        return origFrom(table);
      });

      const req = new Request(`http://localhost/api/admin/users/${TARGET_UUID}`, {
        method: 'PUT',
        body: JSON.stringify({
          full_name: 'Updated Name',
          role: 'admin',
          password: 'NewPassword123!',
        }),
      });

      const params = Promise.resolve({ id: TARGET_UUID });
      const response = await PUT(req, { params });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(callOrder).toEqual(['auth', 'profile:profiles']);
      expect(json.user).toEqual(
        expect.objectContaining({
          id: TARGET_UUID,
          full_name: 'Updated Name',
          role: 'admin',
        })
      );
      expect(mockAdminClient.auth.admin.updateUserById).toHaveBeenCalledWith(
        TARGET_UUID,
        expect.objectContaining({
          password: 'NewPassword123!',
          user_metadata: { full_name: 'Updated Name', role: 'admin' },
        })
      );
    });

    it('should return 400 and leave profiles untouched when auth credential update fails', async () => {
      mockAdminClient.auth.admin.updateUserById.mockResolvedValueOnce({
        data: null,
        error: { message: 'Password too weak' },
      });

      const req = new Request(`http://localhost/api/admin/users/${TARGET_UUID}`, {
        method: 'PUT',
        body: JSON.stringify({
          full_name: 'Updated Name',
          password: 'ValidPassword123!',
        }),
      });

      const params = Promise.resolve({ id: TARGET_UUID });
      const response = await PUT(req, { params });
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe('Password too weak');
      expect(mockAdminClient.from).not.toHaveBeenCalled();
    });

    it('should return 400 when password is shorter than 8 characters or full_name is blank', async () => {
      const shortPassRes = await PUT(
        new Request(`http://localhost/api/admin/users/${TARGET_UUID}`, {
          method: 'PUT',
          body: JSON.stringify({ password: '123' }),
        }),
        { params: Promise.resolve({ id: TARGET_UUID }) }
      );
      expect(shortPassRes.status).toBe(400);

      const blankNameRes = await PUT(
        new Request(`http://localhost/api/admin/users/${TARGET_UUID}`, {
          method: 'PUT',
          body: JSON.stringify({ full_name: '   ' }),
        }),
        { params: Promise.resolve({ id: TARGET_UUID }) }
      );
      expect(blankNameRes.status).toBe(400);
    });

    it('should return 400 when role is invalid', async () => {
      const req = new Request(`http://localhost/api/admin/users/${TARGET_UUID}`, {
        method: 'PUT',
        body: JSON.stringify({
          role: 'owner',
        }),
      });

      const params = Promise.resolve({ id: TARGET_UUID });
      const response = await PUT(req, { params });
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toContain('Role tidak valid');
    });
  });

  describe('DELETE handler', () => {
    it('should check admin role before self-delete check (returns 403 for non-admin)', async () => {
      mockUserClient.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            is: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: { role: 'guru' } }),
            }),
          }),
        }),
      });

      const req = new Request(`http://localhost/api/admin/users/${ADMIN_UUID}`, {
        method: 'DELETE',
      });
      const response = await DELETE(req, { params: Promise.resolve({ id: ADMIN_UUID }) });
      expect(response.status).toBe(403);
    });

    it('should prevent admin from deleting own account', async () => {
      const req = new Request(`http://localhost/api/admin/users/${ADMIN_UUID}`, {
        method: 'DELETE',
      });

      const params = Promise.resolve({ id: ADMIN_UUID });
      const response = await DELETE(req, { params });
      const json = await response.json();

      expect(response.status).toBe(400);
      expect(json.error).toBe('Tidak dapat menghapus akun Anda sendiri');
    });

    it('should successfully soft-delete target user profile and ban auth user', async () => {
      const req = new Request(`http://localhost/api/admin/users/${TARGET_UUID}`, {
        method: 'DELETE',
      });

      const params = Promise.resolve({ id: TARGET_UUID });
      const response = await DELETE(req, { params });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(mockAdminClient.from).toHaveBeenCalledWith('profiles');
      expect(mockAdminClient.from().update).toHaveBeenCalledWith(
        expect.objectContaining({
          deleted_at: expect.any(String),
        })
      );
      expect(mockAdminClient.auth.admin.updateUserById).toHaveBeenCalledWith(TARGET_UUID, {
        ban_duration: '876000h',
      });
    });

    it('should rollback soft-delete and return generic message if auth user ban fails', async () => {
      mockAdminClient.auth.admin.updateUserById.mockResolvedValueOnce({
        data: null,
        error: { message: 'SENSITIVE_BAN_ERROR' },
      });

      const req = new Request(`http://localhost/api/admin/users/${TARGET_UUID}`, {
        method: 'DELETE',
      });

      const params = Promise.resolve({ id: TARGET_UUID });
      const response = await DELETE(req, { params });
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.error).toBe('Gagal menonaktifkan akun auth pengguna');
      expect(json.error).not.toContain('SENSITIVE_BAN_ERROR');
      expect(mockAdminClient.from().update).toHaveBeenCalledWith(
        expect.objectContaining({
          deleted_at: null,
        })
      );
    });
  });
});
