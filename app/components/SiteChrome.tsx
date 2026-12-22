"use client";
import { usePublicDoctorSpecialties } from "./PublicDoctorSpecialtiesProvider";
import type { PublicDoctorCategory } from "@/lib/publicDoctorSpecialties";
import { CloseIcon } from "./CloseIcon";

import { Fragment, useEffect, useRef, useState } from "react";
import { useSiteSettings } from "./SiteSettingsProvider";
import { skinRemovalLabel } from "../services/serviceData";
import { sitePhoneHref, siteViberHref } from "@/lib/siteSettings";
import { preventNativeBookingSubmit, submitBookingFromClick } from "@/lib/bookingSubmission";
import { useBookingConfirmation } from "./useBookingConfirmation";
import { BookingHoursNotice, useBookingHours } from "./BookingHoursNotice";
import { formatBookingPhone } from "@/lib/bookingRequest";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import {
  PRICE_CALCULATOR_CHANGED_EVENT,
  PRICE_CALCULATOR_OPEN_EVENT,
  PRICE_CALCULATOR_STORAGE_KEY,
  readPriceCalculatorSelection,
} from "../prices/calculatorSelection";
import { useModalDialog } from "./useModalDialog";
import { TurnstileField } from "./TurnstileField";

const footerNavigation = [
  { href: "/services", label: "Послуги", key: "services" },
  { href: "/doctors", label: "Лікарі", key: "doctors" },
  { href: "/about", label: "Про центр", key: "about" },
  { href: "/prices", label: "Ціни", key: "prices" },
  { href: "/contacts", label: "Контакти", key: "contacts" },
];

const footerServiceLinks = [
  { href: "/services/lab", label: "Лабораторні дослідження" },
  { href: "/services/ct", label: "Комп’ютерна томографія" },
  { href: "/services/mri", label: "Магнітно-резонансна томографія" },
  { href: "/services/ultrasound", label: "Ультразвукова діагностика" },
  { href: "/services/consultation", label: "Лікарські консультації" },
  { href: "/services/screening-40", label: "Скринінг здоров’я 40+" },
];

const footerPatientLinks = [
  { href: "/patients/preparation", label: "Підготовка до обстежень" },
  { href: "/patients#results", label: "Як отримати результати" },
  { href: "/patients/faq", label: "Часті запитання" },
  { href: "/patients#benefits", label: "Пільги та знижки" },
];

const footerDoctorLinks = [
  { href: "/doctors?specialty=Сімейна медицина", label: "Сімейний лікар/терапевт" },
  { href: "/doctors?specialty=Педіатрія", label: "Дитячі лікарі" },
  { href: "/doctors?specialty=Кардіологія", label: "Кардіологія" },
  { href: "/doctors?specialty=Гінекологія", label: "Гінекологія" },
  { href: "/doctors?specialty=Урологія", label: "Урологія" },
];

type NavigationItem = {
  href: string;
  label: string;
  key: string;
  children?: Array<{ href: string; label: string }>;
};

const navigationForSpecialties = (doctorCategories: PublicDoctorCategory[]): NavigationItem[] => [
  {
    href: "/services",
    label: "Послуги",
    key: "services",
    children: [
      { href: "/services", label: "Усі послуги" },
      { href: "/services/lab", label: "Аналізи" },
      { href: "/services/ct", label: "КТ" },
      { href: "/services/mri", label: "МРТ" },
      { href: "/services/consultation", label: "Консультації лікарів" },
      { href: "/services/ultrasound", label: "УЗД" },
      { href: "/services/cardiology", label: "Кардіологія" },
      { href: "/services/holter", label: "Холтер" },
      { href: "/services/home-nurse", label: "Медсестра додому" },
      { href: "/services/family", label: "Сімейний лікар" },
      { href: "/services/screening-40", label: "Скринінг здоров’я 40+" },
      { href: "/services/wart-removal", label: skinRemovalLabel },
      { href: "/services/ear-piercing", label: "Проколювання вух" },
      { href: "/services/dermoscopy", label: "Дерматоскопія родимок" },
      { href: "/services/audiometry", label: "Аудіометрія" },
    ],
  },
  {
    href: "/doctors",
    label: "Лікарі",
    key: "doctors",
    children: [
      { href: "/doctors", label: "Усі категорії лікарів" },
      ...doctorCategories.map(({ label, displayLabel }) => ({
        href: `/doctors?specialty=${encodeURIComponent(label)}`,
        label: displayLabel ?? label,
      })),
    ],
  },
  {
    href: "/patients",
    label: "Пацієнтам",
    key: "patients",
    children: [
      { href: "/patients/preparation", label: "Підготовка до обстежень" },
      { href: "/patients#results", label: "Як отримати результати" },
      { href: "/patients/faq", label: "Часті запитання" },
      { href: "/patients#benefits", label: "Пільги та знижки" },
    ],
  },
  footerNavigation[3],
  footerNavigation[2],
  footerNavigation[4],
];

const HOME_SEARCH_OPEN_EVENT = "zdorova-rodyna-home-search-open";
const SITE_MENU_OPEN_EVENT = "zdorova-rodyna-site-menu-open";

function SupportIcon() {
  return (
          <svg
            className="header-support-figure"
            viewBox="0 0 60 54"
            aria-hidden="true"
          >
            <path
              className="header-support-headband"
              d="M5.9 30.5v-6C5.9 11.5 16.4 1.8 30 1.8c6 0 11.5 1.9 15.7 5.4l-3 3.8A18.7 18.7 0 0 0 30 6.8c-10.5 0-18.8 7.6-18.8 17.7v6H5.9Z"
            />
            <rect className="header-support-earpiece" x="4.2" y="26.8" width="8.6" height="14.4" rx="4.3" />
            <path
              className="header-support-earpiece"
              d="M47.2 26.8h4a4.3 4.3 0 0 1 4.3 4.3v5.8a4.3 4.3 0 0 1-4.3 4.3h-4V26.8Z"
            />
            <path
              className="header-support-hair"
              d="M15.5 26.1c0-10.1 6-16.4 14.4-16.4 8.5 0 14.5 6.3 14.5 16.4-6-.8-10.9-3.4-14.6-7.7-3.5 4.3-8.3 6.9-14.3 7.7Z"
            />
            <g className="header-support-eyes">
              <circle cx="24" cy="31.5" r="2.15" />
              <circle cx="36" cy="31.5" r="2.15" />
            </g>
            <path className="header-support-boom" d="M51 38.5c-1.7 6.8-7.6 10.6-14.8 10.6" />
            <rect className="header-support-mic" x="28.4" y="46.9" width="7.6" height="4.3" rx="2.15" />
            <g transform="translate(10 6.5) scale(.82)">
              <path
                className="header-support-heart"
                d="M48.7 5.5c-4.4 0-6.5 5-3.4 8.1l7 7 7-7c3.1-3.1.9-8.1-3.4-8.1-1.7 0-3 .8-3.6 1.9-.7-1.1-2-1.9-3.6-1.9Z"
              />
            </g>
          </svg>
  );
}

export function SiteHeader({ active, home = false, bookingHref = "/contacts#booking" }: { active?: string; home?: boolean; bookingHref?: string }) {
  const doctorCategories = usePublicDoctorSpecialties();
  const navigation = navigationForSpecialties(doctorCategories);
  const settings = useSiteSettings();
  const [heroPassed, setHeroPassed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [headerPlaceholderStyle, setHeaderPlaceholderStyle] = useState<CSSProperties>();
  const [openNavigationMenu, setOpenNavigationMenu] = useState<string | null>(null);
  const [supportOpen, setSupportOpen] = useState(false);
  const { currentHours, submittedHours, captureSubmissionHours } = useBookingHours(supportOpen);
  const [supportClosing, setSupportClosing] = useState(false);
  const [supportPhone, setSupportPhone] = useState("");
  const [supportError, setSupportError] = useState("");
  const [supportSubmitting, setSupportSubmitting] = useState(false);
  const [supportReference, setSupportReference] = useState("");
  const supportSubmitted = Boolean(supportReference);
  const [supportTurnstileToken, setSupportTurnstileToken] = useState("");
  const [selectedServiceCount, setSelectedServiceCount] = useState(0);
  const supportButtonRef = useRef<HTMLButtonElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const menuDialogRef = useRef<HTMLDivElement>(null);
  const navigationRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const supportDialogRef = useRef<HTMLDivElement>(null);
  const supportPhoneRef = useRef<HTMLInputElement>(null);
  const supportSubmittingRef = useRef(false);
  useBookingConfirmation(supportOpen ? supportReference : "", "callback");

  useEffect(() => {
    if (!home) return;
    const hero = document.getElementById("home-hero");
    if (!hero) return;
    const observer = new IntersectionObserver(([entry]) => {
      setHeroPassed(entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0));
    }, { rootMargin: `-${headerRef.current?.offsetHeight ?? 96}px 0px 0px 0px` });
    observer.observe(hero);
    return () => observer.disconnect();
  }, [home]);

  const closeSupport = () => {
    if (window.matchMedia("(max-width: 1080px), (prefers-reduced-motion: reduce)").matches) {
      setSupportOpen(false);
    } else {
      setSupportClosing(true);
    }
  };

  useEffect(() => {
    if (!supportClosing) return;
    const timer = window.setTimeout(() => {
      setSupportOpen(false);
      setSupportClosing(false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [supportClosing]);

  useModalDialog({
    open: menuOpen,
    dialogRef: menuDialogRef,
    onClose: () => setMenuOpen(false),
    initialFocusRef: menuButtonRef,
    restoreFocusRef: menuButtonRef,
  });

  useModalDialog({
    open: supportOpen,
    dialogRef: supportDialogRef,
    onClose: closeSupport,
    initialFocusRef: supportPhoneRef,
    restoreFocusRef: supportButtonRef,
  });

  useEffect(() => {
    const closeForSearch = () => setMenuOpen(false);
    window.addEventListener(HOME_SEARCH_OPEN_EVENT, closeForSearch);
    return () => window.removeEventListener(HOME_SEARCH_OPEN_EVENT, closeForSearch);
  }, []);

  const submitSupportCallback = async () => {
    if (supportSubmittingRef.current) return;
    setSupportError("");

    const phoneDigits = supportPhone.replace(/\D/g, "");

    if (phoneDigits.length !== 10 || !phoneDigits.startsWith("0") || /^0+$/.test(phoneDigits)) {
      setSupportError("Введіть 10 цифр номера, починаючи з 0.");
      return;
    }

    supportSubmittingRef.current = true;
    setSupportSubmitting(true);
    captureSubmissionHours();

    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Зворотний дзвінок",
          phone: `+38${phoneDigits}`,
          service: "Зворотний дзвінок",
          doctor: "",
          comment: "Заявка з форми швидкого зв’язку у шапці сайту.",
          website: "",
          source: "callback",
          consent: true,
          consentVersion: "callback-v1",
          turnstileToken: supportTurnstileToken,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        reference?: string;
        error?: string;
      };

      if (!response.ok || typeof payload.reference !== "string" || !payload.reference.trim()) {
        throw new Error(payload.error || "Не вдалося надіслати заявку.");
      }

      setSupportPhone("");
      setSupportReference(payload.reference);
    } catch (error) {
      setSupportError(
        error instanceof Error
          ? error.message
          : "Не вдалося надіслати заявку. Спробуйте ще раз.",
      );
    } finally {
      supportSubmittingRef.current = false;
      setSupportSubmitting(false);
    }
  };

  useEffect(() => {
    if (!menuOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) setOpenNavigationMenu(null);
  }, [menuOpen]);

  useEffect(() => {
    const desktopViewport = window.matchMedia("(min-width: 1081px)");
    const closeMobileMenu = () => {
      if (desktopViewport.matches) setMenuOpen(false);
    };
    desktopViewport.addEventListener("change", closeMobileMenu);
    return () => desktopViewport.removeEventListener("change", closeMobileMenu);
  }, []);

  useEffect(() => {
    if (!openNavigationMenu) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !navigationRef.current?.contains(event.target)) {
        setOpenNavigationMenu(null);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const toggle = navigationRef.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]');
      setOpenNavigationMenu(null);
      toggle?.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [openNavigationMenu]);

  useEffect(() => {
    if (!supportOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [supportOpen]);

  useEffect(() => {
    const updateSelectedServiceCount = () => {
      setSelectedServiceCount(readPriceCalculatorSelection().length);
    };
    const updateFromStorage = (event: StorageEvent) => {
      if (event.key === PRICE_CALCULATOR_STORAGE_KEY) {
        updateSelectedServiceCount();
      }
    };
    const updateFromSelection = (event: Event) => {
      const selectedIds = (event as CustomEvent<unknown>).detail;
      setSelectedServiceCount(
        Array.isArray(selectedIds)
          ? selectedIds.filter((id) => typeof id === "string").length
          : readPriceCalculatorSelection().length,
      );
    };

    updateSelectedServiceCount();
    window.addEventListener("storage", updateFromStorage);
    window.addEventListener(
      PRICE_CALCULATOR_CHANGED_EVENT,
      updateFromSelection,
    );

    return () => {
      window.removeEventListener("storage", updateFromStorage);
      window.removeEventListener(
        PRICE_CALCULATOR_CHANGED_EVENT,
        updateFromSelection,
      );
    };
  }, []);

  const header = (
    <>
      <div
        className={menuOpen ? "site-menu-backdrop is-visible" : "site-menu-backdrop"}
        aria-hidden="true"
        onClick={() => {
          setMenuOpen(false);
          setOpenNavigationMenu(null);
        }}
      />
      <header
        ref={headerRef}
        className={menuOpen ? "site-header inner-header is-menu-open" : "site-header inner-header"}
        role={menuOpen ? "dialog" : undefined}
        aria-modal={menuOpen ? "true" : undefined}
        aria-label={menuOpen ? "Меню сайту" : undefined}
        tabIndex={menuOpen ? -1 : undefined}
      >
      <Link className="logo" href="/" aria-label="Здорова Родина — на головну">
        <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: "absolute" }}>
          <defs>
            <filter id="brand-remove-white" colorInterpolationFilters="sRGB">
              {/* Keep the original artwork; only white pixels become transparent. */}
              <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  -1 -1 -1 0 3" />
              <feComposite in2="SourceGraphic" operator="in" />
            </filter>
          </defs>
        </svg>
        <Image
          src="/zdorova-rodyna-logo-cropped.png"
          style={{ filter: "url(#brand-remove-white)" }}
          alt="Здорова Родина — медичний центр"
          width={1800}
          height={361}
          sizes="(max-width: 720px) 210px, 270px"
          preload
          quality={90}
        />
      </Link>

      <nav
        ref={navigationRef}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpenNavigationMenu(null);
        }}
        className={menuOpen ? "main-nav is-open" : "main-nav"}
        aria-label="Основна навігація"
      >
        {navigation.map((item) =>
          item.children ? (
            <div
              className={openNavigationMenu === item.key ? "main-nav-group is-expanded" : "main-nav-group"}
              key={item.key}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse" && window.matchMedia("(min-width: 1081px) and (hover: hover)").matches) {
                  setOpenNavigationMenu(item.key);
                }
              }}
              onPointerLeave={(event) => {
                if (event.pointerType === "mouse" && window.matchMedia("(min-width: 1081px) and (hover: hover)").matches) {
                  setOpenNavigationMenu((currentMenu) => currentMenu === item.key ? null : currentMenu);
                }
              }}
            >
              <div className="main-nav-heading">
              <a className="main-nav-page-link" href={item.href} onClick={() => { setMenuOpen(false); setOpenNavigationMenu(null); }}>{item.label}</a>
              <button
                aria-label={item.label}
                className={active === item.key ? "main-nav-group-toggle is-active" : "main-nav-group-toggle"}
                type="button"
                aria-expanded={openNavigationMenu === item.key}
                aria-controls={`main-nav-submenu-${item.key}`}
                onClick={() =>
                  setOpenNavigationMenu((currentMenu) =>
                    currentMenu === item.key ? null : item.key,
                  )
                }
              >
                <span className="main-nav-mobile-label">{item.label}</span><span className="main-nav-chevron" aria-hidden="true" />
              </button>
              </div>
              <div
                className="main-nav-submenu"
                id={`main-nav-submenu-${item.key}`}
                aria-label={item.label}
              >
                <div className="main-nav-submenu-inner">
                  {item.children.map((child) => (
                    <a
                      href={child.href}
                      key={child.href}
                      onClick={() => {
                        setOpenNavigationMenu(null);
                        setMenuOpen(false);
                      }}
                    >
                      {child.label}
                    </a>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <a
              className={active === item.key ? "is-active" : undefined}
              href={item.href}
              key={item.key}
              onClick={() => setMenuOpen(false)}
            >
              <span className="main-nav-link-label">{item.label}</span>
            </a>
          ),
        )}
      </nav>

      <div className="header-actions">
        {selectedServiceCount ? (
          <a
            className="header-selection"
            href="/prices#calculator"
            aria-label={`Обрані послуги: ${selectedServiceCount}`}
            onClick={(event) => {
              setMenuOpen(false);

              event.preventDefault();
              window.requestAnimationFrame(() => {
                window.dispatchEvent(new CustomEvent(PRICE_CALCULATOR_OPEN_EVENT));
              });
            }}
          >
            <span className="header-selection-icon" aria-hidden="true">
              ✓
            </span>
            <span className="header-selection-label">Обрані послуги</span>
            <strong>{selectedServiceCount}</strong>
          </a>
        ) : null}
        <div className="header-contact-actions">
        {home ? (
          <div className="header-home-action">
            <a className={`header-home-phone${heroPassed ? " is-hidden" : ""}`} href={sitePhoneHref(settings.phone)} aria-hidden={heroPassed} tabIndex={heroPassed ? -1 : 0}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.69 2.79a2 2 0 0 1-.45 2.11L8.09 9.89a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.89.33 1.83.56 2.79.69A2 2 0 0 1 22 16.92Z" />
              </svg>
              <span>{settings.phone}</span>
            </a>
            <a className={`book-button header-book${heroPassed ? "" : " is-hidden"}`} href={bookingHref} aria-hidden={!heroPassed} tabIndex={heroPassed ? 0 : -1}>
              Записатися на прийом
            </a>
          </div>
        ) : (
          <a className="book-button header-book" href={bookingHref}>
            Записатися на прийом
          </a>
        )}
          <button
            type="button"
            className="header-support header-support-desktop"
            aria-label="Замовити дзвінок"
            title="Замовити дзвінок"
            aria-haspopup="dialog"
            aria-expanded={supportOpen}
            onClick={(event) => {
              supportButtonRef.current = event.currentTarget;
              setSupportClosing(false);
              setMenuOpen(false);
              setOpenNavigationMenu(null);
              setSupportError("");
              setSupportReference("");
              setSupportOpen(true);
            }}
          >
            <SupportIcon />
          </button>
        </div>
      </div>
      <div className="header-mobile-controls">
        <a
          className="header-mobile-call"
          href={sitePhoneHref(settings.phone)}
          aria-label={`Зателефонувати до медичного центру ${settings.phone}`}
          title={settings.phone}
        >
          <span className="header-mobile-call-icon" aria-hidden="true" />
        </a>
        <button
          ref={supportButtonRef}
          type="button"
          className="header-support"
          aria-label="Зв’язатися з адміністратором"
          aria-haspopup="dialog"
          aria-expanded={supportOpen}
          onClick={(event) => {
            supportButtonRef.current = event.currentTarget;
            setSupportClosing(false);
            setMenuOpen(false);
            setOpenNavigationMenu(null);
            setSupportError("");
            setSupportReference("");
            setSupportOpen(true);
          }}
        >
          <SupportIcon />
        </button>
        <button
          ref={menuButtonRef}
          className="menu-button"
          type="button"
          aria-label={menuOpen ? "Закрити меню" : "Відкрити меню"}
          aria-expanded={menuOpen}
          onClick={() => {
            const nextMenuOpen = !menuOpen;
            if (nextMenuOpen && headerRef.current) {
              // Reserve the original flow box while the active header is portalled.
              const rect = headerRef.current.getBoundingClientRect();
              const styles = window.getComputedStyle(headerRef.current);
              setHeaderPlaceholderStyle({
                boxSizing: "border-box",
                width: rect.width,
                height: rect.height,
                marginTop: styles.marginTop,
                marginRight: styles.marginRight,
                marginBottom: styles.marginBottom,
                marginLeft: styles.marginLeft,
              });
            }
            setMenuOpen(nextMenuOpen);
            if (nextMenuOpen) {
              window.dispatchEvent(new Event(SITE_MENU_OPEN_EVENT));
            }
          }}
        >
          <span />
          <span />
          <span />
        </button>
      </div>
      </header>
    </>
  );

  return (
    <>
      {menuOpen ? (
        <>
          <div className="site-header-placeholder" style={headerPlaceholderStyle} aria-hidden="true" />
          {createPortal(
            <div ref={menuDialogRef} className="site-menu-portal">
              {header}
            </div>,
            document.body,
          )}
        </>
      ) : header}

      {supportOpen ? createPortal(
        <div
          ref={supportDialogRef}
          className={`support-dialog-backdrop${supportClosing ? " is-closing" : ""}`}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeSupport();
          }}
        >
          <div className="mobile-overlay-dismiss" aria-hidden="true" onClick={closeSupport} />
          <section
            className="support-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Зворотний зв’язок"
            tabIndex={-1}
          >
            <button
              className="support-dialog-close"
              type="button"
              aria-label="Закрити вікно"
              onClick={closeSupport}
            >
              <CloseIcon />
            </button>

            {supportSubmitted ? (
              <div className="support-dialog-success" role="status">
                <span aria-hidden="true">✓</span>
                <strong>Заявку прийнято</strong>
                {submittedHours && submittedHours.state !== "open" ? <BookingHoursNotice value={submittedHours} confirmation /> : <p>Адміністратор зателефонує вам у робочий час: {settings.hours.join("; ")}.</p>}
                <button type="button" onClick={closeSupport}>
                  Готово
                </button>
              </div>
            ) : (
              <>
                <form className="support-callback-form" onSubmit={preventNativeBookingSubmit}>
                  <div className="support-dialog-intro">
                    <h2>Зворотний дзвінок</h2>
                    <p>Залиште номер — передзвонимо.</p>
                    {(!currentHours || currentHours.state === "open") && <div className="support-dialog-hours" aria-label={`Графік адміністраторів: ${settings.hours.join("; ")}`}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                        <circle cx="12" cy="12" r="8.5" />
                        <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <span>{settings.hours.join(" · ")}</span>
                    </div>}
                  </div>
                  <div className="support-phone-row">
                    <div
                      className={
                        supportError
                          ? "support-phone-field is-invalid"
                          : "support-phone-field"
                      }
                    >
                      <span className="support-phone-prefix">+38</span>
                      <input
                        ref={supportPhoneRef}
                        id="support-phone"
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        required
                        pattern="(?!000 000 00 00)0[0-9]{2} [0-9]{3} [0-9]{2} [0-9]{2}"
                        aria-label="Ваш номер телефону"
                        placeholder="(___) ___-__-__"
                        value={supportPhone}
                        aria-invalid={Boolean(supportError)}
                        aria-describedby={supportError ? "support-phone-error" : undefined}
                        onChange={(event) => {
                          setSupportPhone(formatBookingPhone(event.target.value));
                          if (supportError) setSupportError("");
                        }}
                        onInvalid={(event) => {
                          event.preventDefault();
                          setSupportError("Введіть 10 цифр номера, починаючи з 0.");
                          event.currentTarget.focus();
                        }}
                      />
                    </div>
                  </div>
                  {supportError ? (
                    <p className="support-phone-error" id="support-phone-error" role="alert">
                      {supportError}
                    </p>
                  ) : null}
                  <TurnstileField onToken={setSupportTurnstileToken} />
                  <BookingHoursNotice value={currentHours} />
                  <button
                    className="support-callback-submit"
                    type="submit"
                    onClick={(event) => submitBookingFromClick(event, submitSupportCallback)}
                    disabled={supportSubmitting}
                  >
                    {supportSubmitting ? "Надсилаємо…" : "Подзвоніть мені"}
                  </button>
                  <small className="support-consent-note">
                    Натискаючи кнопку, ви погоджуєтеся на обробку номера телефону
                    лише для зворотного дзвінка.
                  </small>
                </form>

                <div className="support-dialog-separator">
                  <span>Або зв’яжіться з нами</span>
                </div>

                <div className="support-contact-actions">
                  <a className="support-contact-link support-call-link" href={sitePhoneHref(settings.phone)}>
                    <Image
                      width={32}
                      height={32}
                      className="support-contact-icon support-call-icon"
                      src="/icons/phone.svg"
                      alt=""
                      aria-hidden="true"
                    />
                    <strong>Зателефонувати</strong>
                  </a>
                  <a
                    className="support-contact-link support-viber-link"
                    href={siteViberHref(settings.phone)}
                  >
                    <Image
                      width={32}
                      height={32}
                      className="support-contact-icon support-viber-icon"
                      src="/icons/viber.svg"
                      alt=""
                      aria-hidden="true"
                    />
                    <strong>Написати у Viber</strong>
                  </a>
                </div>
              </>
            )}
          </section>
        </div>,
        document.body,
      ) : null}
    </>
  );
}

export function SiteFooter() {
  const settings = useSiteSettings();
  const [openFooterSection, setOpenFooterSection] = useState<string | null>(null);

  const toggleFooterSection = (section: string) => {
    setOpenFooterSection((current) => current === section ? null : section);
  };

  return (
    <footer className="site-footer-minimal">
      <div className="footer-directory-grid">
        <section className="footer-brand-column">
          <div className="footer-brand">
            <Link className="footer-mark" href="/" aria-label="Здорова Родина — на головну">
              <Image
                src="/zdorova-rodyna-mark.jpg"
                alt=""
                width={2500}
                height={2500}
                sizes="72px"
                quality={90}
              />
            </Link>
            <div>
              <strong>Здорова Родина</strong>
              <p>Медичний центр у Рівному</p>
            </div>
          </div>
          <p className="footer-brand-note">
            Діагностика, лабораторія та консультації для всієї родини.
          </p>
          <div className="footer-socials" aria-label="Соціальні мережі">
            <div>
              {settings.facebookUrl && (<a
                className="footer-social-link"
                href={settings.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Здорова Родина у Facebook"
              >
                <svg
                  className="footer-social-icon footer-social-icon-facebook"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M13.7 21v-8h2.7l.4-3h-3.1V8.1c0-.9.3-1.5 1.6-1.5H17V3.9c-.8-.1-1.5-.2-2.3-.2-2.3 0-3.9 1.4-3.9 4.1V10H8.2v3h2.6v8h2.9Z" />
                </svg>
              </a>)}
              {settings.instagramUrl && (<a
                className="footer-social-link"
                href={settings.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Здорова Родина в Instagram"
              >
                <svg
                  className="footer-social-icon footer-social-icon-instagram"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  focusable="false"
                >
                  <rect x="3.75" y="3.75" width="16.5" height="16.5" rx="5" />
                  <circle cx="12" cy="12" r="3.65" />
                  <circle className="footer-social-icon-dot" cx="17.35" cy="6.8" r="1" />
                </svg>
              </a>)}
              {settings.tiktokUrl && (<a
                className="footer-social-link"
                href={settings.tiktokUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Здорова Родина в TikTok"
              >
                <svg className="footer-social-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                  <path d="M14 3h3a5 5 0 0 0 4 4.8v3a8 8 0 0 1-4-1.4V16a6 6 0 1 1-6-6v3a3 3 0 1 0 3 3V3Z" />
                </svg>
              </a>)}
              {settings.threadsUrl && (<a
                className="footer-social-link"
                href={settings.threadsUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Здорова Родина у Threads"
              >
                <svg className="footer-social-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                  <path d="M19.3 8.3C18.4 4.5 16 2.5 12 2.5c-5.7 0-8.5 3.7-8.5 9.5s2.8 9.5 8.5 9.5c4.5 0 7.8-2.5 7.8-6 0-3.2-2.7-5.4-6.5-5.4-3.4 0-5.3 1.6-5.3 3.8 0 1.8 1.4 3 3.3 3 2.7 0 4-2.3 4-6.1 0-3-1.3-4.6-3.5-4.6-1.4 0-2.5.5-3.2 1.6" />
                </svg>
              </a>)}
            </div>
          </div>
        </section>

        <section className={`footer-directory-column${openFooterSection === "services" ? " is-open" : ""}`}>
          <h2><Link href="/services">Послуги</Link></h2>
          <button
            className="footer-mobile-section-toggle" aria-label="Розгорнути підрозділи"
            type="button"
            aria-expanded={openFooterSection === "services"}
            aria-controls="footer-services-links"
            onClick={() => toggleFooterSection("services")}
          >
            <span>Послуги</span><span className="footer-toggle-icon" aria-hidden="true" />
          </button>
          <nav id="footer-services-links" aria-label="Послуги">
            {footerServiceLinks.map((item) => (
              <Link href={item.href} key={item.href}>{item.label}</Link>
            ))}
            <Link className="footer-inline-more" href="/services">Усі послуги</Link>
          </nav>
        </section>

        <section className={`footer-directory-column${openFooterSection === "doctors" ? " is-open" : ""}`}>
          <h2><Link href="/doctors">Лікарі</Link></h2>
          <button
            className="footer-mobile-section-toggle" aria-label="Розгорнути підрозділи"
            type="button"
            aria-expanded={openFooterSection === "doctors"}
            aria-controls="footer-doctor-links"
            onClick={() => toggleFooterSection("doctors")}
          >
            <span>Лікарі</span><span className="footer-toggle-icon" aria-hidden="true" />
          </button>
          <nav id="footer-doctor-links" aria-label="Лікарі за напрямами">
            {footerDoctorLinks.map((item) => (
              <Link href={item.href} key={item.href}>{item.label}</Link>
            ))}
            <Link className="footer-inline-more" href="/doctors">Усі лікарі</Link>
          </nav>
        </section>

        <section className={`footer-directory-column${openFooterSection === "patients" ? " is-open" : ""}`}>
          <h2><Link href="/patients">Пацієнтам</Link></h2>
          <button
            className="footer-mobile-section-toggle" aria-label="Розгорнути підрозділи"
            type="button"
            aria-expanded={openFooterSection === "patients"}
            aria-controls="footer-patient-links"
            onClick={() => toggleFooterSection("patients")}
          >
            <span>Пацієнтам</span><span className="footer-toggle-icon" aria-hidden="true" />
          </button>
          <nav id="footer-patient-links" aria-label="Інформація пацієнтам">
            {footerPatientLinks.map((item) => (
              <Link href={item.href} key={item.href}>{item.label}</Link>
            ))}
          </nav>
        </section>

        <section className={`footer-directory-column${openFooterSection === "about" ? " is-open" : ""}`}>
          <h2><Link href="/about">Про центр</Link></h2>
          <button
            className="footer-mobile-section-toggle" aria-label="Розгорнути підрозділи"
            type="button"
            aria-expanded={openFooterSection === "about"}
            aria-controls="footer-about-links"
            onClick={() => toggleFooterSection("about")}
          >
            <span>Про центр</span><span className="footer-toggle-icon" aria-hidden="true" />
          </button>
          <nav id="footer-about-links" aria-label="Про медичний центр">
            <Link href="/about">Про Здорову Родину</Link>
            <Link href="/contacts">Наші відділення</Link>
            <Link href="/prices">Вартість послуг</Link>
          </nav>
        </section>

        <section className="footer-directory-column footer-contact-column">
          <h2><Link href="/contacts">Контакти</Link></h2>
          <div className="footer-contact-list">
            <a href={sitePhoneHref(settings.phone)}>{settings.phone}</a>
            <a href={`mailto:${settings.email}`}>{settings.email}</a>
            <Link href="/contacts">
              {settings.address}
            </Link>
            <p>{settings.hours.map((line, index) => <Fragment key={`${index}-${line}`}>{index > 0 && <br />}{line}</Fragment>)}</p>
          </div>
        </section>
      </div>

      <p className="footer-copyright">© 2026 Медичний центр «Здорова Родина»</p>
    </footer>
  );
}
