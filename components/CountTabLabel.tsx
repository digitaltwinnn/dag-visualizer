/** A counted tab's content (`CABINET_COUNT_TAB`): the figure over the name. An unknown count holds its
 *  line invisibly, so the names stay level — never a 0 nobody counted (rule 10). A STRING is a figure
 *  already written (an amount, "1.2K" — the Issued and removed card's tabs, 2026-12-07), shown as it is. */
export default function CountTabLabel({ count, name }: { count: number | string | null | undefined; name: string }) {
  const known = count != null;
  return (
    <>
      <span className={known ? "tabular-nums font-semibold" : "invisible"} aria-hidden={known ? undefined : true}>
        {known ? (typeof count === "string" ? count : count.toLocaleString()) : "0"}
      </span>
      <span className="max-w-full truncate">{name}</span>
    </>
  );
}
