import type { Metadata } from "next";
import { DoctorDirectoryPage } from "./DoctorDirectoryPage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Лікарі у Рівному та Звягелі — запис | Здорова Родина",
  description:
    "Лікарі медичного центру «Здорова Родина» у Рівному та Звягелі. Спеціальності, профілі лікарів, ціни консультацій і місця прийому. Оберіть спеціаліста та залиште заявку.",
};

export default function DoctorsPage() {
  return <DoctorDirectoryPage />;
}
