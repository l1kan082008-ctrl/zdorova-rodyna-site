// The printed weekdays match Christmas 2026 and New Year 2027, Kyiv time.
const holidayHoursStart = Date.parse("2026-12-20T00:00:00+02:00");
export const holidayHoursEnd = Date.parse("2027-01-03T00:00:00+02:00");

export function holidayHoursActive(now = Date.now()) {
  return now >= holidayHoursStart && now < holidayHoursEnd;
}

export const holidaySlide = {
  id: "holiday-hours-2026",
  theme: "holiday",
  title: "Графік роботи у святкові дні",
  eyebrow: "Мирних і світлих свят!",
} as const;

// Only dates listed for each branch in the holiday notice are exceptions.
const dec24 = { date: "24 грудня", weekday: "четвер", hours: "08:00–15:00" };
const dec25 = { date: "25 грудня", weekday: "п’ятниця", hours: "Вихідний" };
const dec31 = { date: "31 грудня", weekday: "четвер", hours: "Вихідний" };
const jan1 = { date: "1 січня", weekday: "п’ятниця", hours: "Вихідний" };
const jan2 = { date: "2 січня", weekday: "субота", hours: "08:00–15:00" };
const closedDays = [dec25, dec31, jan1];

export const holidayBranches = [
  {
    id: "stelmakha-18m",
    address: "Рівне, вул. Володимира Стельмаха, 18-М",
    days: [{ ...dec25, hours: "08:00–14:00" }, { ...dec31, hours: "08:00–14:00" }, jan1, jan2],
  },
  {
    id: "olesia-13",
    address: "Рівне, вул. Олександра Олеся, 13",
    days: closedDays,
  },
  {
    id: "chornovola-79",
    address: "Рівне, вул. Чорновола, 79",
    days: closedDays,
  },
  {
    id: "kulyka-hudacheka-3",
    address: "Рівне, вул. Кулика і Гудачека, 3, каб. 219",
    days: closedDays,
  },
  {
    id: "zviahel-shevchenka-41-1",
    address: "Звягель, вул. Тараса Шевченка, 41/1",
    days: [dec25, { ...dec31, hours: "08:00–14:00" }, jan1],
  },
  {
    id: "kostopil-hrushevskoho-4",
    address: "Костопіль, вул. Грушевського, 4",
    days: [dec24, ...closedDays],
  },
];
