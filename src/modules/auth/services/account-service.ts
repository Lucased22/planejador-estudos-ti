import type { AccountRepository, AuthCredentials } from '../types';
import { validateNewPassword } from './password-rules';

export const DELETE_CONFIRMATION = 'EXCLUIR';

export class AccountValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccountValidationError';
  }
}

export interface AccountService {
  requestPasswordReset(email: string, captchaToken?: string): Promise<void>;
  updatePassword(password: string, confirmation: string): Promise<void>;
  deleteAccount(credentials: AuthCredentials, confirmation: string): Promise<void>;
}

export function createAccountService(repository: AccountRepository): AccountService {
  return {
    async requestPasswordReset(email, captchaToken) {
      const value = email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        throw new AccountValidationError('Informe um endereço de e-mail válido.');
      }
      await repository.requestPasswordReset(value, captchaToken);
    },
    async updatePassword(password, confirmation) {
      const error = validateNewPassword(password);
      if (error) throw new AccountValidationError(error);
      if (password !== confirmation) throw new AccountValidationError('As senhas não conferem.');
      await repository.updatePassword(password);
    },
    async deleteAccount(credentials, confirmation) {
      if (!credentials.password) throw new AccountValidationError('Informe sua senha.');
      if (confirmation !== DELETE_CONFIRMATION) {
        throw new AccountValidationError(`Digite ${DELETE_CONFIRMATION} para confirmar.`);
      }
      await repository.deleteAccount(credentials);
    },
  };
}
