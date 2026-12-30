"use client";
import { CalculatorSelectionIcon } from "./CalculatorSelectionIcon";
import { CloseIcon as SearchCloseIcon } from "./CloseIcon";
import { useSiteSettings } from "./SiteSettingsProvider";
import { sitePhoneHref } from "@/lib/siteSettings";

import Image from "next/image";
import { canOptimizeImage, resolveImageSource } from "../../lib/imageSource";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  addPriceCalculatorSelection,
  PRICE_CALCULATOR_CHANGED_EVENT,
  PRICE_CALCULATOR_OPEN_EVENT,
  PRICE_CALCULATOR_STORAGE_KEY,
  readPriceCalculatorSelection,
  removePriceCalculatorSelection,
} from "../prices/calculatorSelection";
import type { PriceItem } from "../prices/priceData";
import { scoreStudySearch } from "../search/studySearch";
import {
  normalizeMedicalSearch,
  medicalHighlightParts,
  scoreMedicalSearch,
  compareStudyMatches,
} from "../search/medicalSearch";
import { useModalDialog } from "./useModalDialog";

const HOME_SEARCH_OPEN_EVENT = "zdorova-rodyna-home-search-open";
const SITE_MENU_OPEN_EVENT = "zdorova-rodyna-site-menu-open";

export type HomeSearchItem = {
  id: string;
  kind: "service" | "doctor" | "price" | "location";
  title: string;
  meta: string;
  href: string;
  actionHref: string;
  keywords?: string;
  ultrasound?: Pick<PriceItem, "category" | "aliases">;
  searchIdentity?: string;
  isLaboratoryAnalysis?: boolean;
  amount?: number;
  turnaround?: string;
  imageUrl?: string;
};

const groupLabels: Record<HomeSearchItem["kind"], string> = {
  service: "Послуги",
  doctor: "Лікарі",
  price: "Дослідження",
  location: "Відділення",
};

const groupOrder: HomeSearchItem["kind"][] = [
  "service",
  "doctor",
  "price",
  "location",
];

const laboratoryGroupOrder: HomeSearchItem["kind"][] = ["price", "service"];
const laboratoryServiceIds = new Set(["lab", "home-nurse"]);
const laboratoryQueries = new Set([
  "аналіз", "аналізи", "анализ", "анализы",
  "лабораторні аналізи", "лабораторні дослідження", "лабораторные анализы",
]);
const laboratoryPricesHref = "/prices?category=analyses#price-calculator";

const groupAllLinks: Record<HomeSearchItem["kind"], string> = {
  service: "/services",
  doctor: "/doctors",
  price: "/prices",
  location: "/contacts",
};

const groupAllLabels: Record<HomeSearchItem["kind"], string> = {
  service: "Переглянути всі",
  doctor: "Переглянути всіх",
  price: "Переглянути всі",
  location: "Переглянути всі",
};

const suggestions = ["КТ", "МРТ", "УЗД", "Аналізи", "Аналізи вдома"];
const searchExamples = [
  "УЗД коліна",
  "Уролог",
  "Феритин",
  "МРТ хребта",
  "Володимира Стельмаха 18м",
  "КТ серця",
  "Кардіолог",
];

function SearchExamples() {
  const hintRef = useRef<HTMLSpanElement>(null);
  const [text, setText] = useState(searchExamples[0]);

  useEffect(() => {
    const hint = hintRef.current;
    if (!hint) return;

    let index = 0;
    let length = searchExamples[0].length;
    let erasing = true;
    let timer: number;
    let inView = false;

    const schedule = () => {
      window.clearTimeout(timer);
      if (!inView || document.hidden) return;
      const complete = length === searchExamples[index].length;
      const delay = complete ? 1500 : length === 0 ? 120 : erasing ? 25 : 55;
      timer = window.setTimeout(step, delay);
    };

    function step() {
      const example = searchExamples[index];
      length += erasing ? -1 : 1;
      setText(example.slice(0, length));
      if (length === 0) {
        index = (index + 1) % searchExamples.length;
        erasing = false;
      } else if (length === example.length) {
        erasing = true;
      }
      schedule();
    }

    // The hint also leaves the viewport when reduced motion hides it.
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      schedule();
    });
    observer.observe(hint);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, []);

  return (
    <span className="home-search-examples" ref={hintRef} aria-hidden="true">
      {text}
    </span>
  );
}

function scoreHomeSearchItem(query: string, item: HomeSearchItem) {
  if (item.ultrasound) {
    return scoreStudySearch(query, {
      id: item.id,
      name: item.title,
      categoryLabel: item.meta,
      ...item.ultrasound,
    });
  }
  return scoreMedicalSearch(query, item.title, `${item.meta} ${item.keywords ?? ""}`);
}

function SearchHighlight({ text, query }: { text: string; query: string }) {
  return <>{medicalHighlightParts(text, query).map((part, index) => part.matched ? <mark key={index}>{part.text}</mark> : part.text)}</>;
}

const countNoun = (count: number, forms: [string, string, string]) => {
  const lastTwo = count % 100;
  if (lastTwo >= 11 && lastTwo <= 14) return forms[2];
  const last = count % 10;
  return last === 1 ? forms[0] : last >= 2 && last <= 4 ? forms[1] : forms[2];
};
const formatPrice = (amount: number) =>
  `${new Intl.NumberFormat("uk-UA").format(amount)} ₴`;

function SearchResultLink({ item, onClick }: { item: HomeSearchItem; onClick: () => void }) {
  const isBooking = item.kind === "doctor" && !item.actionHref.startsWith("tel:");
  const label = isBooking ? "Записатися"
    : item.kind === "doctor" ? "Зателефонувати"
    : item.kind === "service" ? "Переглянути"
    : "Детальніше";

  return (
    <Link
      className={isBooking ? "book-button" : "home-search-result-action"}
      href={item.actionHref}
      onClick={onClick}
    >
      {label}
    </Link>
  );
}

export function HomeSearch({ items }: { items: HomeSearchItem[] }) {
  const settings = useSiteSettings();
  const [query, setQuery] = useState("");
  const normalizedQuery = normalizeMedicalSearch(query);
  const isLaboratoryQuery = laboratoryQueries.has(normalizedQuery);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedPriceIds, setSelectedPriceIds] = useState<string[]>([]);
  const [mobileViewport, setMobileViewport] = useState(false);
  const shellRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const suppressRestoredFocusRef = useRef(false);

  const closeSearch = useCallback(() => {
    if (isOpen && mobileViewport) suppressRestoredFocusRef.current = true;
    setIsOpen(false);
  }, [isOpen, mobileViewport]);

  useModalDialog({
    open: isOpen && mobileViewport,
    dialogRef: panelRef,
    onClose: closeSearch,
    initialFocusRef: mobileInputRef,
    restoreFocusRef: desktopInputRef,
  });

  useEffect(() => {
    if (!isOpen || mobileViewport) {
      document.body.classList.remove("home-search-open");
      return;
    }

    document.body.classList.add("home-search-open");
    return () => document.body.classList.remove("home-search-open");
  }, [isOpen, mobileViewport]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 720px)");
    const updateViewport = () => setMobileViewport(media.matches);
    updateViewport();
    media.addEventListener("change", updateViewport);
    return () => media.removeEventListener("change", updateViewport);
  }, []);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const shell = shellRef.current;
    if (!isOpen || !panel || !shell) return;

    // The desktop dropdown starts below the field. The mobile overlay uses
    // the whole visible viewport, including when the keyboard is open.
    const viewport = window.visualViewport;
    const fitPanel = () => {
      const visible = viewport?.scale === 1 ? viewport : null;
      const height = visible?.height ?? window.innerHeight;
      const offset = visible?.offsetTop ?? 0;
      const space = mobileViewport ? height : height + offset - shell.getBoundingClientRect().bottom;
      panel.style.setProperty("--search-available-height", `${Math.floor(space)}px`);
      if (mobileViewport) panel.style.setProperty("--search-viewport-top", `${offset}px`);
    };

    fitPanel();
    const observer = new ResizeObserver(fitPanel);
    observer.observe(shell);
    window.addEventListener("scroll", fitPanel, { passive: true });
    window.addEventListener("resize", fitPanel);
    viewport?.addEventListener("scroll", fitPanel);
    viewport?.addEventListener("resize", fitPanel);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", fitPanel);
      window.removeEventListener("resize", fitPanel);
      viewport?.removeEventListener("scroll", fitPanel);
      viewport?.removeEventListener("resize", fitPanel);
    };
  }, [isOpen, mobileViewport]);

  const groups = useMemo(() => {
    const kinds = isLaboratoryQuery ? laboratoryGroupOrder : groupOrder;
    const resultGroups = kinds
      .map((kind) => {
        const ranked = items
          .filter((item) => {
            if (item.kind !== kind) return false;
            if (!isLaboratoryQuery) return true;
            return kind === "price" ? item.isLaboratoryAnalysis : laboratoryServiceIds.has(item.id);
          })
          .map((item, index) => ({
            item,
            index,
            score: normalizedQuery && !isLaboratoryQuery
              ? scoreHomeSearchItem(normalizedQuery, item)
              : 1,
          }))
          .filter((match) => match.score > 0);
        if (normalizedQuery && !isLaboratoryQuery) {
          ranked.sort(kind === "price" ? compareStudyMatches : (first, second) => second.score - first.score);
        }
        const matches = ranked.map((match) => match.item);

        const uniqueMatches = kind === "price" && normalizedQuery
          ? [...matches.reduce((unique, item) => {
              const key = item.searchIdentity ?? item.id;
              const previous = unique.get(key);
              if (!previous || (!selectedPriceIds.includes(previous.id) && selectedPriceIds.includes(item.id))) unique.set(key, item);
              return unique;
            }, new Map<string, HomeSearchItem>()).values()]
          : matches;
        const topScore = ranked[0]?.score ?? 0;
        return { kind, topScore, total: uniqueMatches.length, items: uniqueMatches.slice(0, normalizedQuery ? 5 : kind === "service" ? 3 : 0) };
      })
      .filter((group) => group.items.length > 0);
    return isLaboratoryQuery ? resultGroups : resultGroups.sort((a, b) => b.topScore - a.topScore);
  }, [items, normalizedQuery, isLaboratoryQuery, selectedPriceIds]);

  const resultCount = groups.reduce(
    (count, group) => count + group.items.length,
    0,
  );
  const totalCount = groups.reduce((count, group) => count + group.total, 0);
  const priceResultsHref = isLaboratoryQuery
    ? laboratoryPricesHref
    : normalizedQuery && groups.some(group => group.kind === "price")
      ? `/prices?search=${encodeURIComponent(query)}`
      : "/prices";
  const selectedAmount = items.filter((item) => item.kind === "price" && selectedPriceIds.includes(item.id))
    .reduce((sum, item) => sum + (item.amount ?? 0), 0);

  const openSearch = () => {
    if (suppressRestoredFocusRef.current) {
      suppressRestoredFocusRef.current = false;
      return;
    }

    setIsOpen(true);
    window.dispatchEvent(new Event(HOME_SEARCH_OPEN_EVENT));
  };

  useEffect(() => {
    const closeForMenu = () => closeSearch();
    const updateFromStorage = (event: StorageEvent) => {
      if (event.key === PRICE_CALCULATOR_STORAGE_KEY || event.key === null) {
        setSelectedPriceIds(readPriceCalculatorSelection());
      }
    };
    const updateSelectedPrices = (event: Event) => {
      const selectedIds = (event as CustomEvent<unknown>).detail;
      setSelectedPriceIds(
        Array.isArray(selectedIds)
          ? selectedIds.filter((id): id is string => typeof id === "string")
          : readPriceCalculatorSelection(),
      );
    };

    setSelectedPriceIds(readPriceCalculatorSelection());
    window.addEventListener("storage", updateFromStorage);
    window.addEventListener(SITE_MENU_OPEN_EVENT, closeForMenu);
    window.addEventListener(
      PRICE_CALCULATOR_CHANGED_EVENT,
      updateSelectedPrices,
    );
    return () => {
      window.removeEventListener("storage", updateFromStorage);
      window.removeEventListener(SITE_MENU_OPEN_EVENT, closeForMenu);
      window.removeEventListener(
        PRICE_CALCULATOR_CHANGED_EVENT,
        updateSelectedPrices,
      );
    };
  }, [closeSearch]);

  useEffect(() => {
    if (!isOpen) return;

    const focusTimer = window.setTimeout(() => {
      if (window.matchMedia("(max-width: 720px)").matches) {
        mobileInputRef.current?.focus();
      }
    }, 80);

    const handlePointerDown = (event: PointerEvent) => {
      if (
        !window.matchMedia("(max-width: 720px)").matches &&
        shellRef.current &&
        !shellRef.current.contains(event.target as Node)
      ) {
        closeSearch();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeSearch();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeSearch, isOpen]);

  useEffect(() => {
    if (!isOpen || !window.matchMedia("(max-width: 720px)").matches) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!normalizedQuery) {
      openSearch();
      return;
    }

    const allResults = groups.flatMap((group) => group.items);
    const destination = allResults[0];

    if (destination) {
      window.location.assign(destination.href);
      return;
    }

    panelRef.current?.scrollTo({ top: 0, left: 0, behavior: "auto" });
    openSearch();
  };

  const chooseSuggestion = (suggestion: string) => {
    panelRef.current?.scrollTo({ top: 0, left: 0, behavior: "auto" });
    setQuery(suggestion);
    openSearch();
  };

  const updateQuery = (value: string) => {
    panelRef.current?.scrollTo({ top: 0, left: 0, behavior: "auto" });
    setQuery(value);
  };

  const clearQuery = (input: "desktop" | "mobile") => {
    updateQuery("");
    openSearch();
    window.requestAnimationFrame(() => {
      (input === "mobile" ? mobileInputRef : desktopInputRef).current?.focus();
    });
  };

  const togglePrice = (itemId: string) => {
    setSelectedPriceIds(
      selectedPriceIds.includes(itemId)
        ? removePriceCalculatorSelection(itemId)
        : addPriceCalculatorSelection(itemId),
    );
  };

  const openCalculator = () => {
    if (selectedPriceIds.length === 0) return;

    closeSearch();
    window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event(PRICE_CALCULATOR_OPEN_EVENT));
    });
  };

  return (
    <section
      className={`home-search-shell${isOpen ? " is-open" : ""}`}
      ref={shellRef}
      aria-label="Пошук по сайту"
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        const links = Array.from(panelRef.current?.querySelectorAll<HTMLAnchorElement>(".home-search-result-main") ?? []);
        if (!links.length) return;
        event.preventDefault();
        const current = links.indexOf(document.activeElement as HTMLAnchorElement);
        const next = current < 0 ? (event.key === "ArrowDown" ? 0 : links.length - 1)
          : (current + (event.key === "ArrowDown" ? 1 : -1) + links.length) % links.length;
        links[next].focus();
        links[next].scrollIntoView({ block: "nearest" });
      }}
    >
      {isOpen ? (
        <div
          className="home-search-backdrop"
          aria-hidden="true"
          onPointerDown={closeSearch}
        />
      ) : null}
      <form className="home-search-bar" role="search" onSubmit={submit}>
        <span className="home-search-icon" aria-hidden="true" />
        <label className="home-search-label" htmlFor="home-search-input">
          <strong>Знайти потрібне</strong>
        </label>
        <div className="home-search-field">
          <input
            id="home-search-input"
            ref={desktopInputRef}
            value={query}
            onChange={(event) => {
              updateQuery(event.target.value);
              openSearch();
            }}
            onClick={openSearch}
            onFocus={openSearch}
            placeholder={mobileViewport ? "Послуга, лікар або аналіз" : "Послуга, лікар, аналіз або відділення"}
            autoComplete="off"
            aria-controls="home-search-results"
          />
          {!isOpen && !query && <SearchExamples />}
        </div>
        {query ? (
          <button
            type="button"
            className="home-search-clear home-search-clear--desktop"
            onClick={() => clearQuery("desktop")}
            aria-label="Очистити пошук"
          >
            <SearchCloseIcon />
          </button>
        ) : null}
      </form>


      {isOpen ? (
        <div
          className="home-search-panel"
          id="home-search-results"
          ref={panelRef}
          role={mobileViewport ? "dialog" : "region"}
          aria-modal={mobileViewport ? "true" : undefined}
          aria-label={mobileViewport ? "Пошук по сайту" : "Результати пошуку"}
          tabIndex={-1}
        >
          <div className="home-search-mobile-head">
            <form role="search" onSubmit={submit}>
              <span className="home-search-icon" aria-hidden="true" />
              <input
                ref={mobileInputRef}
                value={query}
                onChange={(event) => updateQuery(event.target.value)}
                placeholder="Що потрібно знайти?"
                aria-label="Пошук по сайту"
                autoComplete="off"
              />
              {query ? (
                <button
                  type="button"
                  className="home-search-clear home-search-clear--mobile"
                  onClick={() => clearQuery("mobile")}
                  aria-label="Очистити пошук"
                >
                  <SearchCloseIcon />
                </button>
              ) : null}
            </form>
            <button
              type="button"
              className="home-search-close"
              onClick={closeSearch}
              aria-label="Закрити пошук"
            >
              <SearchCloseIcon />
            </button>
          </div>

          <div className="home-search-suggestions" aria-label="Швидкий пошук">
            <span>Часто шукають</span>
            <div>
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => chooseSuggestion(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>

          <p className="sr-only" aria-live="polite">
            {query ? `Знайдено ${totalCount} ${countNoun(totalCount, groups.every((group) => group.kind === "price") ? ["дослідження", "дослідження", "досліджень"] : ["результат", "результати", "результатів"])}` : "Основні напрями"}
          </p>

          {groups.length ? (
            <div className="home-search-groups">
              {groups.map((group) => (
                <section className="home-search-group" key={group.kind}>
                  <h2>{isLaboratoryQuery && group.kind === "price" ? "Лабораторні дослідження" : groupLabels[group.kind]} {query ? <small>{`Знайдено ${group.total} ${countNoun(group.total, group.kind === "price" ? ["дослідження", "дослідження", "досліджень"] : ["результат", "результати", "результатів"])}, ${group.total > group.items.length ? `показано перші ${group.items.length}` : "показано всі"}`}</small> : null}</h2>
                  <div className="home-search-results-list">
                    {group.items.map((item) => (
                      <article className="home-search-result" key={`${item.kind}-${item.id}`}>
                        <Link
                          className={`home-search-result-main${
                            item.kind === "doctor" ? " has-photo" : ""
                          }`}
                          href={item.href}
                          onClick={closeSearch}
                        >
                          {item.kind === "doctor" ? (
                            <span className="home-search-result-mark is-doctor">
                              {item.imageUrl ? (
                                <Image
                                  src={resolveImageSource(item.imageUrl)} unoptimized={!canOptimizeImage(item.imageUrl)}
                                  alt=""
                                  width={42}
                                  height={42}
                                  quality={85}
                                />
                              ) : (
                                item.title
                                  .split(" ")
                                  .slice(0, 2)
                                  .map((part) => part[0])
                                  .join("")
                              )}
                            </span>
                          ) : null}
                          <span className="home-search-result-copy">
                            <strong><SearchHighlight text={item.title} query={query} /></strong>
                            {/з контрастуванням/i.test(item.title) ? <small className="home-search-contrast">З контрастуванням</small> : null}
                            <small><SearchHighlight text={item.meta} query={query} /></small>
                            {item.turnaround ? (
                              <small className="home-search-turnaround">
                                Термін: {item.turnaround}
                              </small>
                            ) : null}
                          </span>
                          {typeof item.amount === "number" ? (
                            <b className="home-search-price">{formatPrice(item.amount)}</b>
                          ) : null}
                        </Link>
                        {item.kind === "price" ? (
                          <button
                            type="button"
                            className={`home-search-result-action is-add${
                              selectedPriceIds.includes(item.id) ? " is-added" : ""
                            }`}
                            aria-pressed={selectedPriceIds.includes(item.id)}
                            onClick={() => togglePrice(item.id)}
                            aria-label={
                              selectedPriceIds.includes(item.id)
                                ? `Видалити ${item.title} з калькулятора`
                                : `Додати ${item.title} до калькулятора`
                            }
                          >
                            <CalculatorSelectionIcon />
                          </button>
                        ) : (
                          <SearchResultLink item={item} onClick={closeSearch} />
                        )}
                      </article>
                    ))}
                  </div>
                  <Link
                    className="home-search-group-all"
                    href={
                      group.kind === "price"
                        ? priceResultsHref
                        : group.kind === "doctor" && normalizedQuery
                          ? `/doctors?search=${encodeURIComponent(query)}`
                          : groupAllLinks[group.kind]
                    }
                    onClick={closeSearch}
                  >
                    {isLaboratoryQuery && group.kind === "service" ? "Усі послуги" : groupAllLabels[group.kind]}
                  </Link>
                </section>
              ))}
            </div>
          ) : (
            <div className="home-search-empty">
              <strong>Нічого не знайшли за цим запитом</strong>
              <p>Спробуйте коротшу назву або зверніться до адміністратора.</p>
              <a className="home-search-admin-call" href={sitePhoneHref(settings.phone)} onClick={closeSearch}>
                Зателефонувати адміністратору
              </a>
            </div>
          )}

          <div className={`home-search-footer${selectedPriceIds.length ? " has-calculator" : ""}`}>
            <span>{selectedPriceIds.length ? `Обрано: ${selectedPriceIds.length} · ${formatPrice(selectedAmount)} (без доплат CITO)` : query ? `Показано ${resultCount} із ${totalCount} знайдених` : "Оберіть напрям або введіть запит"}</span>
            {selectedPriceIds.length ? (
              <button className="home-search-calculator-cta" type="button" onClick={openCalculator}>
                <span>Переглянути обране</span>
                <strong aria-label={`Обрано досліджень: ${selectedPriceIds.length}`}>
                  {selectedPriceIds.length}
                </strong>
              </button>
            ) : (
              <Link href={priceResultsHref}>
                Переглянути весь прайс
              </Link>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
