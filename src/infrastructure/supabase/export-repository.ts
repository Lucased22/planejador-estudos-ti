import { failure, isRuleError } from './rule-error';
import type { SupabaseClient } from '@supabase/supabase-js';
import { InvalidExportError } from '@/modules/plans/services/export-service';
import type { DataExport, ExportRepository } from '@/modules/plans/types';

export function createSupabaseExportRepository(client: SupabaseClient): ExportRepository {
  return {
    async load() {
      const { data, error } = await client.rpc('export_user_data');
      if (error) throw failure(error, 'Não foi possível exportar os dados.');
      return data as DataExport;
    },
    async restore(restoreId, plans) {
      const { error } = await client.rpc('restore_user_data', {
        p_restore_id: restoreId,
        p_plans: plans,
      });
      if (!error) return;
      if (isRuleError(error)) throw new InvalidExportError([error.message, 'Nada foi gravado.']);
      // Classes 22 e 23 do PostgreSQL: dado ou restrição inválidos.
      if (/^2[23]/.test(error.code ?? '')) {
        throw new InvalidExportError(['O banco recusou os dados desta Exportação. Nada foi gravado.']);
      }
      throw new Error('Não foi possível restaurar a Exportação.');
    },
  };
}
