export const MIN_PASSWORD_LENGTH = 10;
export const PASSWORD_TOO_SHORT = `A senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`;

export const validateNewPassword = (password: string): string | null =>
  [...password].length < MIN_PASSWORD_LENGTH ? PASSWORD_TOO_SHORT : null;
