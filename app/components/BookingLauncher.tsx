"use client";
import Link from "next/link";
import { CloseIcon } from "./CloseIcon";
import { useSiteSettings } from "./SiteSettingsProvider";
import { sitePhoneHref } from "@/lib/siteSettings";
import { preventNativeBookingSubmit, submitBookingFromClick } from "@/lib/bookingSubmission";
import { useBookingConfirmation } from "./useBookingConfirmation";
import { BookingHoursNotice, useBookingHours } from "./BookingHoursNotice";
import { formatBookingComment } from "@/lib/bookingDetails";
import { trackBookingFormOpen } from "@/lib/bookingAnalytics";
import { isScreeningFullName, screeningAddress, screeningDoctorIds, screeningServiceName } from "@/lib/screening40";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useModalDialog } from "./useModalDialog";
import { usePathname, useRouter } from "next/navigation";
import { TurnstileField } from "./TurnstileField";
import { clearPriceCalculatorSelection } from "../prices/calculatorSelection";
import { type CenterLocation } from "../contacts/locationData";
import { compatibleLocations, formatBookingPhone, serviceCategory, homeVisitService, isHomeVisitService, normalizeBookingService, homeVisitAddressComment, skinRemovalServiceName } from "../../lib/bookingRequest";
import { usePublicDoctorSpecialties } from "./PublicDoctorSpecialtiesProvider";
import { BookingStudySelect } from "./BookingStudySelect";
import type { PriceItem } from "../prices/priceData";
import { findImagingBookingPrice, getImagingBookingOptions, imagingBookingLabels, resolveImagingBookingCategory } from "@/lib/imagingBooking";
import { assignedDoctorBookingLocations, doctorNameKey, isBookingDoctor, toDoctorBookingLocation, type BookingDoctor } from "@/lib/doctorBookingLocations";

const services = [
  "МРТ", "КТ", "УЗД", "Лабораторні дослідження", "Консультації лікарів",
  "Кардіологія та діагностика серця", "Холтерівське моніторування ЕКГ",
  homeVisitService, skinRemovalServiceName,
  "Проколювання вух", "Дерматоскопія родимок", "Перевірка слуху",
  "Сімейна медицина", "Комплекс досліджень",
];
const helpService = "Допоможіть обрати послугу";
const phoneError = "Перевірте номер телефону: вкажіть повний номер.";
type BookingOpening = { url: URL; session: object };

// Keep real booking URLs as a fallback and preserve modified/new-tab clicks.
export function BookingLauncher() {
  const pathname = usePathname();
  const router = useRouter();
  const [request, setRequest] = useState<BookingOpening | null>(null);
  useEffect(() => {
    const openBooking = (url: URL) => {
      // General programme links keep the picker; doctor cards open a preselected dialog.
      if (/скрин[іи]нг.*40|40\s*\+/iu.test(url.searchParams.get("service") ?? "") &&
          !(url.searchParams.get("service") === screeningServiceName && url.searchParams.get("doctorId")?.trim())) {
        setRequest(null);
        router.push("/services/screening-40#screening-doctors");
        return;
      }
      // Changing the selection while the dialog stays open is not another opening.
      setRequest(current => ({ url, session: current?.session ?? {} }));
    };
    const openFromUrl = () => {
      const url = new URL(window.location.href);
      if (url.pathname === "/contacts" && url.hash === "#booking") openBooking(url);
      else setRequest(null);
    };
    const timer = window.setTimeout(openFromUrl, 0);
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname !== "/contacts" || url.hash !== "#booking") return;
      event.preventDefault();
      openBooking(url);
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("hashchange", openFromUrl);
    window.addEventListener("popstate", openFromUrl);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("hashchange", openFromUrl);
      window.removeEventListener("popstate", openFromUrl);
    };
  }, [pathname, router]);
  return request ? <BookingDialog key={request.url.href} request={request.url} opening={request.session} sourcePathname={pathname} onClose={() => {
    setRequest(null);
    if (window.location.hash === "#booking") window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }} /> : null;
}

function BookingDialog({ request, opening, sourcePathname, onClose }: { request: URL; opening: object; sourcePathname?: string; onClose: () => void }) {
  const settings = useSiteSettings();
  const { currentHours, submittedHours, captureSubmissionHours } = useBookingHours();
  const doctorCategories = usePublicDoctorSpecialties();
  const consultationServices = doctorCategories
    .filter(({ value }) => !["group:radiology", "group:ultrasound"].includes(value))
    .map(({ label }) => `Консультація: ${label}`);
  const params = request.searchParams;
  const requestedService = params.get("service")?.trim() || "";
  const isScreening = requestedService === screeningServiceName;
  const studies = isScreening ? "" : params.get("services")?.trim() || "";
  const requestedDoctor = params.get("doctor")?.trim() || "";
  const doctorId = params.get("doctorId")?.trim() || "";
  const isDoctorBooking = Boolean(doctorId || requestedDoctor);
  const [bookingDoctor, setBookingDoctor] = useState<BookingDoctor | null>(null);
  const [doctorLookupStatus, setDoctorLookupStatus] = useState<"loading" | "ready" | "unavailable">(isDoctorBooking ? "loading" : "ready");
  const [doctorLookupAttempt, setDoctorLookupAttempt] = useState(0);
  const doctor = bookingDoctor?.name || (isScreening ? "" : requestedDoctor);
  const screeningDoctorReady = doctorLookupStatus === "ready" && bookingDoctor?.id === doctorId && screeningDoctorIds.some(id => id === doctorId);
  const total = isScreening ? "" : params.get("total") || "";
  const imagingCategory = isDoctorBooking ? null : resolveImagingBookingCategory(params, sourcePathname);
  const imagingLabel = imagingCategory ? imagingBookingLabels[imagingCategory] : "";
  const [service, setService] = useState(isScreening ? screeningServiceName : studies ? params.get("bookingIntent") === "lab-inquiry" ? "Лабораторні дослідження" : "Комплекс досліджень" : normalizeBookingService(requestedService) || (isDoctorBooking ? "Консультації лікарів" : imagingLabel || helpService));
  const [studyItems, setStudyItems] = useState<PriceItem[]>([]);
  const [requestedPriceItemId, setRequestedPriceItemId] = useState<string | undefined>(() => params.get("priceItemId")?.trim());
  const [studyOptionsLoading, setStudyOptionsLoading] = useState(Boolean(imagingCategory));
  const [studyOptionsError, setStudyOptionsError] = useState(false);
  const [studyOptionsAttempt, setStudyOptionsAttempt] = useState(0);
  const studyOptions = imagingCategory ? getImagingBookingOptions(studyItems, imagingCategory) : [];
  const selectedStudyPrice = imagingCategory && !studyOptionsLoading && !studyOptionsError
    ? findImagingBookingPrice(studyItems, service, imagingCategory, requestedPriceItemId) : null;
  const bookingTotal = imagingCategory ? selectedStudyPrice ? String(selectedStudyPrice.amount) : "" : total;
  const [locationId, setLocationId] = useState(isScreening ? "" : params.get("location") || "");
  const [phone, setPhone] = useState("");
  const [editingDetails, setEditingDetails] = useState(false);
  const [locations, setLocations] = useState<CenterLocation[]>([]);
  const [locationsLoading, setLocationsLoading] = useState(!isScreening);
  const [locationStatus, setLocationStatus] = useState("");
  const [token, setToken] = useState("");
  const [captchaAttempt, setCaptchaAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const [savedReference, setSavedReference] = useState("");
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const successRef = useRef<HTMLHeadingElement>(null);
  const submittingRef = useRef(false);
  const isHomeVisit = !isDoctorBooking && !studies && isHomeVisitService(service);
  const isLabInquiry = !isScreening && !isDoctorBooking && !isHomeVisit && !imagingCategory
    && (studies ? params.get("bookingIntent") === "lab-inquiry"
      : ["Лабораторні дослідження", "Лабораторія", "Аналізи"].includes(service));
  const locationService = isDoctorBooking ? "Консультації лікарів" : isLabInquiry ? "Лабораторні дослідження" : imagingLabel || service;
  const category = serviceCategory(locationService);
  const assignedBranches = Boolean(bookingDoctor?.branch.trim());
  const availableLocations = isDoctorBooking && doctorLookupStatus !== "ready"
    ? []
    : assignedBranches && bookingDoctor
      ? assignedDoctorBookingLocations(bookingDoctor.branch, locations)
      : compatibleLocations(locations, locationService).map(toDoctorBookingLocation);
  const branchLoading = locationsLoading || (isDoctorBooking && doctorLookupStatus === "loading");
  const canAutoSelect = !branchLoading && availableLocations.length === 1 && !availableLocations[0].requiresConfirmation && (!isDoctorBooking || assignedBranches);
  const selectedLocation = branchLoading ? undefined : canAutoSelect ? availableLocations[0] : availableLocations.find(({ id }) => id === locationId);
  const afterHours = currentHours && currentHours.state !== "open";
  const callback = afterHours ? "Адміністратор зателефонує в робочі години" : "Адміністратор зателефонує";
  const canEditService = !isDoctorBooking && !studies;
  const canEditLocation = !isHomeVisit && !canAutoSelect && availableLocations.length > 0;
  const detailsRequired = studyOptionsError || Boolean(selectedLocation?.requiresConfirmation);
  const hasService = canEditService && service !== helpService;
  const detailsLabel = editingDetails ? "Згорнути"
    : imagingCategory && service === imagingLabel ? "Обрати дослідження"
    : canEditService && !hasService ? "Обрати послугу та відділення"
    : canEditLocation && !selectedLocation ? canEditService ? "Уточнити послугу та відділення" : "Обрати відділення"
    : "Змінити";
  const studyNames = studies ? studies.split(" | ") : [];
  const formType = isScreening ? "screening_40" : "appointment";
  useBookingConfirmation(reference === savedReference ? reference : "", formType);
  useEffect(() => { trackBookingFormOpen(opening, formType); }, [opening, formType]);

  const closeBooking = () => {
    if (!submittingRef.current) onClose();
  };
  useModalDialog({
    open: true,
    dialogRef: overlayRef,
    initialFocusRef: closeButtonRef,
    onClose: closeBooking,
  });

  // Mobile keyboards can shrink the visible viewport without changing CSS dvh.
  useEffect(() => {
    const viewport = window.visualViewport;
    const dialog = overlayRef.current?.querySelector<HTMLElement>(".quick-booking");
    if (!viewport || !dialog) return;
    const mobile = window.matchMedia("(max-width: 760px)");
    const fitKeyboard = (event?: Event) => {
      const keyboard = mobile.matches && viewport.scale === 1 && window.innerHeight - viewport.height > 80;
      dialog.toggleAttribute("data-keyboard", keyboard);
      if (!keyboard) {
        dialog.style.removeProperty("--booking-height");
        dialog.style.removeProperty("--booking-top");
        return;
      }
      dialog.style.setProperty("--booking-height", `${viewport.height}px`);
      dialog.style.setProperty("--booking-top", `${viewport.offsetTop}px`);
      if (event?.type === "resize" && document.activeElement instanceof HTMLElement && dialog.contains(document.activeElement)) {
        document.activeElement.scrollIntoView({ block: "nearest" });
      }
    };
    fitKeyboard();
    viewport.addEventListener("resize", fitKeyboard);
    viewport.addEventListener("scroll", fitKeyboard);
    return () => {
      viewport.removeEventListener("resize", fitKeyboard);
      viewport.removeEventListener("scroll", fitKeyboard);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("quick-booking-open");
    if (isScreening) return () => root.classList.remove("quick-booking-open");
    const controller = new AbortController();
    fetch("/api/locations", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("locations");
        return await response.json() as { locations?: CenterLocation[] };
      })
      .then((payload) => { setLocations(payload.locations || []); setLocationStatus(""); })
      .catch(() => {
        if (controller.signal.aborted) return;
        setLocationStatus("Не вдалося завантажити адреси. Адміністратор допоможе обрати відділення.");
      }).finally(() => { if (!controller.signal.aborted) setLocationsLoading(false); });
    return () => {
      controller.abort();
      root.classList.remove("quick-booking-open");
    };
  }, [isScreening]);
  useEffect(() => {
    if (!isDoctorBooking) return;
    const controller = new AbortController();
    fetch(doctorId ? `/api/doctors?id=${encodeURIComponent(doctorId)}` : "/api/doctors", { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("doctor");
        const payload: unknown = await response.json();
        if (!payload || typeof payload !== "object") throw new Error("doctor");
        const record = payload as { doctor?: unknown; doctors?: unknown };
        if (doctorId) {
          if (!isBookingDoctor(record.doctor) || record.doctor.id !== doctorId) throw new Error("doctor");
          if (isScreening && !screeningDoctorIds.some(id => id === doctorId)) throw new Error("screening doctor");
          return record.doctor;
        }
        if (!Array.isArray(record.doctors) || !record.doctors.every(isBookingDoctor)) throw new Error("doctors");
        const matches = record.doctors.filter(item => doctorNameKey(item.name) === doctorNameKey(requestedDoctor));
        // Duplicate names cannot safely determine which branches belong to this booking.
        if (matches.length > 1) throw new Error("ambiguous doctor");
        return matches[0] || null;
      })
      .then(record => { if (!controller.signal.aborted) { setBookingDoctor(record); setDoctorLookupStatus("ready"); } })
      .catch(() => { if (!controller.signal.aborted) setDoctorLookupStatus("unavailable"); });
    return () => controller.abort();
  }, [doctorId, isDoctorBooking, requestedDoctor, isScreening, doctorLookupAttempt]);
  useEffect(() => {
    if (!imagingCategory) return;
    const controller = new AbortController();
    fetch("/api/public/prices", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("prices");
        const items: unknown = await response.json();
        if (!Array.isArray(items) || items.some(item => !item || typeof item !== "object"
          || typeof item.id !== "string" || typeof item.name !== "string"
          || typeof item.category !== "string" || typeof item.amount !== "number")) throw new Error("prices");
        return items as PriceItem[];
      })
      .then((items) => {
        if (!controller.signal.aborted) { setStudyItems(items); setStudyOptionsError(false); }
      })
      .catch(() => { if (!controller.signal.aborted) setStudyOptionsError(true); })
      .finally(() => { if (!controller.signal.aborted) setStudyOptionsLoading(false); });
    return () => controller.abort();
  }, [imagingCategory, studyOptionsAttempt]);
  useEffect(() => { if (reference) successRef.current?.focus(); }, [reference]);

  async function submit(form: HTMLFormElement) {
    if (submittingRef.current) return;
    const data = new FormData(form);
    if (isScreening) {
      if (!screeningDoctorReady) {
        setError("Не вдалося підтвердити вибір лікаря. Оновіть дані або зателефонуйте нам.");
        return;
      }
      if (!isScreeningFullName(String(data.get("name") || ""))) {
        setError("Вкажіть прізвище, ім’я та по батькові повністю.");
        form.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
        return;
      }
      if (data.get("consent") !== "on") {
        setError("Підтвердьте згоду на обробку контактних даних.");
        return;
      }
    }
    const phoneDigits = phone.replace(/\D/g, "");
    if (phoneDigits.length !== 10 || !phoneDigits.startsWith("0") || /^(\d)\1+$/u.test(phoneDigits)) {
      setError(phoneError);
      form.querySelector<HTMLInputElement>('input[name="phone"]')?.focus();
      return;
    }
    const addressComment = isHomeVisit ? homeVisitAddressComment(String(data.get("address") || "")) : "";
    if (isHomeVisit && !addressComment) {
      setError("Вкажіть вулицю та номер будинку в Рівному.");
      form.querySelector<HTMLInputElement>('input[name="address"]')?.focus();
      return;
    }
    const comment = formatBookingComment({
      locationComment: isHomeVisit ? addressComment : selectedLocation ? `Бажане відділення: ${selectedLocation.fullAddress}.` : "Допоможіть обрати відділення.",
      studies,
      total: bookingTotal,
      comment: String(data.get("comment") || ""),
    });
    if (comment.length > 1200) { setError("Забагато тексту для однієї заявки. Скоротіть коментар або набір досліджень."); return; }
    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    captureSubmissionHours();
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch("/api/bookings", {
        signal: controller.signal,
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"), phone: `+38${phoneDigits}`, website: data.get("website"),
          consent: data.get("consent") === "on", turnstileToken: token,
          ...(isScreening
            ? { service: screeningServiceName, doctorId, source: "screening-40", consentVersion: "screening-40-v1" }
            : {
              service, doctor, comment, source: "contacts", consentVersion: "contacts-v1",
              ...(imagingCategory && (selectedStudyPrice?.id ?? requestedPriceItemId) !== undefined
                ? { priceItemId: selectedStudyPrice?.id ?? requestedPriceItemId } : {}),
            }),
        }),
      });
      const payload = await response.json() as { reference?: string; error?: string };
      if (!response.ok || typeof payload.reference !== "string" || !payload.reference.trim()) throw new Error(payload.error || "Не вдалося надіслати заявку. Спробуйте ще раз.");
      // Honeypot submissions get a decoy success response without being saved.
      if (!String(data.get("website") || "").trim()) setSavedReference(payload.reference);
      setReference(payload.reference);
      if (studies) {
        clearPriceCalculatorSelection();
        if (window.location.pathname === "/contacts") {
          const clean = new URL(window.location.href);
          clean.searchParams.delete("services");
          clean.searchParams.delete("total");
          window.history.replaceState(window.history.state, "", clean.pathname + clean.search + clean.hash);
        }
      }
    } catch (cause) {
      setError(controller.signal.aborted ? "Не отримали підтвердження від сервера. Перед повторною заявкою уточніть її статус телефоном." : cause instanceof Error ? cause.message : "Помилка з’єднання. Спробуйте ще раз.");
      setToken("");
      setCaptchaAttempt((value) => value + 1);
    } finally { window.clearTimeout(timeout); submittingRef.current = false; setSubmitting(false); }
  }

  return createPortal(
    <div ref={overlayRef} className="quick-booking-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) closeBooking();
    }}>
      <div className="mobile-overlay-dismiss" aria-hidden="true" onClick={closeBooking} />
      <section className="quick-booking" role="dialog" aria-modal="true" aria-labelledby="quick-booking-title" aria-describedby="quick-booking-description" tabIndex={-1}>
    <button ref={closeButtonRef} className="quick-booking__close" type="button" aria-label={isLabInquiry ? "Закрити форму уточнення аналізів" : "Закрити форму запису"} disabled={submitting} onClick={onClose}><CloseIcon /></button>
    {reference ? <div className="quick-booking__success" role="status">
      <span className="section-kicker">Заявку отримано</span>
      <h2 id="quick-booking-title" tabIndex={-1} ref={successRef}>Дякуємо!</h2>
      <p id="quick-booking-description">{isHomeVisit ? "Адміністратор зателефонує, щоб підтвердити адресу та час виїзду." : isLabInquiry ? "Адміністратор зателефонує, щоб уточнити аналізи, вартість і підготовку. Забір у центрі — без попереднього запису, у порядку живої черги." : "Адміністратор зателефонує, щоб узгодити час візиту."}</p>
      <BookingHoursNotice value={submittedHours} confirmation />
      <button className="book-button" type="button" onClick={onClose}>Готово</button>
    </div> : <>
      <h2 id="quick-booking-title">{isScreening ? "Заявка на скринінг 40+" : isHomeVisit ? "Замовити виїзд медсестри" : isLabInquiry ? "Уточнення щодо аналізів" : "Запис на прийом"}</h2>
      <form onSubmit={preventNativeBookingSubmit} aria-busy={submitting} onInvalidCapture={event => {
        // reportValidity checks every field. Avoid a second popup obscuring the first error.
        if (!window.matchMedia("(max-width: 760px)").matches) return;
        const first = event.currentTarget.querySelector("input:invalid, select:invalid, textarea:invalid");
        if (first && first !== event.target) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}>
        <div className="quick-booking__body">
          <p id="quick-booking-description">
            <span className="quick-booking__desktop">{isHomeVisit ? "Виїзд доступний у Рівному та передмісті до 20 км. Адміністратор уточнить аналізи, адресу та зручний час." : isLabInquiry ? "Залиште контакти — адміністратор допоможе уточнити аналізи, вартість і підготовку. Забір у центрі — без попереднього запису, у порядку живої черги." : "Залиште контакти — адміністратор погодить з вами час візиту."}</span>
            <span className="quick-booking__mobile">{isLabInquiry
              ? `${callback}, щоб уточнити аналізи. Забір у центрі — у порядку живої черги.`
              : isHomeVisit ? `${callback}, щоб узгодити виїзд у Рівному або в межах 20 км від міста.`
              : `${callback}, щоб узгодити час візиту.`}</span>
          </p>
          <fieldset disabled={submitting}>
            {isScreening ? <>
              <div className="quick-booking__selection"><span>Послуга</span><strong>{screeningServiceName}</strong></div>
              <div className="quick-booking__selection" aria-live="polite" aria-busy={doctorLookupStatus === "loading"}>
                <span>Обраний лікар</span>
                {screeningDoctorReady ? <strong>{doctor}</strong> : doctorLookupStatus === "loading" ? <strong>Завантажуємо дані лікаря…</strong> : <>
                  <p role="alert">Не вдалося підтвердити вибір лікаря.</p>
                  <button className="outline-button" type="button" onClick={() => { setDoctorLookupStatus("loading"); setError(""); setDoctorLookupAttempt(value => value + 1); }}>Спробувати ще раз</button>
                  <Link href="/services/screening-40#screening-doctors" onClick={onClose}>Обрати іншого лікаря</Link>
                </>}
              </div>
            </> : (doctor || studies) && <div className="quick-booking__selection">
              <span>{doctor ? "Обраний лікар" : "Обрані дослідження"}</span>
              {studyNames.length > 1 && !doctor ? <>
                <strong className="quick-booking__desktop">{studyNames.join(", ")}</strong>
                <details className="quick-booking__mobile quick-booking__studies">
                  <summary>Переглянути перелік ({studyNames.length})</summary>
                  <ul>{studyNames.map((name, index) => <li key={index}>{name}</li>)}</ul>
                </details>
              </> : <strong>{doctor || studies}</strong>}
              {total && Number.isFinite(Number(total)) && <span>Орієнтовно {Number(total).toLocaleString("uk-UA")} ₴</span>}
            </div>}
            <div className="quick-booking__fields">
              <label htmlFor="quick-name">{isScreening ? "Прізвище, ім’я та по батькові" : "Ваше ім’я"}<input id="quick-name" name="name" autoComplete="name" minLength={2} maxLength={100} placeholder={isScreening ? "П.І.Б." : "Ім’я"} required /></label>
              <label htmlFor="quick-phone">Номер телефону<span className="quick-booking__phone"><span aria-hidden="true">+38</span><input id="quick-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel-national" value={phone}
                aria-invalid={error === phoneError || undefined}
                onChange={event => {
                  setPhone(formatBookingPhone(event.target.value));
                  if (error === phoneError) setError("");
                }}
                pattern="(?!000 000 00 00)0[0-9]{2} [0-9]{3} [0-9]{2} [0-9]{2}"
                onInvalid={(event) => {
                  // Native constraints run before submit listeners, including analytics.
                  event.preventDefault();
                  setError(phoneError);
                  event.currentTarget.focus();
                }}
                placeholder="(___) ___-__-__" title="Введіть 10 цифр українського номера, починаючи з 0" required /></span></label>
            </div>
            {!isScreening && !detailsRequired && (
              <div className="quick-booking__mobile quick-booking__summary" data-priced={!editingDetails && Boolean(selectedStudyPrice && selectedLocation)}>
                {!editingDetails && <>
                  {hasService && <strong>{service}</strong>}
                  {selectedStudyPrice && <span className="quick-booking__price">Орієнтовно {selectedStudyPrice.amount.toLocaleString("uk-UA")} ₴</span>}
                  {!isHomeVisit && (selectedLocation || branchLoading || locationStatus || !canEditLocation) &&
                    <span>{branchLoading ? "Завантажуємо відділення…" : selectedLocation?.fullAddress || locationStatus || "Відділення уточнить адміністратор"}</span>}
                </>}
                {(canEditService || canEditLocation) && <button type="button" aria-expanded={editingDetails} aria-controls="quick-options" onClick={() => setEditingDetails(value => !value)}>
                  {detailsLabel}
                </button>}
              </div>
            )}
            <div id="quick-options" className="quick-booking__options" data-collapsed={!editingDetails && !detailsRequired}>
              {!isDoctorBooking && !studies && imagingCategory && <>
                <BookingStudySelect id="quick-service" label="Послуга" value={service} options={studyOptions}
                  ultrasoundItems={imagingCategory === "ultrasound" ? studyItems : undefined}
                  helpValue={imagingLabel} loading={studyOptionsLoading} disabled={submitting} onChange={value => { setService(value); setRequestedPriceItemId(undefined); }} />
                {selectedStudyPrice && <p className="quick-booking__hint" role="status">Орієнтовна вартість: <strong>{selectedStudyPrice.amount.toLocaleString("uk-UA")} ₴</strong></p>}
                {studyOptionsError && <div role="status">
                  <p className="quick-booking__service-detail">Не вдалося завантажити інші дослідження. Обрана послуга збережена.</p>
                  <button type="button" className="outline-button" onClick={() => { setStudyOptionsLoading(true); setStudyOptionsError(false); setStudyOptionsAttempt((value) => value + 1); }}>Спробувати ще раз</button>
                </div>}
              </>}
              {!isScreening && !isDoctorBooking && !studies && !imagingCategory && <label htmlFor="quick-service"><span id="quick-service-label">Послуга</span><select id="quick-service" aria-labelledby="quick-service-label" value={service} required onChange={(event) => setService(event.target.value)}>
                <option value={helpService}>{helpService}</option>
                {!services.includes(service) && !consultationServices.includes(service) && service !== helpService && <option value={service}>{service}</option>}
                <optgroup label="Послуги центру">{services.map((item) => <option key={item}>{item}</option>)}</optgroup>
                <optgroup label="Консультації за напрямами">{consultationServices.map((item) => <option key={item}>{item}</option>)}</optgroup>
              </select>
              </label>}
              {!isScreening && !isHomeVisit && <label htmlFor="quick-location"><span id="quick-location-label">Відділення</span><select id="quick-location" aria-labelledby="quick-location-label" aria-busy={branchLoading} disabled={branchLoading} value={selectedLocation?.id || ""} onChange={(event) => setLocationId(event.target.value)}>
                {!canAutoSelect && <option value="">{branchLoading ? "Завантажуємо відділення…" : locationStatus || (isDoctorBooking && doctorLookupStatus === "unavailable") || !availableLocations.length || (category === null && service !== helpService) ? "Адміністратор допоможе обрати" : "Допоможіть обрати"}</option>}
                {availableLocations.map((location) => <option key={location.id} value={location.id}>{location.label}</option>)}
              </select>
              </label>}
            </div>
            {isScreening ? <div className="quick-booking__selection"><span>Місце проведення</span><strong>{screeningAddress}</strong></div> : isHomeVisit && <label htmlFor="quick-address">Адреса виїзду
              <input id="quick-address" name="address" autoComplete="street-address" minLength={5} maxLength={200} placeholder="Населений пункт, вулиця, будинок, квартира" required />
            </label>}
            {!isScreening && <details className="quick-booking__comment" onToggle={({ currentTarget }) => {
              if (currentTarget.open && window.matchMedia("(max-width: 760px)").matches) {
                currentTarget.scrollIntoView({ block: "nearest" });
              }
            }}>
              <summary>Додати коментар <span>необов’язково</span></summary>
              <label>Ваш коментар<textarea name="comment" maxLength={700} rows={3} placeholder="Наприклад, коли вам зручно зателефонувати" /></label>
            </details>}
            <label className="quick-booking__consent"><input type="checkbox" name="consent" required /><span>{isScreening ? "Погоджуюся на обробку контактних даних для зворотного зв’язку щодо програми «Скринінг здоров’я 40+»." : isLabInquiry ? "Погоджуюся на обробку контактних даних для зворотного зв’язку щодо лабораторних досліджень." : "Погоджуюся на обробку контактних даних для організації запису."}</span></label>
            <label className="booking-honeypot" aria-hidden="true">Ваш сайт<input name="website" tabIndex={-1} autoComplete="off" /></label>
            <TurnstileField key={captchaAttempt} onToken={setToken} />
            <BookingHoursNotice value={currentHours} />
          </fieldset>
        </div>
        <div className="quick-booking__actions">
          {error && <p className="booking-submit-error" role="alert">{error} Також можна <a href={sitePhoneHref(settings.phone)}>зателефонувати</a>.</p>}
          <button className="book-button" type="submit" onClick={(event) => submitBookingFromClick(event, submit)} disabled={submitting || (isScreening && !screeningDoctorReady) || (!isHomeVisit && Boolean(locationId) && locationsLoading)}>{submitting ? "Надсилаємо…" : isLabInquiry ? "Надіслати запит" : "Надіслати заявку"}<span aria-hidden="true">→</span></button>
        </div>
      </form>
    </>}
      </section>
    </div>,
    document.body,
  );
}
