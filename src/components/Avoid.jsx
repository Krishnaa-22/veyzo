/* Who should not buy it, in the words of owners. Nothing is shown when nobody said so. */
export default function Avoid({ list, note = '', className = '' }) {
  if (!list?.length) return null;
  return (
    <div className={'rounded-[14px] bg-pale px-4 py-3 text-[15px] leading-[1.5] wrap-anywhere text-jet ' + className}>
      <b className="font-semibold text-cherry-deep">Don&apos;t buy if:</b>
      {list.length === 1 ? (
        ' ' + list[0]
      ) : (
        <ul className="my-1 grid gap-1 pl-5">
          {list.map((words) => (
            <li key={words}>{words}</li>
          ))}
        </ul>
      )}
      {note && <p className="my-0 text-[12px] text-muted">{note}</p>}
    </div>
  );
}
