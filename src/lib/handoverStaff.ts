export interface HandoverStaff { id: string; name: string; role: string; active: boolean; deleted?: boolean }

export const DEFAULT_HANDOVER_STAFF: HandoverStaff[] = [
  { id: "director-kim-gwangmin", name: "김광민", role: "센터장", active: true },
  { id: "staff-choi-hyeyang", name: "최혜양", role: "전담인력", active: true },
  { id: "staff-jo-migyeong", name: "조미경", role: "전담인력", active: true },
  { id: "staff-kim-semi", name: "김세미", role: "전담인력", active: true },
];

export function mergeHandoverStaff(records: HandoverStaff[]): HandoverStaff[] {
  const byId = new Map(DEFAULT_HANDOVER_STAFF.map((person) => [person.id, person]));
  for (const person of records) if (person.id && person.name?.trim()) byId.set(person.id, { ...person, active: person.active !== false });
  return [...byId.values()].filter((person) => person.deleted !== true).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "ko"));
}
