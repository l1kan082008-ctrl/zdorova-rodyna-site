import { listPublicDoctors } from "../api/doctors/publicDoctors";
import { listPublicLocations } from "../api/locations/publicLocations";
import { SiteFooter, SiteHeader } from "../components/SiteChrome";
import { ServiceBookingCta } from "../services/[slug]/ServiceBookingCta";
import { doctorDirectoryPath, type DoctorDirectoryCitySlug } from "../../lib/doctorDirectoryCities";
import { getPublicDoctorCategories } from "../../lib/publicDoctorSpecialties";
import { DoctorsDirectory } from "./DoctorsDirectory";
import { getDoctorCityOptions, groupDoctorsByCity } from "./doctorCityDirectory";

export const doctorCityHeadings = {
  rivne: "Лікарі у Рівному",
  zviahel: "Лікарі у Звягелі",
  kostopil: "Лікарі у Костополі",
} satisfies Record<DoctorDirectoryCitySlug, string>;

export async function DoctorDirectoryPage({ city }: { city?: DoctorDirectoryCitySlug }) {
  const [doctors, locations] = await Promise.all([listPublicDoctors(), listPublicLocations().catch(() => [])]);
  const directory = groupDoctorsByCity(doctors, locations);
  const branches = city ? directory.byCity[city] : undefined;
  const cityDoctors = branches ? doctors.filter(doctor => branches.has(doctor.id)) : doctors;
  const branchIds = new Set(branches && [...branches.values()].flat().map(branch => branch.id));
  const [singleBranch] = branchIds;
  const bookingHref = branchIds.size === 1
    ? `/contacts?location=${encodeURIComponent(singleBranch)}#booking`
    : "/contacts#booking";

  return (
    <main className="inner-page doctors-page">
      {city && <link rel="canonical" href={`https://zdorovarodynaplus.com.ua${doctorDirectoryPath(city)}`} />}
      <SiteHeader active="doctors" />
      <section className="page-hero">
        <span className="section-kicker">Лікарі</span>
        <h1>{city ? doctorCityHeadings[city] : "Команда для дорослих і дітей"}</h1>
        <p>{city ? "Оберіть спеціаліста за напрямом, перегляньте місце прийому та запишіться на консультацію."
          : "Знайдіть спеціаліста за прізвищем або напрямом, перегляньте графік прийому та залиште заявку на зручний час."}</p>
      </section>
      <DoctorsDirectory
        initialDoctors={cityDoctors}
        city={city}
        cityOptions={getDoctorCityOptions(doctors, directory)}
        cityBranches={branches ? Object.fromEntries(branches) : undefined}
        catalogSpecialties={city ? getPublicDoctorCategories(doctors) : undefined}
      />
      <ServiceBookingCta bookingHref={bookingHref} />
      <SiteFooter />
    </main>
  );
}
