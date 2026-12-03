import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isDoctorDirectoryCity } from "../../../../lib/doctorDirectoryCities";
import { DoctorDirectoryPage, doctorCityHeadings } from "../../DoctorDirectoryPage";

export const dynamic = "force-dynamic";

type CityPageProps = { params: Promise<{ city: string }> };

export async function generateMetadata({ params }: CityPageProps): Promise<Metadata> {
  const { city } = await params;
  if (!isDoctorDirectoryCity(city)) notFound();
  const heading = doctorCityHeadings[city];
  return {
    title: `${heading} — запис на прийом | Здорова Родина`,
    description: `${heading} у медичному центрі «Здорова Родина». Спеціальності, адреси прийому та ціни консультацій. Оберіть лікаря та запишіться на прийом.`,
  };
}

export default async function CityDoctorsPage({ params }: CityPageProps) {
  const { city } = await params;
  if (!isDoctorDirectoryCity(city)) notFound();
  return <DoctorDirectoryPage city={city} />;
}
