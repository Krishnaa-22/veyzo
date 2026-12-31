import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { sendBill, takeBackBill } from '../lib/bills';
import { billsOf } from '../lib/liveChat';
import ImageUpload from './ImageUpload';

const plain =
  'cursor-pointer rounded-full border border-mist bg-white px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-jet transition-[background,border-color] hover:border-jet disabled:cursor-default disabled:opacity-60';
const red =
  'cursor-pointer rounded-full border border-cherry bg-cherry px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-white transition-[background,border-color] hover:border-cherry-deep hover:bg-cherry-deep disabled:cursor-default disabled:opacity-60';

/* '' while it loads or when there is none, else waiting, checked or unclear. Others only ever get to know about checked. */
function useBill(review) {
  const [state, setState] = useState('');
  useEffect(() => {
    let here = true;
    billsOf(review).then(([bill]) => here && setState(bill?.state || ''));
    return () => {
      here = false;
    };
  }, [review]);
  return [state, setState];
}

/* The badge, with what it means behind it */
export function BillChecked({ className = '' }) {
  return (
    <details className={className}>
      <summary className="w-fit cursor-pointer rounded-full bg-[#fbe9ec] px-2.25 py-1 text-[12px] font-semibold text-cherry-deep">
        Bill checked
      </summary>
      <p className="mt-1.5 mb-0 max-w-[60ch] text-[13px] leading-[1.45] text-muted">
        The people who run Veyzo looked at a photo of a bill for this product, and then deleted the photo. That is a good
        sign, not proof: a bill can be faked. It does not change the verdict.
      </p>
    </details>
  );
}

export function BillBadge({ review }) {
  const [state] = useBill(review);
  return state === 'checked' && <BillChecked />;
}

/* For the writer: add a photo of the bill, and see what became of it */
export function OwnBill({ review }) {
  const [state, setState] = useBill(review);
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  async function run(work, next) {
    setBusy(true);
    const wrong = await work();
    setBusy(false);
    setProblem(wrong);
    if (wrong) return;
    setState(next);
    setOpen(false);
    setPhoto(null);
  }

  /* the badge says it already */
  if (state === 'checked') return null;
  return (
    <div className="grid min-w-0 justify-items-start gap-2.5 text-jet">
      {state === 'waiting' ? (
        <>
          <p className="my-0 text-[14px] leading-[1.5]" role="status">
            Your bill is waiting to be checked.
          </p>
          <button type="button" className={plain} disabled={busy} onClick={() => run(() => takeBackBill(review), '')}>
            Take the bill back
          </button>
        </>
      ) : open ? (
        <div className="grid w-full min-w-0 gap-3">
          <ImageUpload
            title="A photo of the bill"
            note={
              <>
                The shop, the product and the date should be readable. Cover your address, phone number and card number if
                you can. Only the people who run Veyzo see it, and they delete it once they have looked.{' '}
                <Link className="text-inherit underline underline-offset-2" to="/privacy">
                  Privacy
                </Link>
              </>
            }
            photo={photo}
            onPick={(picked) => {
              setProblem('');
              setPhoto(picked);
            }}
            onCrop={(src) => setPhoto((old) => ({ ...old, src }))}
            onRemove={() => setPhoto(null)}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={red} disabled={busy || !photo} onClick={() => run(() => sendBill(review, photo.src), 'waiting')}>
              {busy ? 'Sending…' : 'Send the bill'}
            </button>
            <button
              type="button"
              className={plain}
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setPhoto(null);
                setProblem('');
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          {state === 'unclear' && (
            <p className="my-0 text-[14px] leading-[1.5]">We could not tell from your bill, and deleted the photo. You can send a clearer one.</p>
          )}
          <button type="button" className={plain} onClick={() => setOpen(true)}>
            {state === 'unclear' ? 'Add another photo of the bill' : 'Add the bill'}
          </button>
        </>
      )}
      <p className="my-0 text-[13px] text-cherry-deep empty:hidden" role="alert">
        {problem}
      </p>
    </div>
  );
}
