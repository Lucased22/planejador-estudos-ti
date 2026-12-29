import type { SupabaseClient, User } from '@supabase/supabase-js';
import type {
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

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'E-mail ou senha inválidos.';
  }
  if (lower.includes('user already registered')) {
    return 'Já existe uma conta cadastrada com este e-mail.';
  }
  if (lower.includes('password should be at least')) {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (lower.includes('invalid email')) {
    return 'Informe um endereço de e-mail válido.';
  }
  return 'Não foi possível concluir a autenticação. Tente novamente.';
}

export function createSupabaseAuthRepository(client: SupabaseClient): AuthRepository {
  return {
    async getCurrentUser() {
      const { data, error } = await client.auth.getSession();
      if (error) {
        throw new Error(translateAuthError(error.message));
      }
      return mapUser(data.session?.user ?? null);
    },

    async signUp({ email, password }: AuthCredentials): Promise<SignUpRepositoryResult> {
      const { data, error } = await client.auth.signUp({ email, password });
      if (error) {
        throw new Error(translateAuthError(error.message));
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

    async signIn({ email, password }: AuthCredentials) {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) {
        throw new Error(translateAuthError(error.message));
      }
      const mapped = mapUser(data.user);
      if (!mapped) {
        throw new Error('Não foi possível identificar o usuário autenticado.');
      }
      return mapped;
    },

    async signOut() {
      const { error } = await client.auth.signOut({ scope: 'local' });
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
