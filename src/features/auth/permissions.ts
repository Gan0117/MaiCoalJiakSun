/**
 * Package 04 Role Permission Helpers (§2 role matrix, NFR-021):
 * - REGIONAL: aggregate-only brief & reports; blocked from project business workspaces.
 * - BUSINESS / DEVELOPER: permitted to access project workspaces and edit project drafts/inputs.
 * - APPROVER: permitted to access workspaces and record internal review/approval decisions,
 *   while project-mutating actions remain read-only.
 * - LANDLORD / PROVIDER / FINANCE: external stakeholders primarily operate via /shared/:shareId.
 */
import type { Role } from '@/contracts/domain';

export function canAccessBusinessWorkspace(role: Role): boolean {
  return role !== 'REGIONAL';
}

export function canMutateProject(role: Role): boolean {
  return role === 'BUSINESS' || role === 'DEVELOPER';
}

export function canApproveInternal(role: Role): boolean {
  return role === 'APPROVER' || role === 'BUSINESS';
}

export function roleReadOnlyNotice(role: Role): string {
  if (role === 'APPROVER') {
    return 'Read-only planning view for Approver role: you can inspect project evidence and record internal approval decisions, while project configuration edits require Business or Developer role.';
  }
  return `Read-only project view for ${role} role: project edits and submission mutations require Business or Developer role.`;
}
