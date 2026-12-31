import { BrokeQuestion } from '../components/Broke';
import { useEffect, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { authorOf, briefOf } from '../lib/chat';
import { choicesFor, thisPhone } from '../lib/liveChat';
import ChatIcon from './ChatIcon';

const fieldGrid =
  'grid mx-0 p-0 min-w-0 gap-1.75 grid-cols-[repeat(auto-fit,minmax(200px,1fr))] border-0 max-xs:grid-cols-[1fr_1fr]';
const roundButton =
  'grid items-center justify-items-center cursor-pointer p-0 size-10.5 shrink-0 border-0 rounded-full bg-transparent text-jet font-label text-[13px] font-semibold leading-[normal] transition-[background,border-color] aria-expanded:bg-white hover:bg-white';
/* What is waiting to be sent: a reply, an edit, a photo or a review */
function Pending({ image, title, text, label, onCancel }) {
  return (
    <div className="relative flex w-full max-w-full items-center gap-2.5 overflow-hidden rounded-[6px] border-l-4 border-l-cherry bg-pale px-2.5 py-1.75 text-left text-[12.5px] leading-[1.4] font-normal wrap-anywhere whitespace-normal text-jet">
      {image && <img className="size-11 rounded-[7px] object-cover" src={image} alt="Photo to send" />}
      <span className="min-w-0 grow [flex-basis:0%]">
        {title && (
          <>
            <b>{title}</b>
            <br />
          </>
        )}
        {text}
      </span>
      <button
        type="button"
        className="grid size-8.5 shrink-0 cursor-pointer items-center justify-items-center rounded-full border-0 bg-transparent p-0 font-label text-[13px] leading-[normal] font-semibold text-jet transition-[background,border-color] hover:bg-pale aria-expanded:bg-pale"
        aria-label={label}
        title={label}
        onClick={onCancel}
      >
        <ChatIcon name="x" />
      </button>
    </div>
  );
}

/* Why, how much and by whom it is used. The database holds the choices of each category; all are optional. */
function Choices({ options }) {
  const of = (layer) => options.filter((o) => o.layer === layer);
  const one = (layer, label) =>
    of(layer).length > 0 && (
      <Select name="tag" aria-label={label}>
        <option value="">{label} (optional)</option>
        {of(layer).map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </Select>
    );
  return (
    <>
      {one('intensity', 'How much you use it')}
      {one('context', 'About you')}
      {of('purpose').length > 0 && (
        <div
          className="col-span-full flex flex-wrap items-center gap-1.5 text-[13px]"
          role="group"
          aria-label="What you use it for"
        >
          <span className="mr-1 text-muted">Used for (optional)</span>
          {of('purpose').map((o) => (
            <label
              key={o.id}
              className="relative cursor-pointer rounded-full border border-mist bg-white px-3 py-1.75 font-semibold text-jet transition-[background,border-color] hover:border-jet has-checked:border-jet has-checked:bg-jet has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-cherry"
            >
              <input className="sr-only" type="checkbox" name="tag" value={o.id} />
              {o.name}
            </label>
          ))}
        </div>
      )}
    </>
  );
}

/* What everybody is asked comes first. more: the rest is open too; it stays open, so nothing filled in gets out of sight. */
function ReviewFields({ group, open, more, onMore, broke, setBroke }) {
  const { product, cat, share } = group;
  const [options, setOptions] = useState([]);
  const [phone, setPhone] = useState(null);
  useEffect(() => {
    if (!open || !share) return;
    let here = true;
    choicesFor(cat).then((list) => here && setOptions(list));
    if (cat === 'Phone') thisPhone(share).then((found) => here && setPhone(found));
    return () => {
      here = false;
    };
  }, [open, share, cat]);

  return (
    <fieldset className={fieldGrid} hidden={!open} disabled={!open}>
      <Select name="owned" aria-label="Personally used or owned?">
        <option value="Yes">I have used or owned it</option>
        <option value="No">I have not used it (posts as a suggestion)</option>
      </Select>
      <Select name="usage" aria-label="Usage duration">
        <option>One day (first impression)</option>
        <option>Less than a week</option>
        <option>1 to 4 weeks</option>
        <option>1 to 6 months</option>
        <option>6 to 12 months</option>
        <option>More than a year</option>
      </Select>
      <Select name="rating" aria-label="Rating">
        <option value="">No rating</option>
        {[5, 4, 3, 2, 1].map((n) => (
          <option key={n} value={n}>
            {n} out of 5
          </option>
        ))}
      </Select>
      {share && (
        <label className="col-span-full flex cursor-pointer items-center gap-2 text-[13px] text-jet">
          <input className="m-0 size-4.5 accent-cherry" type="checkbox" name="incentive" />I got this free or was paid
        </label>
      )}
      {share && (
        <label className="col-span-full flex cursor-pointer items-center gap-2 text-[13px] text-jet">
          <input className="m-0 size-4.5 accent-cherry" type="checkbox" name="publish" />
          Help others: let anyone on the internet read this review
        </label>
      )}
      {share && <BrokeQuestion small value={broke} onChange={setBroke} category={cat} />}
      {!more && (
        <button
          type="button"
          className="col-span-full cursor-pointer justify-self-start rounded-full border border-mist bg-white px-4 py-2.5 font-label text-[13px] leading-[normal] font-semibold text-jet transition-[background,border-color] hover:border-jet"
          onClick={onMore}
        >
          Add more details (optional)
        </button>
      )}
      <div className={more ? 'contents' : 'hidden'}>
        {share && (
          <Input
            name="notFor"
            maxLength={120}
            placeholder="Don't buy this if… (optional)"
            aria-label="Don't buy this if… (optional)"
          />
        )}
        {share && (
          <Input
            name="problem"
            maxLength={300}
            placeholder="Any problem with it? (optional)"
            aria-label="Any problem with it? (optional)"
          />
        )}
        <Input defaultValue={product} aria-label="Product model" readOnly />
        <Input name="variant" placeholder="Exact variant, if known" aria-label="Exact variant" />
        <Input name="features" placeholder="Feature ratings, e.g. Camera 4/5" aria-label="Feature ratings" />
        <Choices options={options} />
        {share && (
          <label className="col-span-full flex cursor-pointer items-center gap-2 text-[13px] text-jet">
            <input className="m-0 size-4.5 shrink-0 accent-cherry" type="checkbox" name="remind" />
            Email me after 1, 6 and 12 months to ask if it's still good
          </label>
        )}
        {phone && (
          <label className="col-span-full flex cursor-pointer items-start gap-2 text-[13px] text-jet">
            <input className="m-0 size-4.5 shrink-0 accent-cherry" type="checkbox" name="device" value={phone.model} />
            <span>
              Show that I'm writing from this phone
              <span className="block text-muted">Your browser says it is a {phone.name}. Only that name is saved.</span>
            </span>
          </label>
        )}
      </div>
    </fieldset>
  );
}

function LinkFields({ open }) {
  return (
    <fieldset className={fieldGrid} hidden={!open} disabled={!open}>
      <Input name="link" type="url" placeholder="Link (optional)" aria-label="Link" />
      <Input name="price" placeholder="Price you saw (optional)" aria-label="Price you saw" />
      <Input name="when" placeholder="When you saw it (optional)" aria-label="When you saw it" />
    </fieldset>
  );
}

const Input = (props) => (
  <input
    className="w-full min-w-0 rounded-[14px] border border-mist bg-white px-3 py-2.5 font-label text-[14px] leading-[normal] font-normal text-jet hover:border-smoke max-xs:text-[16px]"
    {...props}
  />
);
const Select = (props) => (
  <select
    className="w-full min-w-0 rounded-[14px] border-mist bg-white px-3 py-2.5 font-label text-[14px] leading-[normal] font-normal text-jet hover:border-smoke max-xs:text-[16px]"
    {...props}
  />
);

/* Message bar. draft is { text, reply, editing, photo, mode }. */
export default function Composer({
  ref,
  formRef,
  store,
  group,
  draft,
  hidden,
  setText,
  onSubmit,
  onPhoto,
  onCancel,
  attachProps,
  emojiProps,
  fileRef,
}) {
  const { text, reply, editing, photo, mode } = draft;
  const target = store.chat[group.id].find((m) => m.id === (reply || editing));
  const [more, setMore] = useState(false);
  const [broke, setBroke] = useState(null);
  if (more && mode !== 'Review') setMore(false); // the next review starts short again
  if (broke && mode !== 'Review') setBroke(null);

  function showMore() {
    /* at once, so that nothing typed in the meantime ends up in another box */
    flushSync(() => setMore(true));
    /* the button is gone, so go on with the first of the new boxes */
    (formRef.current.elements.notFor || formRef.current.elements.variant)?.focus();
  }

  const nothing = !text.trim() && !photo && !(editing && target?.img);

  /* the box grows with the message, up to about six lines */
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box.style.height && !text && !photo && !reply && !mode) return;
    box.style.height = 'auto';
    box.style.height = Math.min(box.scrollHeight + 2, 132) + 'px';
  }, [ref, text, photo, reply, mode, hidden]);

  function keyDown(e) {
    /* Enter sends on a computer; on a phone it starts a new line, as in chat apps */
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(hover:hover)').matches) {
      e.preventDefault();
      if (!nothing) formRef.current.requestSubmit();
    }
  }

  function paste(e) {
    const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
    if (!file) return;
    e.preventDefault();
    onPhoto(file);
  }

  return (
    <form
      className="grid max-h-[65%] shrink-0 gap-1.5 overflow-y-auto bg-white px-2.5 py-2 max-xs:px-1.5 max-xs:pt-1.5 max-xs:pb-[calc(6px_+_env(safe-area-inset-bottom))]"
      ref={formRef}
      hidden={hidden}
      onSubmit={(e) => onSubmit(e, broke)}
    >
      <div className="grid gap-1.5 empty:hidden">
        {target && (
          <Pending
            title={editing ? 'Edit message' : authorOf(store, target)}
            text={briefOf(store, target).slice(0, 90)}
            label={editing ? 'Cancel edit' : 'Cancel reply'}
            onCancel={() => onCancel('target')}
          />
        )}
        {photo && (
          <Pending image={photo} text="Photo ready to send" label="Remove photo" onCancel={() => onCancel('photo')} />
        )}
        {mode && (
          <Pending
            title={mode === 'Review' ? 'Write a review' : 'Suggest a product'}
            text={
              mode === 'Review' ? (
                <>
                  Choose these, then write your review below.
                  <span className="hidden pointer-coarse:inline"> Don&apos;t want to type? Use the mic on your keyboard.</span>
                </>
              ) : (
                'Fill in what you know, then write your message.'
              )
            }
            label="Back to a normal message"
            onCancel={() => onCancel('mode')}
          />
        )}
      </div>
      <ReviewFields group={group} open={mode === 'Review'} more={more} onMore={showMore} broke={broke} setBroke={setBroke} />
      <LinkFields open={mode === 'Review' ? more : !!mode} />
      <div className="flex items-end gap-0.5 rounded-[25px] bg-pale p-0.75 focus-within:shadow-[0px_0px_0px_2px_var(--color-mist)]">
        <button
          type="button"
          className={roundButton}
          aria-label="Attach"
          title="Attach"
          aria-haspopup="menu"
          {...attachProps}
        >
          <ChatIcon name="clip" />
        </button>
        <button
          type="button"
          className={roundButton}
          aria-label="Emoji"
          title="Emoji"
          aria-haspopup="dialog"
          {...emojiProps}
        >
          <ChatIcon name="smile" />
        </button>
        <textarea
          className="w-full min-w-0 grow [flex-basis:0%] resize-none rounded-[12px] border-0 bg-transparent px-2 py-2.75 font-label text-[15px] leading-[1.35] font-normal text-jet focus:outline-0"
          ref={ref}
          name="text"
          rows={1}
          aria-label="Message"
          placeholder={mode === 'Review' ? 'Write your review' : 'Type a message'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={keyDown}
          onPaste={paste}
        />
        <button
          className="grid size-10.5 shrink-0 cursor-pointer items-center justify-items-center rounded-full border-0 bg-cherry p-0 font-label text-[13px] leading-[normal] font-semibold text-white transition-[background,border-color] hover:bg-cherry-deep! disabled:cursor-default disabled:bg-transparent disabled:text-smoke"
          aria-label="Send"
          title="Send"
          disabled={nothing}
        >
          <ChatIcon name="send" />
        </button>
      </div>
      <input
        className="w-full rounded-[14px] border border-mist bg-white p-3 font-label text-[14px] leading-[normal] font-normal text-jet hover:border-smoke max-xs:text-[16px]"
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          onPhoto(e.target.files[0]);
          e.target.value = '';
        }}
      />
    </form>
  );
}
