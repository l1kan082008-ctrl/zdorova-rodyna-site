import Link from "next/link";
import type { PriceItem } from "../../prices/priceData";
import { dermoscopyPriceIds, selectProcedurePrices } from "../../prices/priceReferences";
import styles from "./WartRemovalPrices.module.css";

const priceGroups = [
  { title: "Електрокоагуляція", ids: ["official-256-004", "official-256-021", "official-256-006"] },
  { title: "Лазерне видалення", ids: ["official-256-022", "official-256-023"] },
  { title: "Радіохвильове видалення", ids: ["official-256-010", "official-256-011"] },
];
const currency = new Intl.NumberFormat("uk-UA");

function rowLabel(name: string, method?: string) {
  const prefix = `${method} — `;
  if (!method || !name.startsWith(prefix)) return name;
  const detail = name.slice(prefix.length).replace("доброякісне новоутворення", "новоутворення");
  return detail.charAt(0).toLocaleUpperCase("uk-UA") + detail.slice(1);
}

function PriceRows({ items, method }: { items: PriceItem[]; method?: string }) {
  return (
    <dl className={styles.rows}>
      {items.map(item => (
        <div key={item.id} data-price-item-id={item.id}>
          <dt>{rowLabel(item.name, method)}</dt>
          <dd>{currency.format(item.amount)} грн</dd>
        </div>
      ))}
    </dl>
  );
}

export function WartRemovalPrices({ prices }: { prices: PriceItem[] }) {
  const methods = priceGroups.map(group => ({ title: group.title, items: selectProcedurePrices(prices, group.ids) }))
    .filter(group => group.items.length > 0);
  const diagnostics = selectProcedurePrices(prices, dermoscopyPriceIds);

  return (
    <section id="wart-removal-prices" className={styles.section} aria-labelledby="wart-removal-prices-title">
      <header className={styles.header}>
        <h2 id="wart-removal-prices-title">Вартість видалення новоутворень</h2>
        <p>Ціни вказані для доброякісних новоутворень. Метод видалення лікар підбирає після огляду.</p>
      </header>
      {methods.length ? (
        <div className={styles.methods}>
          {methods.map(method => (
            <section key={method.title} className={styles.method}>
              <h3>{method.title}</h3>
              <PriceRows items={method.items} method={method.title} />
            </section>
          ))}
        </div>
      ) : <p>Актуальну вартість видалення уточніть в адміністратора.</p>}
      <section className={styles.diagnostics}>
        <div>
          <h3>Дерматоскопія</h3>
          <p>Окреме обстеження шкіри, яке лікар може рекомендувати під час огляду.</p>
          <Link href="/services/dermoscopy">Як проходить дерматоскопія</Link>
        </div>
        {diagnostics.length ? <PriceRows items={diagnostics} /> : <p>Вартість обстеження уточніть в адміністратора.</p>}
      </section>
    </section>
  );
}
