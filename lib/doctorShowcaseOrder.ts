/** Keep the catalog's order for doctors added after the last manual save. */
export function applyDoctorShowcaseOrder<T extends { id: string; isActive?: boolean }>(
  doctors: readonly T[],
  order: readonly string[],
): T[] {
  const remaining = new Map<string, T>();
  for (const doctor of doctors) {
    if (doctor.isActive !== false) remaining.set(doctor.id, doctor);
  }
  const result: T[] = [];
  for (const id of order) {
    const doctor = remaining.get(id);
    if (doctor) {
      result.push(doctor);
      remaining.delete(id);
    }
  }
  return [...result, ...remaining.values()];
}

export function moveShowcaseDoctor<T>(doctors: readonly T[], from: number, to: number): T[] {
  const next = [...doctors];
  if (from !== to && from >= 0 && from < next.length && to >= 0 && to < next.length) {
    const [doctor] = next.splice(from, 1);
    next.splice(to, 0, doctor);
  }
  return next;
}
