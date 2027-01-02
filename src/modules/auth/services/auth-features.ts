// A recuperação só é oferecida onde há SMTP configurado.
export const passwordRecoveryEnabled = () => import.meta.env.VITE_PASSWORD_RECOVERY === 'true';

export const captchaSiteKey = () => import.meta.env.VITE_TURNSTILE_SITE_KEY || '';
