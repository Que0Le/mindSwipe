/** "Sort by: …" at the top right of a list of exercise lists. `options` are
 *  the orders offered now, in this order; `labels` names every order. */
export default function SortSelect<T extends string>(props: {
  value: T;
  options: readonly T[];
  labels: Record<T, string>;
  onChange: (v: T) => void;
}) {
  return (
    <select className="sort-select" aria-label="Sort by" value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
      {props.options.map((k) => (
        <option key={k} value={k}>
          Sort by: {props.labels[k]}
        </option>
      ))}
    </select>
  );
}
