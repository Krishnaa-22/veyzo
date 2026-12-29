import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BrokeList, useBroke } from './Broke';
import Select from './Select';
import { comparableProducts, compareProducts, purposes } from '../lib/liveChat';

const PICK = 'Pick a product';
const ANY = 'Used for anything';
const boxStyle = 'rounded-[32px] bg-white p-[clamp(18px,4vw,30px)] text-jet shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)]';
const cellStyle = 'border-t border-line px-1.5 py-3 text-left align-top font-normal wrap-anywhere';

/* An average with the number of reviews behind it. The database leaves it empty below two. */
function Score({ rating, reviews }) {
  if (rating === null) return <span className="text-muted">Not enough reviews yet{reviews ? ` (${reviews})` : ''}</span>;
  return (
    <>
      <b className="block text-[18px] xl:text-[24px]">{Number(rating).toFixed(1)} of 5</b>
      <span className="text-muted">{reviews} reviews</span>
    </>
  );
}

const Quote = ({ text, rating }) =>
  text ? (
    <>
      “{text}
      {text.length >= 240 && '…'}” <span className="whitespace-nowrap text-muted">{rating}/5</span>
    </>
  ) : (
    <span className="text-muted">Not enough reviews yet</span>
  );

/* Two products side by side, only from reviews that everyone can find. The address holds what was picked,
   so it can be shared: /review/compare/<product>/<product>/<used for> */
export default function Compare({ first = '', second = '', purpose = '' }) {
  const navigate = useNavigate();
  const [products, setProducts] = useState(null);
  const [options, setOptions] = useState([]);
  const [result, setResult] = useState({ of: '', rows: [], problem: '' });
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let here = true;
    comparableProducts().then(({ data, problem: wrong }) => {
      if (!here) return;
      setProducts(data || []);
      setProblem(wrong);
    });
    return () => {
      here = false;
    };
  }, []);

  const byId = (id) => products?.find((p) => p.id === id);
  const a = byId(first);
  const b = byId(second);
  /* what both can be used for; everything when they are of different kinds */
  const category = a && b && a.category === b.category ? a.category : '';
  useEffect(() => {
    let here = true;
    purposes(category).then((list) => here && setOptions(list));
    return () => {
      here = false;
    };
  }, [category]);

  const ready = !!a && !!b;
  const broke = { [first]: useBroke({ product: ready ? first : null }), [second]: useBroke({ product: ready ? second : null }) };
  const wanted = ready ? [first, second, purpose].join('/') : '';
  useEffect(() => {
    if (!wanted) return;
    let here = true;
    compareProducts(first, second, purpose).then(
      ({ data, problem: wrong }) => here && setResult({ of: wanted, rows: data || [], problem: wrong }),
    );
    return () => {
      here = false;
    };
  }, [wanted, first, second, purpose]);

  const go = (x, y, use) =>
    navigate('/review/compare/' + [x || '-', y || '-', ...(use ? [encodeURIComponent(use)] : [])].join('/'), {
      replace: true,
    });
  const names = (other) => [PICK, ...(products || []).filter((p) => p.id !== other).map((p) => p.name)];
  const idOf = (name) => products.find((p) => p.name === name)?.id;

  const shown = result.of === wanted ? result : null;
  const rows = ready && shown ? [first, second].map((id) => shown.rows.find((r) => r.id === id)) : [];
  const complete = rows.length === 2 && rows.every(Boolean);
  const line = (label, cell) => (
    <tr>
      <th scope="row" className={cellStyle + ' text-muted'}>
        {label}
      </th>
      {rows.map((r) => (
        <td key={r.id} className={cellStyle}>
          {cell(r)}
        </td>
      ))}
    </tr>
  );

  let note = '';
  /* nothing picked and nothing wrong: products to tap, or the way to write a review */
  const picking = !problem && products && !ready;
  const pick = (id) => {
    if (id === first) return go('', second, purpose);
    if (id === second) return go(first, '', purpose);
    return first ? go(first, id, purpose) : go(id, second, purpose);
  };
  if (problem || shown?.problem) note = problem || shown.problem;
  else if (!products) note = 'Loading…';
  else if (!shown) note = 'Loading…';
  else if (!complete) note = 'One of these has no public reviews any more. Pick another product.';

  return (
    <>
      <Link
        className="-mt-2 mb-1 self-start py-2 text-[13px] font-semibold text-white no-underline hover:underline hover:underline-offset-[6px] focus-visible:outline-white"
        to="/review/find"
      >
        ← All experiences
      </Link>
      {products?.length > 1 && (
        <div className="mb-3 flex shrink-0 flex-wrap items-center gap-2">
          <Select
            label="First product"
            options={names(second)}
            value={a?.name || PICK}
            onChange={(name) => go(idOf(name), second, purpose)}
            className="min-w-0 grow [flex-basis:150px]"
          />
          <Select
            label="Second product"
            options={names(first)}
            value={b?.name || PICK}
            onChange={(name) => go(first, idOf(name), purpose)}
            className="min-w-0 grow [flex-basis:150px]"
          />
          <Select
            label="Used for"
            options={[ANY, ...options]}
            value={purpose || ANY}
            onChange={(use) => go(first, second, use === ANY ? '' : use)}
            className="min-w-0 grow [flex-basis:180px]"
          />
        </div>
      )}
      {picking ? (
        <section className={boxStyle}>
          <h2 className="my-0 font-display text-[clamp(27px,3vw,40px)] leading-[1.05] font-semibold">
            {products.length < 2 ? 'There is nothing to compare yet' : 'Pick two products'}
          </h2>
          <p className="mt-1.5 mb-4.5 text-[15px] leading-[1.5] text-muted">
            {products.length < 2
              ? 'It takes public reviews of two different products. You can add one.'
              : 'Tap two of them to see what their owners say side by side.'}
          </p>
          {products.length < 2 ? (
            <Link
              className="inline-block rounded-full bg-cherry px-5 py-3 text-[14px] leading-[normal] font-semibold text-white no-underline transition-[background] hover:bg-cherry-deep"
              to="/review/new"
            >
              Write a review
            </Link>
          ) : (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Products with reviews">
              {[...products]
                .sort((x, y) => y.reviews - x.reviews)
                .slice(0, 12)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="cursor-pointer rounded-full border border-mist bg-white px-4 py-2.75 text-left font-label text-[14px] leading-[1.25] font-semibold text-jet transition-[background,border-color] wrap-anywhere hover:border-jet aria-pressed:border-jet aria-pressed:bg-jet aria-pressed:text-white"
                    aria-pressed={p.id === first || p.id === second}
                    onClick={() => pick(p.id)}
                  >
                    {p.name}
                  </button>
                ))}
            </div>
          )}
        </section>
      ) : note ? (
        <p
          className="my-0 grid min-w-0 grow content-center justify-center rounded-[22px] bg-white p-5.5 text-center text-[clamp(18px,1.8vw,26px)]"
          role="status"
        >
          {note}
        </p>
      ) : (
        <section className={boxStyle}>
          <table className="w-full table-fixed border-collapse text-[14px] leading-[1.45] xl:text-[17px]">
            <thead>
              <tr>
                <td className="w-[27%]" />
                {rows.map((r) => (
                  <th
                    key={r.id}
                    scope="col"
                    className="px-1.5 pb-3 text-left align-bottom font-display text-[24px] leading-[1.05] font-semibold wrap-anywhere xl:text-[40px]"
                  >
                    {r.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {line('All owners', (r) => (
                <Score rating={r.rating} reviews={r.reviews} />
              ))}
              {purpose &&
                line('Used for: ' + purpose, (r) => <Score rating={r.use_rating} reviews={r.use_reviews} />)}
              {line('After 6 months or more', (r) => (
                <Score rating={r.long_rating} reviews={r.long_reviews} />
              ))}
              {line('When it broke', (r) => (broke[r.id] ? <BrokeList short data={broke[r.id]} /> : <span className="text-muted">Not known yet</span>))}
              {line('Happiest owner', (r) => (
                <Quote text={r.best} rating={r.best_rating} />
              ))}
              {line('Least happy owner', (r) => (
                <Quote text={r.worst} rating={r.worst_rating} />
              ))}
            </tbody>
          </table>
          <p className="mt-4 mb-0 max-w-[75ch] text-[12px] text-muted">
            Community contributions, not independently checked. Counts public, rated reviews after at least a week of
            use, one for each owner. When an owner has checked in later, that counts more than the first rating. Reviews by people who got it free or were paid are left out.
          </p>
        </section>
      )}
    </>
  );
}
