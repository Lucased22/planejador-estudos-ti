import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProfileRepository, UserProfile } from '@/modules/auth/types';
import { VersionConflictError } from '@/modules/auth/services/auth-service';

interface UserProfileRow {
  user_id: string;
  timezone: string;
  version: number;
  created_at: string;
  updated_at: string;
}

function mapProfile(row: UserProfileRow): UserProfile {
  return {
    userId: row.user_id,
    timezone: row.timezone,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createSupabaseProfileRepository(client: SupabaseClient): ProfileRepository {
  return {
    async getByUserId(userId: string) {
      const { data, error } = await client
        .from('user_profiles')
        .select('user_id, timezone, version, created_at, updated_at')
        .eq('user_id', userId)
        .maybeSingle<UserProfileRow>();

      if (error) {
        throw new Error('Não foi possível carregar o perfil do usuário.');
      }

      return data ? mapProfile(data) : null;
    },

    async create(userId: string, timezone: string) {
      const { data, error } = await client
        .from('user_profiles')
        .upsert(
          { user_id: userId, timezone },
          { onConflict: 'user_id', ignoreDuplicates: true },
        )
        .select('user_id, timezone, version, created_at, updated_at')
        .maybeSingle<UserProfileRow>();

      if (error) {
        throw new Error('Não foi possível criar o perfil do usuário.');
      }

      if (data) {
        return mapProfile(data);
      }

      const existing = await this.getByUserId(userId);
      if (!existing) {
        throw new Error('Não foi possível recuperar o perfil após a criação.');
      }
      return existing;
    },

    async updateTimezone(userId: string, timezone: string, expectedVersion: number) {
      const { data, error } = await client
        .from('user_profiles')
        .update({ timezone })
        .eq('user_id', userId)
        .eq('version', expectedVersion)
        .select('user_id, timezone, version, created_at, updated_at')
        .maybeSingle<UserProfileRow>();

      if (error) {
        throw new Error('Não foi possível salvar o fuso horário.');
      }

      if (!data) {
        throw new VersionConflictError();
      }

      return mapProfile(data);
    },
  };
}
