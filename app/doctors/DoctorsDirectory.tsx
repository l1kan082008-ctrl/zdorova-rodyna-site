"use client";

import { findPublicDoctorCategory, getPublicDoctorCategories, matchesPublicDoctorCategory, publicDoctorSpecialtyKey } from "@/lib/publicDoctorSpecialties";

import { useEffect, useMemo, useRef, useState } from "react";
import { redirect, useSearchParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { canOptimizeImage, resolveImageSource } from "@/lib/imageSource";
import { doctorBookingHref, getDoctorPhoneBooking, getPublicDoctorBranches } from "@/lib/doctorBranches";
import { doctorDirectoryCities, doctorDirectoryPath, type DoctorDirectoryCitySlug } from "@/lib/doctorDirectoryCities";
import type { getDoctorCityOptions } from "./doctorCityDirectory";
import { screeningDoctorIds, screeningServiceName } from "@/lib/screening40";
import "./portraits.css";
import screeningStyles from "./screening-actions.module.css";
import cityStyles from "./city-filter.module.css";
import { CloseIcon } from "../components/CloseIcon";
import { DoctorProfileLink } from "../components/DoctorProfileLink";
import {
  doctorPatientGroupOptions,
  getDoctorInitials,
  getDoctorPosition,
  getFullLandscapePortrait,
  getDoctorReportingModalities,
  showDoctorSchedule,
  showDoctorExperience,
  getDoctorExperienceLabel,
  getReportingPartner,
  mriReportingPartners,
  formatDoctorConsultations,
  getDoctorConsultationPrices,
  canBookDoctorConsultation,
  getScheduleSummary,
  getDoctorScheduleDays,
  getDoctorScheduleNotice,
  type Doctor,
} from "./doctorData";

const formatDoctorSpecialty = (specialty: string) =>
  specialty
    .split(/\s*,\s*/)
    .filter(Boolean)
    .join(" · ");

const formatDoctorBranch = (branch: string) => {
  const value = branch.trim();
  if (!value) return "Відділення уточнюйте";
  if (/^відділення\s*:/iu.test(value)) return value;
  if (/^(?:вул\.?\s*)?стельмаха[,\s]+18[-\s]*м$/iu.test(value)) {
    return "вул. Стельмаха, 18-М";
  }

  return value;
};

const addressKey = (address: string) => address.toLocaleLowerCase("uk")
  .replace(/(^|\s)вул(?:\.|иця\s)/gu, "$1")
  .replace(/[^\p{L}\p{N}]/gu, "");

function matchesBranch(address: string, key: string) {
  if (!key) return false;
  // The public address can include an earlier street name between the current
  // one and the building number, e.g. «Стельмаха (Курчатова), 18-М».
  return address.split("\n").some(line =>
    addressKey(line).includes(key) || addressKey(line.replace(/\([^)]*\)/gu, "")).includes(key),
  );
}

type MobileDoctorView = "double" | "quad";

const radiologyDoctorOrder = new Map(
  [...new Set([
    "chukanov-oleksandr",
    "rohalskyi-vitalii",
    "pysarchuk-taras",
    "zhyber-kostiantyn",
    "verchenko-dmytro",
    "novak-bohdana",
    "subotina-olha",
    "rebryk-volodymyr",
    "marchenko-maksym",
    "deresh-nataliia",
    "chumak-anatolii",
    "radchenko-kateryna",
    "ahii-vladyslava",
    ...mriReportingPartners.map((partner) => partner.id),
  ])].map((id, index) => [id, index]),
);

const directoryUrl = (city: DoctorDirectoryCitySlug | undefined, nextSpecialty: string, nextQuery: string) => {
  const params = new URLSearchParams();
  if (nextSpecialty !== "all") params.set("specialty", nextSpecialty);
  if (nextQuery) params.set("search", nextQuery);
  return `${doctorDirectoryPath(city)}${params.size ? `?${params}` : ""}`;
};

function directoryServiceLink(specialty: string, city?: DoctorDirectoryCitySlug) {
  if (specialty === "group:cardiology" && (!city || city === "rivne")) {
    return { href: "/services/cardiology#cardiology-services", label: "Ціни та запис", ariaLabel: "Ціни та запис до кардіолога" };
  }
  if (specialty === "group:ultrasound" && (!city || city === "rivne" || city === "zviahel")) {
    return city === "zviahel"
      ? { href: "/services/ultrasound#ultrasound-location-zviahel-shevchenka-41-1", label: "УЗД у Звягелі" }
      : { href: "/services/ultrasound#ultrasound-prices", label: "Ціни на УЗД" };
  }
}

export function DoctorsDirectory({
  initialDoctors,
  city,
  cityOptions = [],
  cityBranches,
  catalogSpecialties,
}: {
  initialDoctors: Doctor[];
  city?: DoctorDirectoryCitySlug;
  cityOptions?: ReturnType<typeof getDoctorCityOptions>;
  cityBranches?: Record<string, { id: string; fullAddress: string }[]>;
  catalogSpecialties?: ReturnType<typeof getPublicDoctorCategories>;
}) {
  const doctors = initialDoctors;
  const searchParams = useSearchParams();
  const groupedSpecialties = useMemo(() => catalogSpecialties ?? getPublicDoctorCategories(doctors), [catalogSpecialties, doctors]);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const cityPickerRef = useRef<HTMLDetailsElement>(null);
  // The dynamic page renders these URL filters on the server too. Applying them
  // in an effect would scroll to a card in the full list before it shrinks.
  const requestedSearch = searchParams.get("search") ?? "";
  const query = requestedSearch.trim() ? requestedSearch : "";
  const requestedSpecialty = searchParams.get("specialty")?.trim();
  const [focusedDoctorId, setFocusedDoctorId] = useState<string | null>(null);
  const [expandedDoctorId, setExpandedDoctorId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<MobileDoctorView>("quad");

  const changeFilters = (nextSpecialty: string, nextQuery: string) => {
    setFocusedDoctorId(null);
    setExpandedDoctorId(null);
    window.history.replaceState(null, "", directoryUrl(city, nextSpecialty, nextQuery));
  };

  const changeMobileView = (nextView: MobileDoctorView) => {
    setMobileView(nextView);
    setFocusedDoctorId(null);
    setExpandedDoctorId(null);

  };

  const focusDoctorPhoto = (doctorId: string) => {
    if (focusedDoctorId === doctorId) {
      setFocusedDoctorId(null);
      setExpandedDoctorId(null);
      return;
    }

    setFocusedDoctorId(doctorId);
    setExpandedDoctorId(null);

    window.setTimeout(() => {
      document.getElementById(`doctor-card-${doctorId}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 80);
  };

  const toggleDoctorDetails = (doctorId: string) => {
    const willExpand = expandedDoctorId !== doctorId;
    setFocusedDoctorId(doctorId);
    setExpandedDoctorId(willExpand ? doctorId : null);

    if (willExpand) {
      window.setTimeout(() => {
        document.getElementById(`doctor-card-${doctorId}`)?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }, 80);
    }
  };

  const specialties = useMemo(
    () =>
      Array.from(new Set(doctors.map((doctor) => doctor.specialty))).sort(
        (left, right) => left.localeCompare(right, "uk"),
      ),
    [doctors],
  );

  const specialty = useMemo(() => {
    // A shared or saved name search must not inherit a stale category.
    if (query || !requestedSpecialty) return "all";

    const normalizedRequested = publicDoctorSpecialtyKey(requestedSpecialty);
    const matchingGroup = findPublicDoctorCategory(requestedSpecialty, groupedSpecialties);

    if (matchingGroup) {
      return matchingGroup.value;
    }

    const matchingSpecialty = specialties.find((item) =>
      item
        .toLocaleLowerCase("uk")
        .split(/\s*,\s*/)
        .some(
          (part) =>
            part === normalizedRequested || part.includes(normalizedRequested),
        ),
    );

    return matchingSpecialty ?? "all";
  }, [query, requestedSpecialty, specialties, groupedSpecialties]);

  useEffect(() => {
    if (!query || !searchParams.has("specialty")) return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete("specialty");
    window.history.replaceState(null, "", `${doctorDirectoryPath(city)}?${params}${window.location.hash}`);
  }, [query, searchParams, city]);

  const specialtyOptions = useMemo(() => city
    ? groupedSpecialties.filter(group => group.value === specialty ||
      doctors.some(doctor => matchesPublicDoctorCategory(doctor.specialty, group)))
    : groupedSpecialties, [city, doctors, groupedSpecialties, specialty]);

  const { visibleDoctors, availableCities } = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("uk");
    const addressQuery = addressKey(normalized);
    const selectedGroup = groupedSpecialties.find(group => group.value === specialty);
    const matchesFilters = (doctor: Pick<Doctor, "name" | "specialty" | "branch">, address = doctor.branch) => {
      if (normalized) {
        return `${doctor.name} ${doctor.specialty}`.toLocaleLowerCase("uk").includes(normalized) ||
          matchesBranch(address, addressQuery);
      }
      return specialty === "all" || doctor.specialty === specialty ||
        Boolean(selectedGroup && matchesPublicDoctorCategory(doctor.specialty, selectedGroup));
    };
    // Use the same confirmed reception addresses for both the city picker
    // and cards, including doctors with a short address or multiple cities.
    const matchesById = new Map<string, boolean>();
    const availableCities: DoctorDirectoryCitySlug[] = [];
    for (const option of cityOptions) {
      let hasMatches = false;
      for (const doctor of option.doctors) {
        const matches = matchesFilters(doctor);
        if (matches) hasMatches = true;
        if (!city || city === option.slug) {
          matchesById.set(doctor.id, matches || !!matchesById.get(doctor.id));
        }
      }
      if (hasMatches) availableCities.push(option.slug);
    }
    const matchingDoctors = doctors.filter(doctor => {
      const indexed = matchesById.get(doctor.id);
      if (indexed !== undefined) return indexed;
      const addresses = city ? cityBranches?.[doctor.id]?.map(branch => branch.fullAddress) : getPublicDoctorBranches(doctor);
      return matchesFilters(doctor, addresses?.join("\n") ?? "");
    });

    if (specialty === "group:radiology") {
      matchingDoctors.sort((first, second) =>
        (radiologyDoctorOrder.get(first.id) ?? radiologyDoctorOrder.size) -
        (radiologyDoctorOrder.get(second.id) ?? radiologyDoctorOrder.size),
      );
    } else if (specialty === "all") {
      const chukanovIndex = matchingDoctors.findIndex(doctor => doctor.id === "chukanov-oleksandr");
      const radiology = groupedSpecialties.find(group => group.value === "group:radiology");
      if (chukanovIndex > 0 && radiology) {
        const firstRadiologist = matchingDoctors.findIndex(doctor => matchesPublicDoctorCategory(doctor.specialty, radiology));
        if (firstRadiologist >= 0 && firstRadiologist < chukanovIndex) {
          const [chukanov] = matchingDoctors.splice(chukanovIndex, 1);
          matchingDoctors.splice(firstRadiologist, 0, chukanov);
        }
      }
    }

    return { visibleDoctors: matchingDoctors, availableCities };
  }, [doctors, query, specialty, groupedSpecialties, city, cityBranches, cityOptions]);

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      const picker = cityPickerRef.current;
      if (picker?.open && event.target instanceof Node && !picker.contains(event.target)) {
        picker.open = false;
      }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);

  const closeCityPicker = () => {
    const picker = cityPickerRef.current;
    if (!picker?.open) return;
    picker.open = false;
    picker.querySelector("summary")?.focus({ preventScroll: true });
  };

  // Old bookmarks can still combine a city with an unavailable specialty.
  if (city && cityOptions.length && specialty !== "all" && !visibleDoctors.length) {
    redirect(directoryUrl(undefined, specialty, ""));
  }

  const serviceLink = directoryServiceLink(specialty, city);
  const onlyCity = !city && availableCities.length === 1 ? availableCities[0] : undefined;
  const directoryControls = (
    <div className={serviceLink ? cityStyles.serviceControls : undefined}>
      <div className={cityStyles.toolbar}>
        <div className={cityStyles.search}>
          <label htmlFor="doctor-search">
            <span className="sr-only">Пошук лікаря за прізвищем або спеціальністю</span>
            <input
              id="doctor-search"
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(event) => changeFilters("all", event.target.value)}
              placeholder="Прізвище або спеціальність"
              autoComplete="off"
            />
            <span className={cityStyles.shortHint} aria-hidden="true">Пошук</span>
          </label>
          {query && <button className="price-search-clear" type="button" aria-label="Очистити пошук"
            onClick={() => { changeFilters(specialty, ""); searchInputRef.current?.focus(); }}>
            <CloseIcon />
          </button>}
        </div>
        <label className={cityStyles.specialty} htmlFor="doctor-specialty">
          <span className="sr-only">Напрям</span>
          <select
            id="doctor-specialty"
            value={specialty}
            onChange={(event) => changeFilters(event.target.value, "")}
          >
            <option value="all">Усі напрями</option>
            {specialtyOptions.map((group) => (
              <option value={group.value} key={group.value}>
                {group.label}
              </option>
            ))}
          </select>
        </label>
        {onlyCity ? (
          <nav className={cityStyles.picker} aria-label="Місто прийому">
            <Link href={directoryUrl(onlyCity, specialty, query)} className={cityStyles.singleCity}>
              {doctorDirectoryCities[onlyCity]}
            </Link>
          </nav>
        ) : (city || availableCities.length > 0) && (
          <nav className={cityStyles.picker} aria-label="Місто прийому">
            <details
              ref={cityPickerRef}
              onKeyDown={event => {
                if (event.key === "Escape" && event.currentTarget.open) {
                  event.preventDefault();
                  closeCityPicker();
                }
              }}
              onBlur={event => {
                if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
                  event.currentTarget.open = false;
                }
              }}
            >
              <summary className={cityStyles.trigger}>
                <span className="sr-only">Місто прийому</span>
                {city ? doctorDirectoryCities[city] : "Усі міста"}
              </summary>
              <div className={cityStyles.links}>
                <Link href={directoryUrl(undefined, specialty, query)} aria-current={!city ? "page" : undefined} onNavigate={closeCityPicker}>
                  Усі міста
                </Link>
                {availableCities.map(slug => (
                  <Link key={slug} href={directoryUrl(slug, specialty, query)} aria-current={city === slug ? "page" : undefined} onNavigate={closeCityPicker}>
                    {doctorDirectoryCities[slug]}
                  </Link>
                ))}
              </div>
            </details>
          </nav>
        )}
      </div>

      {serviceLink && (
        <Link
          className={`outline-button ${cityStyles.serviceLink}`}
          href={serviceLink.href}
          aria-label={serviceLink.ariaLabel}
        >
          {serviceLink.label} <span aria-hidden="true">→</span>
        </Link>
      )}

      <div className="doctor-mobile-view-picker" aria-label="Кількість карток лікарів на екрані">
        {!serviceLink && <span>Вигляд</span>}
        <div role="group" aria-label="Оберіть щільність карток">
          {(
            [
              ["double", "Дві картки", "2"],
              ["quad", "Чотири картки", "4"],
            ] as const
          ).map(([value, label, shortLabel]) => (
            <button
              className={mobileView === value ? "is-active" : ""}
              type="button"
              aria-label={label}
              aria-pressed={mobileView === value}
              title={label}
              onClick={() => changeMobileView(value)}
              key={value}
            >
              <i className={`doctor-view-icon is-${value}`} aria-hidden="true" />
              <b>{shortLabel}</b>
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <section className="doctors-directory-section" aria-label="Каталог лікарів">
      {directoryControls}

      {visibleDoctors.length ? (
        <div className={`doctors-directory doctors-directory-v2 is-mobile-view-${mobileView}`}>
          {visibleDoctors.map((doctor) => {
            const position = getDoctorPosition(doctor);
            const reportingModalities = getDoctorReportingModalities(doctor);
            const reportingPartner = getReportingPartner(doctor);
            const selectedBranches = cityBranches?.[doctor.id];
            const branches = city ? selectedBranches?.map(branch => branch.fullAddress) : getPublicDoctorBranches(doctor);
            const bookingLocation = selectedBranches?.length === 1 ? selectedBranches[0].id : undefined;
            const activeSchedule = getDoctorScheduleDays(doctor.schedule);
            const profileLinkLabel = doctor.biography.trim() ? "Біографія" : "Профіль";
            const returnTo = `${directoryUrl(city, specialty, query)}#doctor-card-${doctor.id}`;
            const bookingHref = doctorBookingHref(doctor, undefined, bookingLocation);
            const phoneBooking = getDoctorPhoneBooking(doctor.id);
            const canBookScreening = (!city || city === "rivne") && canBookDoctorConsultation(doctor)
              && screeningDoctorIds.some((id) => id === doctor.id);
            const screeningBookingHref = doctorBookingHref(doctor, screeningServiceName);
            const consultationPrices = getDoctorConsultationPrices(doctor);
            const consultationSummary = formatDoctorConsultations(doctor);
            const isFocused = focusedDoctorId === doctor.id;
            const isExpanded = expandedDoctorId === doctor.id;
            const fullLandscapePortrait = getFullLandscapePortrait(doctor);
            // A 3:2 source fills this narrow frame by height, so its rendered width exceeds the card width.
            const portraitSizes = fullLandscapePortrait
              ? "(max-width: 720px) 650px, 800px"
              : mobileView === "double" || isFocused || isExpanded
                ? "(max-width: 720px) calc(100vw - 32px), (max-width: 1180px) 40vw, (max-width: 1288px) 22vw, 266px"
                : "(max-width: 720px) calc((100vw - 42px) / 2), (max-width: 1180px) 40vw, (max-width: 1288px) 22vw, 266px";
            const patientGroups = doctorPatientGroupOptions
              .filter((option) => doctor.patientGroups?.includes(option.value))
              .map((option) => option.label)
              .join(" · ");

            return (
              <article
                className={`doctor-profile-card doctor-profile-card-v2${isFocused ? " is-focused" : ""}${isExpanded ? " is-expanded" : ""}`}
                key={doctor.id}
                id={`doctor-card-${doctor.id}`}
              >
                <div className="doctor-card-photo-link">
                  {doctor.photoUrl ? (
                    <span className="doctor-photo-image">
                      <Image
                        className="doctor-portrait"
                        src={fullLandscapePortrait ?? resolveImageSource(doctor.photoUrl)}
                        unoptimized={!canOptimizeImage(doctor.photoUrl)}
                        alt={`Фотографія лікаря ${doctor.name}`}
                        fill
                        quality={fullLandscapePortrait ? 90 : 85}
                        loading="lazy"
                        sizes={portraitSizes}
                      />
                    </span>
                  ) : (
                    <span className="doctor-photo-placeholder" aria-hidden="true">
                      {getDoctorInitials(doctor.name)}
                    </span>
                  )}

                  <DoctorProfileLink
                    className="doctor-card-photo-profile-link"
                    doctorId={doctor.id}
                    returnTo={returnTo}
                    aria-label={`Відкрити профіль лікаря ${doctor.name}`}
                  />

                  <button
                    className="doctor-card-photo-toggle"
                    type="button"
                    aria-label={`Збільшити фотографію лікаря ${doctor.name}`}
                    onClick={() => focusDoctorPhoto(doctor.id)}
                  />

                  <button
                    className="doctor-card-details-toggle"
                    type="button"
                    aria-expanded={isExpanded}
                    aria-label={`${isExpanded ? "Згорнути" : "Розкрити"} інформацію про лікаря ${doctor.name}`}
                    onClick={() => toggleDoctorDetails(doctor.id)}
                  >
                    <span aria-hidden="true" />
                  </button>

                  <div className="doctor-photo-caption">
                  <span className="doctor-card-photo-identity">
                    <span>
                      <b>{doctor.name}</b>
                      <small>{formatDoctorSpecialty(doctor.specialty)}</small>
                      {position && <small className="doctor-card-position">{position}</small>}
                      {canBookDoctorConsultation(doctor) && consultationSummary && (<span className="doctor-card-consultation-price">
                        {doctor.repeatConsultationPrice != null ? consultationPrices.map(({ label, value }) => (
                          <span className="doctor-price-row" key={label}><span>{label}</span><span>{value}</span></span>
                        )) : <>Консультація · {consultationSummary}</>}
                      </span>)}
                    </span>
                  </span>

                  {!isExpanded && (
                    <div className={`doctor-photo-actions${canBookScreening ? ` ${screeningStyles.photoActions}` : ""}`}>
                      {canBookScreening && (
                        <a
                          className={`doctor-photo-biography ${screeningStyles.photoScreening}`}
                          href={screeningBookingHref}
                          aria-label={`Скринінг 40+ — ${doctor.name}`}
                        >
                          Скринінг 40+
                        </a>
                      )}
                      <DoctorProfileLink className="doctor-photo-biography" doctorId={doctor.id} returnTo={returnTo}>{profileLinkLabel}</DoctorProfileLink>
                      {canBookDoctorConsultation(doctor) && (
                        <a
                          className="doctor-photo-booking"
                          href={bookingHref}
                          aria-label={phoneBooking ? `Зателефонувати ${phoneBooking.phone}` : undefined}
                        >
                          {phoneBooking ? "Зателефонувати" : "Записатися"}
                        </a>
                      )}
                    </div>
                  )}
                  </div>
                </div>

                <div className="doctor-profile-content doctor-card-editorial-content">
                  <div className="doctor-card-facts">
                    {showDoctorExperience(doctor) && <div>
                      <span>Досвід</span>
                      <strong>
                        {getDoctorExperienceLabel(doctor)}
                      </strong>
                    </div>}
                    {canBookDoctorConsultation(doctor) && (<div><span>Приймає</span><strong>{patientGroups || "Вік уточнюйте"}</strong></div>)}
                    {reportingPartner && (reportingPartner.organization || doctor.reportingModalities === undefined) ? (
                      <div>
                        <span>{reportingPartner.organization ? "Співпраця" : "Напрям роботи"}</span>
                        <strong>{reportingPartner.organization ? `Медичний центр ${reportingPartner.organization}` : "Опис МРТ-досліджень"}</strong>
                      </div>
                    ) : branches && (
                      <div>
                        <span>Відділення</span>
                        <strong className="doctor-branch-addresses">{branches.map(formatDoctorBranch).join("\n") || "Відділення уточнюйте"}</strong>
                      </div>
                    )}
                    {canBookDoctorConsultation(doctor) && consultationSummary && (<div>
                      <span>Консультація</span>
                      <strong>{consultationSummary}</strong>
                    </div>)}
                    {reportingModalities && <div>
                      <span>Що описує лікар</span>
                      <strong>{reportingModalities}</strong>
                    </div>}
                  </div>

                  {showDoctorSchedule(doctor) && (activeSchedule.length ? <div className="doctor-card-schedule-line">
                    <div>
                      <span>Найближчий графік</span>
                      <strong>{getScheduleSummary(doctor.schedule)}</strong>
                    </div>
                    <details>
                      <summary>
                        <span>Графік на тиждень</span>
                        <i aria-hidden="true" />
                      </summary>
                      <div className="doctor-week">
                        {activeSchedule.map((day) => (
                          <div key={day.key}>
                            <span>{day.label}</span>
                            <b>{doctor.schedule[day.key]}</b>
                          </div>
                        ))}
                      </div>
                    </details>
                  </div> : <p className="doctor-schedule-notice">{phoneBooking?.notice ?? getDoctorScheduleNotice(doctor)}</p>)}

                  <div className={`doctor-card-text-actions${canBookScreening ? ` ${screeningStyles.cardActions}` : ""}`}>
                    {canBookScreening && (
                      <a
                        className={`outline-button ${screeningStyles.screeningCta}`}
                        href={screeningBookingHref}
                        aria-label={`Скринінг 40+ — ${doctor.name}`}
                      >
                        Скринінг 40+ <span aria-hidden="true">→</span>
                      </a>
                    )}
                    <DoctorProfileLink
                      className="doctor-biography-link"
                      doctorId={doctor.id}
                      returnTo={returnTo}
                    >
                      {profileLinkLabel}
                    </DoctorProfileLink>
                    {canBookDoctorConsultation(doctor) && (<a
                      className="doctor-book-text-link doctor-book-cta"
                      href={bookingHref}
                    >
                      {phoneBooking ? `Зателефонувати ${phoneBooking.phone}` : <>Записатися <span>→</span></>}
                    </a>)}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="directory-empty">
          <h2>Лікаря не знайдено</h2>
          <p>Спробуйте інше прізвище або напрям.</p>
          <button
            className="outline-button"
            type="button"
            onClick={() => changeFilters("all", "")}
          >
            Очистити фільтри
          </button>
        </div>
      )}

    </section>
  );
}
