import type { CenterLocation } from "../contacts/locationData";
import type { Doctor } from "./doctorData";
import { getPublicDoctorBranches } from "../../lib/doctorBranches";
import { assignedDoctorBookingLocations } from "../../lib/doctorBookingLocations";
import { doctorDirectoryCities, isDoctorDirectoryCity, type DoctorDirectoryCitySlug } from "../../lib/doctorDirectoryCities";

export function groupDoctorsByCity(doctors: Doctor[], locations: CenterLocation[]) {
  type Branch = Pick<CenterLocation, "id" | "fullAddress">;
  const byCity: Record<DoctorDirectoryCitySlug, Map<string, Branch[]>> = {
    rivne: new Map(), zviahel: new Map(), kostopil: new Map(),
  };
  const cities = Object.keys(doctorDirectoryCities).filter(isDoctorDirectoryCity);
  const citiesByBranch = new Map(locations.map(location => [
    location.id, cities.find(city => doctorDirectoryCities[city] === location.city),
  ]));
  for (const doctor of doctors) {
    if (doctor.isActive === false || !getPublicDoctorBranches(doctor)?.length) continue;
    for (const branch of assignedDoctorBookingLocations(doctor.branch, locations)) {
      const city = citiesByBranch.get(branch.id);
      if (!city || branch.requiresConfirmation) continue;
      const branches = byCity[city].get(doctor.id) ?? [];
      branches.push({ id: branch.id, fullAddress: branch.fullAddress });
      byCity[city].set(doctor.id, branches);
    }
  }
  return { byCity, availableCities: cities.filter(city => byCity[city].size > 0) };
}

// A city page only renders its own profiles. Keep enough information to check
// the same filters in other cities without sending their full profiles.
export function getDoctorCityOptions(doctors: Doctor[], { byCity, availableCities }: ReturnType<typeof groupDoctorsByCity>) {
  return availableCities.map(slug => ({
    slug,
    doctors: doctors.flatMap(({ id, name, specialty }) => {
      const branches = byCity[slug].get(id);
      if (!branches) return [];
      const addresses = branches.map(branch => branch.fullAddress);
      // The live branch may omit the former street name. Keep it searchable
      // without changing the address used on cards or for appointments.
      if (slug === "rivne" && branches.some(branch => branch.id === "stelmakha-18m")) {
        addresses.push("м. Рівне, вул. Курчатова, 18-М");
      }
      return [{ id, name, specialty, branch: addresses.join("\n") }];
    }),
  }));
}
