import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { productInPhoto } from '../lib/requests';
import ImageUpload from './ImageUpload';

const PHOTO_ANSWER = {
  unknown: 'We could not read which product this is. Try a photo of the box or a screenshot of the shop page, or type the name above.',
  limit: 'We cannot read more photos today. Please type the name above.',
  off: 'We cannot read photos at the moment. Please type the name above.',
  failed: 'We could not read this photo. Check your connection, or type the name above.',
};

const pillStyle =
  'cursor-pointer rounded-full border border-mist bg-white px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-jet transition-[background,border-color] hover:border-jet xl:px-5.5 xl:py-3.5 xl:text-[15px]';

/* A photo of a product, its box or a shop page: an AI reads the name, and the person says whether it is right.
   Nothing is filled in before that. The field for the name has to be above this box.
   photo: see ImageUpload. note: what to add about the photo. onTake gets { product, category, exact }. */
export default function PhotoName({ title, note, short, photo, setPhoto, onTake, onRefuse }) {
  /* { state: 'reading' }, an answer of productInPhoto, or null */
  const [seen, setSeen] = useState(null);
  const newest = useRef(0);

  async function read(src) {
    const turn = ++newest.current;
    setSeen({ state: 'reading' });
    const answer = await productInPhoto(src);
    /* another photo was chosen meanwhile, or this one was removed */
    if (turn === newest.current) setSeen(answer);
  }

  return (
    <ImageUpload
      short={short}
      title={title}
      note={
        <>
          An AI (Groq) reads the product name from it. We don&apos;t save the photo{note}.{' '}
          <Link className="text-inherit underline underline-offset-2" to="/privacy">
            Privacy
          </Link>
        </>
      }
      photo={photo}
      onPick={(picked) => {
        setPhoto(picked);
        read(picked.src);
      }}
      onCrop={(src) => {
        setPhoto((old) => ({ ...old, src }));
        /* without the things around it, it may be clear now */
        if (seen && !(seen.state === 'found' && seen.exact)) read(src);
      }}
      onRemove={() => {
        newest.current += 1;
        setPhoto(null);
        setSeen(null);
      }}
    >
      {seen && (
        <div className="grid justify-items-start gap-3 rounded-[14px] bg-white p-4" role="status">
          {seen.state === 'found' ? (
            <>
              <p className="my-0 text-[16px] leading-[1.4] wrap-anywhere">
                {seen.exact ? 'Is this the ' : 'This looks like '}
                <b>{seen.product}</b>
                {seen.exact ? '?' : '.'}
              </p>
              {!seen.exact && (
                <p className="my-0 text-[13px] leading-[1.5] text-muted">
                  We can&apos;t read the exact model in the photo, and we don&apos;t guess. You can add it yourself.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={pillStyle}
                  onClick={() => {
                    setSeen(null);
                    onTake(seen);
                  }}
                >
                  {seen.exact ? 'Yes' : 'Yes, add the model'}
                </button>
                <button
                  type="button"
                  className={pillStyle}
                  onClick={() => {
                    setSeen(null);
                    onRefuse();
                  }}
                >
                  No
                </button>
              </div>
            </>
          ) : (
            <p className="my-0 text-[14px] leading-[1.5]">
              {seen.state === 'reading' ? 'Reading the photo…' : PHOTO_ANSWER[seen.state] || PHOTO_ANSWER.failed}
            </p>
          )}
        </div>
      )}
    </ImageUpload>
  );
}
