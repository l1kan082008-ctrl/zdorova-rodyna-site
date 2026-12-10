import styles from "./HolterInformation.module.css";

const questions = [
  {
    question: "Чим відрізняються електрокоагуляція, лазерне та радіохвильове видалення?",
    answer: "Під час електрокоагуляції електричний струм нагріває і руйнує тканину утворення. Лазер діє на неї сфокусованим променем світла. За радіохвильового методу лікар відокремлює утворення тонким електродом, через який проходить високочастотний струм.",
  },
  {
    question: "Чи боляче видаляти новоутворення?",
    answer: "За місцевого знеболення під час уколу може кілька секунд пекти. Коли знеболення подіє, зазвичай відчувається лише дотик або тиск. Якщо під час видалення вам боляче, одразу скажіть лікарю.",
  },
  {
    question: "Як лікар обирає метод видалення?",
    answer: "Лікар враховує тип утворення, його розмір і розташування. Якщо за виглядом складно визначити, що це за утворення, лікар може порекомендувати біопсію. Зразок тканини досліджують під мікроскопом, і результат допомагає обрати подальші дії.",
  },
  {
    question: "Чи залишиться слід після видалення?",
    answer: "На місці видалення може утворитися рубець. Зазвичай він поступово блідне й стає менш помітним. Якщо раніше у вас утворювалися великі або опуклі рубці, скажіть про це лікарю до процедури.",
  },
];

export function SkinRemovalFaq() {
  return (
    <section className={`${styles.section} ${styles.faq}`} id="skin-removal-faq" aria-labelledby="skin-removal-faq-title">
      <header>
        <h2 id="skin-removal-faq-title">Поширені запитання</h2>
      </header>
      <div className="faq-list">
        {questions.map(({ question, answer }) => (
          <details className="faq-item" key={question}>
            <summary className="faq-question">
              <span className="faq-question-copy"><strong>{question}</strong></span>
              <span className="faq-toggle" aria-hidden="true" />
            </summary>
            <p className={styles.answer}>{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
