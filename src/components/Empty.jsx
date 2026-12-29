import { Link } from 'react-router-dom';

/* What an empty list says: why it is empty and what to do about it. main and other are [label, address]. */
export default function Empty({ title, children, main, other }) {
  return (
    <section className="grid min-w-0 grow [flex-basis:290px] content-center justify-items-center rounded-[32px] bg-white px-[clamp(18px,4vw,48px)] py-[clamp(40px,7vw,80px)] text-center text-jet">
      <h2 className="my-0 max-w-[16em] font-display text-[clamp(34px,4.6vw,60px)] leading-[0.98] font-semibold text-balance uppercase">
        {title}
      </h2>
      <p className="mt-3.5 mb-0 max-w-[34em] text-[16px] leading-[1.5] text-muted xl:text-[18px]">{children}</p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <span className="chrome-ring ring-red">
          <Link
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-cherry px-6 text-[15px] font-semibold text-white no-underline transition-[background] hover:bg-cherry-deep"
            to={main[1]}
          >
            {main[0]}
          </Link>
        </span>
        <Link
          className="inline-flex min-h-12 items-center justify-center rounded-full border border-mist bg-white px-6 text-[15px] font-semibold text-jet no-underline transition-[border-color] hover:border-jet"
          to={other[1]}
        >
          {other[0]}
        </Link>
      </div>
    </section>
  );
}
