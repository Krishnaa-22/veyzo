import { useEffect, useState } from 'react';
import { faultsOf, whenItBroke } from '../lib/liveChat';
import Count from './Count';
import { FIXED, STARTED, faultText, fixedText, partName, partsFor, startedText } from '../lib/faults';

/* Fewer answers than this say nothing about the product */
export const ENOUGH = 3;

const pillStyle =
  'cursor-pointer rounded-full border border-mist bg-white font-label text-[13px] leading-[normal] font-semibold text-jet transition-[background,border-color] hover:border-jet aria-pressed:border-jet aria-pressed:bg-jet aria-pressed:text-white';

function Pills({ title, options, value, onPick, small, inline, bold }) {
  return (
    <div role="group" aria-label={title} className={inline ? 'flex flex-wrap items-center gap-2' : 'grid gap-2'}>
      <p className={`my-0 ${small ? 'text-[13px]' : 'text-[15px]'} ${inline ? 'mr-1' : ''} ${bold ? 'font-semibold' : ''}`}>{title}</p>
      <div className={`flex flex-wrap ${small ? 'gap-1.5' : 'gap-2'}`}>
        {options.map(([key, label]) => (
          <button
            key={label}
            type="button"
            className={pillStyle + (small ? ' px-3 py-1.75' : ' px-4 py-2.75')}
            aria-pressed={value === key}
            onClick={() => onPick(key)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* Asks an owner whether something went wrong. value: null (skipped), { wrong: false }, or { wrong: true, part, started, fixed }.
   late: how many of the answers to "when" are possible yet. small: for the message bar. */
export function BrokeQuestion({ title = 'Did anything go wrong with it? (optional)', value, onChange, category, late = STARTED.length, small, bold }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const when = STARTED.slice(0, late);
  /* a second tap takes the answer back */
  const pick = (wrong) =>
    onChange(value?.wrong === wrong ? null : wrong ? { wrong, ...(when.length === 1 ? { started: when[0][0] } : {}) } : { wrong });
  return (
    <div className={'col-span-full grid text-jet ' + (small ? 'gap-2.5' : 'gap-4')}>
      <Pills
        title={title}
        options={[
          [false, 'No, all fine'],
          [true, 'Yes'],
        ]}
        value={value?.wrong}
        onPick={pick}
        small={small}
        inline={small}
        bold={bold}
      />
      {value?.wrong && (
        <div className={'grid border-l-2 border-l-cherry pl-3.5 ' + (small ? 'gap-2.5' : 'gap-4')}>
          <Pills title="What was the biggest problem?" options={partsFor(category)} value={value.part} onPick={(part) => set({ part })} small={small} />
          {when.length > 1 && (
            <Pills title="When did it start?" options={when} value={value.started} onPick={(started) => set({ started })} small={small} />
          )}
          <Pills title="Did you get it fixed?" options={FIXED} value={value.fixed} onPick={(fixed) => set({ fixed })} small={small} />
        </div>
      )}
    </div>
  );
}

/* What one owner answered, with the review (after: 0) or with a check-in months later. Nothing when they were not asked. */
export function Fault({ review, after, className = '' }) {
  const [fault, setFault] = useState(null);
  useEffect(() => {
    let here = true;
    faultsOf(review).then((all) => here && setFault(all.find((one) => one.after === after) || null));
    return () => {
      here = false;
    };
  }, [review, after]);
  if (!fault) return null;
  return (
    <p className={'mb-0 leading-[1.4] [clear:both] ' + className}>
      <b>What went wrong:</b> {faultText(fault)}
    </p>
  );
}

/* data: { asked, had, long, parts }, counted by the database. short: for a cell of a table. */
export function BrokeList({ data, short }) {
  if (data.asked < ENOUGH)
    return (
      <p className="my-0 text-muted">
        Not enough answers yet ({data.asked} of {ENOUGH})
      </p>
    );
  const fine = data.asked - data.had;
  return (
    <>
      {short ? (
        <p className="my-0 font-semibold">
          {data.had || 'None'} of {data.asked} owners had a problem
        </p>
      ) : (
        <Count count={data.had} of={data.asked}>
          owners had a problem
        </Count>
      )}
      {data.parts.length > 0 && (
        <ul className={'my-0 grid list-none pl-0 ' + (short ? 'mt-1.5 gap-1.5' : 'mt-2.5')}>
          {data.parts.slice(0, short ? 3 : 5).map((p) => (
            <li key={p.part} className={short ? '' : 'border-t border-t-mist py-2.5 first:border-t-0'}>
              <span className={short ? '' : 'font-semibold'}>
                {partName(p.part)} · {p.owners} {p.owners === 1 ? 'owner' : 'owners'}
              </span>
              <span className="block text-[0.87em] text-muted">
                {startedText(p.started)}
                {!short && (
                  <>
                    <br />
                    {fixedText(p.fixed)}
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!short && data.had > 0 && fine > 0 && (
        <p className="my-0 border-t border-t-mist pt-2.5">
          <span className="font-semibold">
            No problem · {fine} {fine === 1 ? 'owner' : 'owners'}
          </span>
          {data.long > 0 && <span className="block text-[0.87em] text-muted">{data.long} of them for more than a year</span>}
        </p>
      )}
    </>
  );
}

/* The box under a verdict and above the reviews of one product. Nothing is shown until enough owners answered. */
export default function WhenItBroke({ data, className = '' }) {
  if (!data || data.asked < ENOUGH) return null;
  return (
    <section className={'text-[15px] leading-[1.45] whitespace-normal text-jet ' + className} aria-label="When it broke">
      <h3 className="mt-0 mb-1 font-display text-[24px] leading-[1.05] font-semibold tracking-normal text-jet">When it broke</h3>
      <BrokeList data={data} />
    </section>
  );
}

/* The same for the product of a public review, or for a product. It asks the database itself. */
export function useBroke({ product = null, review = null }) {
  const key = (product || '') + '/' + (review || '');
  const [found, setFound] = useState({ of: '', data: null });
  useEffect(() => {
    if (key === '/') return;
    let here = true;
    whenItBroke({ product, review }).then((data) => here && setFound({ of: key, data }));
    return () => {
      here = false;
    };
  }, [key, product, review]);
  return found.of === key ? found.data : null;
}
