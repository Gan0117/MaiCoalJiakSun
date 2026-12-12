import type { ServiceError } from '@/contracts/domain';

let counter = 0;

/** Deterministic, non-sensitive request IDs (NFR-033). */
export function nextRequestId(prefix = 'REQ'): string {
  counter += 1;
  return `${prefix}-${String(counter).padStart(5, '0')}`;
}

export class ServiceFailure extends Error implements ServiceError {
  code: string;
  retryable: boolean;
  requestId: string;
  fieldErrors?: Record<string, string>;

  constructor(err: Omit<ServiceError, 'requestId'> & { requestId?: string }) {
    super(err.message);
    this.name = 'ServiceFailure';
    this.code = err.code;
    this.retryable = err.retryable;
    this.fieldErrors = err.fieldErrors;
    this.requestId = err.requestId ?? nextRequestId('ERR');
  }
}

export function isServiceFailure(e: unknown): e is ServiceFailure {
  return e instanceof ServiceFailure;
}

export function toServiceError(e: unknown): ServiceError {
  if (isServiceFailure(e)) {
    return { code: e.code, message: e.message, retryable: e.retryable, requestId: e.requestId, fieldErrors: e.fieldErrors };
  }
  if (e instanceof DOMException && e.name === 'AbortError') {
    return { code: 'CANCELLED', message: 'Request cancelled.', retryable: true, requestId: nextRequestId('ERR') };
  }
  return { code: 'UNEXPECTED', message: 'Something went wrong. Try again.', retryable: true, requestId: nextRequestId('ERR') };
}
