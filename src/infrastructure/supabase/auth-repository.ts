import type { SupabaseClient, User } from '@supabase/supabase-js';
import { PASSWORD_TOO_SHORT } from '@/modules/auth/services/password-rules';
import type {
  AccountRepository,
  AuthCredentials,
  AuthRepository,
  AuthUser,
  SignUpRepositoryResult,
} from '@/modules/auth/types';

function mapUser(user: User | null): AuthUser | null {
  if (!user || !user.email) {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
  };
}

interface AuthFailure {
  message: string;
  code?: string;
  status?: number;
}

const isRateLimited = (error: AuthFailure) =>
  error.status === 429 || /rate limit/i.test(error.message);

function translateAuthError({ message, code, status }: AuthFailure): string {
  const lower = message.toLowerCase();
  if (code === 'invalid_credentials' || lower.includes('invalid login credentials')) {
    return 'E-mail ou senha inválidos.';
  }
  if (code === 'email_not_confirmed') {
    return 'Confirme seu e-mail antes de entrar.';
  }
  if (code === 'captcha_failed' || lower.includes('captcha')) {
    return 'A verificação de segurança falhou. Tente novamente.';
  }
  if (isRateLimited({ message, status })) {
    return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
  }
  if (code === 'same_password') {
    return 'Escolha uma senha diferente da atual.';
  }
  if (lower.includes('password should be at least')) {
    return PASSWORD_TOO_SHORT;
  }
  if (code === 'weak_password') {
    return 'Escolha uma senha mais forte.';
  }
  if (code === 'email_address_invalid' || lower.includes('invalid email') || lower.includes('invalid format')) {
    return 'Informe um endereço de e-mail válido.';
  }
  return 'Não foi possível concluir a autenticação. Tente novamente.';
}

const alreadyRegistered = ({ message, code }: AuthFailure) =>
  code === 'user_already_exists' || code === 'email_exists' || /already registered/i.test(message);

export function createSupabaseAccountRepository(client: SupabaseClient): AccountRepository {
  return {
    async requestPasswordReset(email, captchaToken) {
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/nova-senha`,
        captchaToken,
      });
      // O limite por endereço só ocorre para contas existentes; a resposta continua neutra.
      if (!error || error.code === 'over_email_send_rate_limit') return;
      throw new Error(translateAuthError(error));
    },
    async updatePassword(password) {
      const { error } = await client.auth.updateUser({ password });
      if (error) throw new Error(translateAuthError(error));
      await client.auth.signOut({ scope: 'others' });
    },
    async deleteAccount({ email, password, captchaToken }) {
      const login = await client.auth.signInWithPassword({ email, password, options: { captchaToken } });
      if (login.error) {
        const wrong = login.error.code === 'invalid_credentials' || /invalid login/i.test(login.error.message);
        throw new Error(wrong ? 'Senha incorreta.' : translateAuthError(login.error));
      }
      const { error } = await client.rpc('delete_own_account');
      if (error) {
        throw new Error(error.code === 'PT403' ? error.message : 'Não foi possível excluir a conta. Tente novamente.');
      }
      await client.auth.signOut({ scope: 'local' });
    },
  };
}

export function createSupabaseAuthRepository(client: SupabaseClient): AuthRepository {
  return {
    async getCurrentUser() {
      const { data, error } = await client.auth.getSession();
      if (error) {
        throw new Error(translateAuthError(error));
      }
      return mapUser(data.session?.user ?? null);
    },

    async signUp({ email, password, captchaToken }: AuthCredentials): Promise<SignUpRepositoryResult> {
      const { data, error } = await client.auth.signUp({ email, password, options: { captchaToken } });
      // Mesma resposta de um cadastro novo, para não revelar quem tem conta.
      if (error && alreadyRegistered(error)) return { status: 'confirmation_required', email };
      if (error) {
        throw new Error(translateAuthError(error));
      }

      if (!data.session) {
        return {
          status: 'confirmation_required',
          email: data.user?.email ?? email,
        };
      }

      const mapped = mapUser(data.user);
      if (!mapped) {
        throw new Error('Conta criada, mas não foi possível iniciar a sessão automaticamente.');
      }
      return { status: 'authenticated', user: mapped };
    },

    async signIn({ email, password, captchaToken }: AuthCredentials) {
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password,
        options: { captchaToken },
      });
      if (error) {
        throw new Error(translateAuthError(error));
      }
      const mapped = mapUser(data.user);
      if (!mapped) {
        throw new Error('Não foi possível identificar o usuário autenticado.');
      }
      return mapped;
    },

    async signOut(scope = 'local') {
      const { error } = await client.auth.signOut({ scope });
      if (error) {
        throw new Error('Não foi possível sair da conta. Tente novamente.');
      }
    },

    onAuthStateChange(callback: (user: AuthUser | null) => void) {
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        callback(mapUser(session?.user ?? null));
      });
      return () => {
        data.subscription.unsubscribe();
      };
    },
  };
}
