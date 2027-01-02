import type { DataExport, ExportRepository } from '../types';
import { MAX_EXPORT_BYTES, parseExport } from './export-rules';

export class InvalidExportError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'InvalidExportError';
  }
}

export interface ExportService {
  exportData(): Promise<string>;
  parse(text: string): DataExport;
  restore(restoreId: string, data: DataExport): Promise<void>;
}

export function createExportService(repository: ExportRepository): ExportService {
  return {
    exportData: async () => {
      const data = await repository.load();
      const pretty = JSON.stringify(data, null, 2);
      // Mantém o arquivo dentro do limite aceito pela restauração.
      return new Blob([pretty]).size <= MAX_EXPORT_BYTES ? pretty : JSON.stringify(data);
    },
    parse: (text) => {
      const result = parseExport(text);
      if (!result.valid) throw new InvalidExportError(result.errors);
      return result.data;
    },
    restore: (restoreId, data) => repository.restore(restoreId, data.plans),
  };
}
