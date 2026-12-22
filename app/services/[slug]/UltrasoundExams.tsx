"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { compareJointNames, getUltrasoundZones, inUltrasoundZone, matchesUltrasoundSearch, type UltrasoundItem, type UltrasoundZoneId } from "@/lib/ultrasoundZones";
import { UltrasoundZonePicker } from "../../components/UltrasoundZonePicker";
import { UltrasoundPriceList } from "./UltrasoundPriceList";
import shared from "./CtServicePage.module.css";
import styles from "./UltrasoundExams.module.css";

type Study = UltrasoundItem & { amount: number };
const anchor = "#ultrasound-prices";

// Use the same CT illustrations where the anatomy matches. Other illustrations
// are keyed to the 3 × 4 sheet by zone, independent of which studies are active.
type AreaDetails = { text: string } & ({ ct: string } | { tile: string });
const areaDetails: Record<UltrasoundZoneId | "all", AreaDetails> = {
  abdomen: { ct: "abdomen", text: "Органи живота, еластографія печінки та селезінки." },
  kidneys: { tile: "50% 0%", text: "Нирки, наднирники та сечовий міхур." },
  thyroid: { tile: "100% 0%", text: "Звичайне УЗД або УЗД з еластографією." },
  breast: { tile: "0% 33.333%", text: "Молочні залози у жінок і грудні залози у чоловіків." },
  gynecology: { tile: "50% 33.333%", text: "Органи малого таза, ранні терміни вагітності та фолікулометрія." },
  urology: { tile: "100% 33.333%", text: "Передміхурова залоза та органи калитки." },
  joints: { ct: "bones", text: "Колінні, плечові, кульшові та інші суглоби." },
  vessels: { ct: "angiography", text: "Доплерографія артерій і вен шиї та кінцівок." },
  tissues: { tile: "100% 66.667%", text: "М’які тканини, шийні, пахвові та пахові лімфовузли." },
  heart: { ct: "heart", text: "Ехокардіографія (ЕхоКГ)." },
  other: { ct: "chest", text: "Слинні залози, плевральна порожнина та інші обстеження." },
  all: { tile: "100% 100%", text: "Повний перелік обстежень, ціни та підготовка до УЗД." },
};

function studyCount(count: number) {
  const form = new Intl.PluralRules("uk").select(count);
  return count + (form === "one" || form === "few" ? " дослідження" : " досліджень");
}

export function UltrasoundExams({ items }: { items: Study[] }) {
  const zones = useMemo(() => getUltrasoundZones(items), [items]);
  const [zone, setZone] = useState("");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const prices = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const selected = zones.find(area => area.id === zone)?.id ?? "";
  const results = useMemo(() => {
    const filtered = items.filter(item => inUltrasoundZone(item, selected)
      && (!query.trim() || matchesUltrasoundSearch(item, query)));
    // Keep one-sided and bilateral examinations together even if added months apart.
    return selected === "joints" ? filtered.sort((a, b) => compareJointNames(a.name, b.name)) : filtered;
  }, [items, selected, query]);

  function openPrices(id: string, scroll: boolean) {
    setZone(id);
    setQuery("");
    setShowAll(!id);
    if (scroll) requestAnimationFrame(() => {
      prices.current?.focus({ preventScroll: true });
      prices.current?.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }

  useEffect(() => {
    function readHash() {
      const hash = window.location.hash;
      if (!hash || hash === anchor) {
        setZone("");
        setQuery("");
        setShowAll(false);
        return;
      }
      if (!hash.startsWith(anchor + "-")) return;
      const id = hash.slice(anchor.length + 1);
      if (id === "all" || zones.some(area => area.id === id)) {
        openPrices(id === "all" ? "" : id, true);
      }
    }
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, [zones]);

  function chooseZone(id: string) {
    openPrices(id, false);
    window.history.replaceState(window.history.state, "", anchor + "-" + (id || "all"));
  }

  if (!items.length) return null;
  const cards = [...zones, { id: "" as const, label: "Усі дослідження", count: items.length }];
  return <>
    <section className={`${shared.page} ${styles.areas}`} id="ultrasound-areas" aria-labelledby="ultrasound-areas-title">
      <header className={shared.sectionTitle}>
        <h2 id="ultrasound-areas-title">Що можна обстежити на УЗД</h2>
        <p>Оберіть зону, щоб переглянути дослідження, ціни та підготовку.</p>
      </header>
      <div className={shared.areaGrid}>
        {cards.map((area, index) => {
          const id = area.id || "all";
          const detail = areaDetails[id];
          const href = anchor + "-" + id;
          return <a key={id} className={shared.areaCard} data-area={id} href={href}
            aria-label={`${area.label}, ${studyCount(area.count)}. Переглянути ціни`}
            onClick={event => {
              if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && window.location.hash === href) {
                event.preventDefault();
                openPrices(area.id, true);
              }
            }}>
            <div className={`${shared.areaArtwork} ${styles.artwork}`} aria-hidden="true">
              {"ct" in detail ? (
                <Image src={`/ct-area-cards/${detail.ct}.webp`} alt="" fill quality={85}
                  sizes="(max-width: 760px) calc(100vw - 28px), (max-width: 1100px) calc(50vw - 27px), (max-width: 1288px) calc(33.33vw - 21.33px), 408px" />
              ) : (
                <span className={styles.tile} style={{ backgroundPosition: detail.tile }} />
              )}
            </div>
            <div className={`${shared.areaContent} ${styles.content}`}>
              <span className={shared.areaNumber} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              <h3>{area.label}</h3>
              <p>{detail.text}</p>
            </div>
          </a>;
        })}
      </div>
    </section>
    <section ref={prices} className={`ultrasound-price-list ${shared.page} ${styles.prices}`}
      id="ultrasound-prices" aria-labelledby="ultrasound-prices-title" tabIndex={-1}>
      <header className={shared.sectionTitle}>
        <h2 id="ultrasound-prices-title">Ціна та запис на УЗД</h2>
        <p>Як підготуватися до обстеження, дивіться в розділі «Детальніше».</p>
      </header>
      <UltrasoundZonePicker zones={zones} total={items.length} value={selected} onChange={chooseZone} />
      <div className={styles.search}>
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round">
          <circle cx="10" cy="10" r="7.25" /><path d="m15.5 15.5 6 6" />
        </svg>
        <input type="search" ref={search} value={query} onChange={event => setQuery(event.target.value)}
          aria-label="Пошук дослідження УЗД" placeholder={selected === "joints" ? "Коліно, плече, кисть…" : "Пошук за назвою обстеження"} />
        {query && <button type="button" aria-label="Очистити пошук" onClick={() => {
          setQuery("");
          search.current?.focus();
        }}>×</button>}
      </div>
      {results.length ? (
        <UltrasoundPriceList key={selected} items={results} preview={!selected && !query.trim() && !showAll} />
      ) : (
        <div className={styles.empty} role="status">
          <p>{selected ? "У цій зоні нічого не знайдено." : "Досліджень за цим запитом не знайдено."}</p>
          {selected && <button type="button" onClick={() => {
            setZone("");
            window.history.replaceState(window.history.state, "", anchor);
          }}>Шукати в усіх зонах</button>}
        </div>
      )}
    </section>
  </>;
}
