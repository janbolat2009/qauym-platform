export type AppErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION'
  | 'CONFLICT'
  | 'LIMIT'
  | 'CLOSED'
  | 'RATE_LIMITED';

/** Errors with a safe, user-facing Russian message. Never put secrets in `message`. */
export class AppError extends Error {
  constructor(public code: AppErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
  }
}

export const forbidden = (m = 'Недостаточно прав для этого действия') => new AppError('FORBIDDEN', m);
export const notFound = (m = 'Не найдено') => new AppError('NOT_FOUND', m);
export const invalid = (m: string) => new AppError('VALIDATION', m);
export const conflict = (m: string) => new AppError('CONFLICT', m);

export function isUniqueViolation(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === '23505';
}
