export const doctorDirectoryCities = {
  rivne: "Рівне",
  zviahel: "Звягель",
  kostopil: "Костопіль",
} as const;

export type DoctorDirectoryCitySlug = keyof typeof doctorDirectoryCities;

export function isDoctorDirectoryCity(value: string): value is DoctorDirectoryCitySlug {
  return Object.hasOwn(doctorDirectoryCities, value);
}

export function doctorDirectoryPath(city?: DoctorDirectoryCitySlug) {
  return city ? `/doctors/city/${city}` : "/doctors";
}
