/* A number that says it all, such as "4 of 5", with a bar under it. The red part of the bar is that number.
   more: other parts of the bar, as [count, class]. What is left stays pale. */
export default function Count({ count, of, more = [], children }) {
  return (
    <>
      <p className="mt-0 mb-2.5 text-[17px] leading-[1.35] font-semibold">
        <span className="mr-1 font-display text-[46px] leading-[1] tracking-normal text-cherry">
          {count || 'None'} of {of}
        </span>{' '}
        {children}
      </p>
      <div aria-hidden="true" className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-mist">
        {[[count, 'bg-cherry'], ...more].map(
          ([n, color]) => n > 0 && <span key={color} className={color} style={{ width: (100 * n) / of + '%' }} />,
        )}
      </div>
    </>
  );
}
