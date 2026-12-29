import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import ProfileView from '@/modules/auth/views/ProfileView.vue';
import { useAuthStore } from '@/app/stores/useAuthStore';
import { VersionConflictError } from '@/modules/auth/services/auth-service';
import type { AuthUser, UserProfile } from '@/modules/auth/types';

const authenticatedUser: AuthUser = { id: 'user-1', email: 'estudante@exemplo.com' };
const loadedProfile: UserProfile = {
  userId: 'user-1',
  timezone: 'America/Sao_Paulo',
  version: 1,
  createdAt: '2026-12-22T00:00:00.000Z',
  updatedAt: '2026-12-22T00:00:00.000Z',
};

const getSessionWithProfile = vi.fn();
const onAuthStateChange = vi.fn();
const ensureProfile = vi.fn();
const updateTimezone = vi.fn();

vi.mock('@/infrastructure/supabase', () => ({
  getAuthService: () => ({
    getSessionWithProfile,
    onAuthStateChange,
    ensureProfile,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    updateTimezone,
  }),
}));

describe('ProfileView conflito de fuso (RNF04, RNF06)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    getSessionWithProfile.mockReset();
    onAuthStateChange.mockReset();
    ensureProfile.mockReset();
    updateTimezone.mockReset();
    onAuthStateChange.mockReturnValue(() => {});
    getSessionWithProfile.mockResolvedValue({
      user: authenticatedUser,
      profile: loadedProfile,
      profileError: null,
    });
  });

  it('mantém o fuso escolhido, informa o valor remoto e aceita a nova confirmação', async () => {
    updateTimezone
      .mockRejectedValueOnce(new VersionConflictError())
      .mockResolvedValueOnce({
        ...loadedProfile,
        timezone: 'America/Manaus',
        version: 3,
      });
    ensureProfile.mockResolvedValue({
      ...loadedProfile,
      timezone: 'America/Recife',
      version: 2,
    });

    const store = useAuthStore();
    await store.initialize();

    const wrapper = mount(ProfileView);
    await wrapper.get('#campo-fuso').setValue('America/Manaus');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect((wrapper.get('#campo-fuso').element as HTMLSelectElement).value).toBe('America/Manaus');
    expect(wrapper.get('[role="alert"]').text()).toContain('America/Recife');
    expect(wrapper.get('button[type="submit"]').text()).toContain('Confirmar e salvar');

    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(updateTimezone).toHaveBeenLastCalledWith('user-1', 'America/Manaus', 2);
    expect(wrapper.get('[role="status"]').text()).toContain('Fuso horário salvo com sucesso.');
    expect(store.profile?.timezone).toBe('America/Manaus');
  });
});
