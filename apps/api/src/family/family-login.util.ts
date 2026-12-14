/** Stable synthetic email for student portal accounts (unique email column + checkout). */
export function studentPortalEmail(admissionNumber: string): string {
  const local = admissionNumber
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 64);
  return `${local || 'student'}@student.local`;
}
