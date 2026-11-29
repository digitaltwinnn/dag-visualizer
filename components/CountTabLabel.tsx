/** A counted tab's content (`CABINET_COUNT_TAB`): the figure over the name. An unknown count holds its
 *  line invisibly, so the names stay level — never a 0 nobody counted (rule 10). */
export default function CountTabLabel({ count, name }: { count: number | null | undefined; name: string }) {
  const known = count != null;
  return (
    <>
      <span className={known ? "tabular-nums font-semibold" : "invisible"} aria-hidden={known ? undefined : true}>
        {known ? count.toLocaleString() : "0"}
      </span>
      <span className="max-w-full truncate">{name}</span>
    </>
  );
}
