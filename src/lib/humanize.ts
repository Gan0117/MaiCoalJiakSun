/**
 * Turns internal codes such as INSUFFICIENT_EVIDENCE or SOURCE_CHECKED_PARTIAL
 * into words a user can read ("Insufficient evidence"). Strings that are not
 * all-caps codes are returned unchanged.
 */
const WORDS: Record<string, string> = {
  INSUFFICIENT_EVIDENCE: 'Needs evidence',
  SOURCE_CHECKED_PARTIAL: 'Partly checked',
  SOURCE_CHECKED: 'Source checked',
  SIMULATED_INSTALLED: 'Simulated system',
  NOT_APPLICABLE: 'Not applicable',
  NOT_AVAILABLE: 'Not available',
  COMPLETED_DEMO: 'Completed',
  APPROVED_DEMO: 'Approved',
  DECLINED_DEMO: 'Declined',
  ACCEPTED_DEMO: 'Accepted',
  ISSUED_DEMO: 'Issued',
  ACTIVE_DEMO: 'Active',
  REVOKED_DEMO: 'Revoked',
  READY_FOR_SUBMISSION: 'Ready to submit',
  POLICY_ADMIN: 'Policy admin',
  REGIONAL: 'IRDA analyst',
  PROVIDER: 'EPC provider',
};

/** Single-word status codes that are safe to sentence-case (acronyms like ATAP stay as they are). */
const STATUS_WORDS = new Set([
  'BUSINESS', 'APPROVER', 'DEVELOPER', 'LANDLORD', 'FINANCE', 'BLOCKING', 'REVIEW', 'INFO', 'PENDING', 'BLOCKED',
  'CONDITIONAL', 'ELIGIBLE', 'INELIGIBLE', 'SUPPORTED', 'PASS', 'FAIL', 'OPEN', 'RESOLVED', 'SNOOZED', 'DRAFT',
  'PUBLISHED', 'APPROVED', 'DECLINED', 'COMPLETED', 'RUNNING', 'FAILED', 'SUCCEEDED', 'OWNED', 'RENTED', 'GRANTED',
  'REVOKED', 'UNKNOWN', 'PROCUREMENT', 'BASELINE', 'SENSITIVITY', 'EXISTING', 'FUTURE', 'CASH', 'LOAN', 'NONE', 'ACTIVE', 'INACTIVE', 'VERIFIED', 'ESTIMATED', 'ASSUMED', 'MISSING', 'UNDERWAY', 'PLANNED',
]);

export function humanize(code: string | null | undefined): string {
  if (!code) return '';
  if (WORDS[code]) return WORDS[code];
  if (!/^[A-Z0-9_]+$/.test(code)) return code;
  if (!code.includes('_') && !STATUS_WORDS.has(code)) return code;
  const words = code.toLowerCase().split('_').filter(Boolean).join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** camelCase or snake_case field keys → "Sentence case words". */
export function humanizeKey(key: string): string {
  if (/^[A-Z0-9_]+$/.test(key)) return humanize(key);
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase().trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
