import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cropPhoto, openPhoto } from '../lib/image';

const buttonStyle =
  'cursor-pointer rounded-full border border-mist bg-white px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-jet transition-[background,border-color] hover:border-jet';
const textButtonStyle =
  'cursor-pointer border-0 bg-transparent px-2 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-cherry hover:text-cherry-deep hover:underline hover:underline-offset-4';

const carriesFiles = (e) => [...e.dataTransfer.types].includes('Files');

/* An upload box: drop a picture on it or click it, then crop or remove the picture.
   note: a small line under the box. short: a lower box. children: what is said about the picture. photo is null or { src, original, name }: src is the picture to show, original is the one before cropping. */
export default function ImageUpload({ title, note, short, photo, onPick, onCrop, onRemove, children }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [error, setError] = useState('');

  /* a file dropped just outside the box would otherwise open in place of the website */
  useEffect(() => {
    const stay = (e) => carriesFiles(e) && e.preventDefault();
    window.addEventListener('dragover', stay);
    window.addEventListener('drop', stay);
    return () => {
      window.removeEventListener('dragover', stay);
      window.removeEventListener('drop', stay);
    };
  }, []);

  async function pick(files) {
    const file = [...files].find((f) => f.type.startsWith('image/')) || files[0];
    if (!file) return;
    const src = URL.createObjectURL(file);
    try {
      await openPhoto(src);
    } catch {
      URL.revokeObjectURL(src);
      setError('We could not open that file. Please choose a picture, such as a JPG or PNG.');
      return;
    }
    setError('');
    onPick({ src, original: src, name: file.name });
  }

  return (
    <div
      className="grid min-w-0 content-start gap-2.5 rounded-[22px] bg-pale p-4"
      role="group"
      aria-label={title}
      onDragOver={(e) => carriesFiles(e) && setOver(true)}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (!carriesFiles(e)) return;
        e.preventDefault();
        pick(e.dataTransfer.files);
      }}
    >
      <b className="text-[13px] font-semibold xl:text-[14px]">{title}</b>
      <button
        className="grid min-h-30 data-short:min-h-18 data-short:p-3 w-full min-w-0 cursor-pointer content-center justify-items-center gap-2.5 text-balance rounded-[14px] border-2 border-dashed border-smoke bg-white p-4 text-center font-label text-[14px] leading-[1.5] font-normal text-muted transition-[background,border-color] hover:border-cherry data-over:border-cherry data-over:bg-[#fbe9ec] xl:text-[16px]"
        type="button"
        data-short={short ? '' : undefined}
        data-over={over ? '' : undefined}
        onClick={() => input.current.click()}
      >
        {photo && <img className="max-h-40 max-w-full rounded-[10px]" src={photo.src} alt="Uploaded preview" />}
        <span className="no-hover:hidden">
          {photo ? 'Drop or click to change the image' : 'Drag & drop an image here or click to select'}
        </span>
        <span className="can-hover:hidden">{photo ? 'Tap to change the image' : 'Tap to select an image'}</span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          pick(e.target.files);
          e.target.value = ''; /* so the same picture can be chosen again */
        }}
      />
      {photo && (
        <div className="flex flex-wrap items-center gap-2">
          <button className={buttonStyle} type="button" onClick={() => setCropping(true)}>
            Crop image
          </button>
          <button
            className={textButtonStyle}
            type="button"
            onClick={() => {
              setError('');
              onRemove();
            }}
          >
            Remove
          </button>
          <span className="w-full truncate text-[12px] text-muted">{photo.name}</span>
        </div>
      )}
      <p className="my-0 text-[12px] leading-[1.5] text-muted empty:hidden">{note}</p>
      <p className="my-0 text-[12px] text-cherry-deep empty:hidden" role="alert">
        {error}
      </p>
      {children}
      {cropping && <CropWindow src={photo.original} onClose={() => setCropping(false)} onCrop={onCrop} />}
    </div>
  );
}

const between = (min, n, max) => Math.min(max, Math.max(min, n));

/* Move and zoom the picture behind a fixed square. x and y are the middle of the square, in pixels of the picture. */
function CropWindow({ src, onClose, onCrop }) {
  const dialog = useRef(null);
  const frame = useRef(null);
  const fingers = useRef(new Map());
  const [pic, setPic] = useState(null);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });

  useEffect(() => {
    dialog.current.showModal();
  }, []);
  useEffect(() => {
    let gone = false;
    openPhoto(src).then((img) => {
      if (gone) return;
      setPic(img);
      setView({ x: img.naturalWidth / 2, y: img.naturalHeight / 2, zoom: 1 });
    });
    return () => {
      gone = true;
    };
  }, [src]);

  const width = pic?.naturalWidth;
  const height = pic?.naturalHeight;
  const sideOf = (zoom) => Math.min(width, height) / zoom;
  const side = sideOf(view.zoom);

  /* the square never leaves the picture */
  const change = (fn) =>
    setView((old) => {
      const next = { ...old, ...fn(old) };
      const zoom = between(1, next.zoom, 4);
      const half = sideOf(zoom) / 2;
      return { zoom, x: between(half, next.x, width - half), y: between(half, next.y, height - half) };
    });
  /* right and down are parts of the square: 1 is its whole width */
  const move = (right, down) =>
    change((old) => ({ x: old.x - right * sideOf(old.zoom), y: old.y - down * sideOf(old.zoom) }));

  function drag(e) {
    const before = fingers.current.get(e.pointerId);
    if (!before || !pic) return;
    const now = { x: e.clientX, y: e.clientY };
    const others = [...fingers.current].filter(([id]) => id !== e.pointerId).map(([, at]) => at);
    fingers.current.set(e.pointerId, now);
    const size = frame.current.clientWidth;
    const count = others.length + 1;
    move((now.x - before.x) / size / count, (now.y - before.y) / size / count);
    if (others.length) {
      const gap = (at) => Math.max(1, Math.hypot(at.x - others[0].x, at.y - others[0].y));
      const ratio = gap(now) / gap(before);
      change((old) => ({ zoom: old.zoom * ratio }));
    }
  }
  const lift = (e) => fingers.current.delete(e.pointerId);

  function key(e) {
    const step = { ArrowLeft: [0.05, 0], ArrowRight: [-0.05, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key];
    if (!step || !pic) return;
    e.preventDefault();
    move(...step);
  }

  async function save() {
    const cropped = await cropPhoto(pic, view.x - side / 2, view.y - side / 2, side);
    dialog.current?.close();
    onCrop(cropped);
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="w-[min(480px,100%_-_32px)] rounded-[28px] border-0 p-6 text-jet backdrop:bg-jet/60"
      aria-label="Crop image"
      onClose={onClose}
    >
      <h2 className="my-0 font-display text-[32px] leading-[1] font-semibold tracking-normal text-jet uppercase">
        Crop image
      </h2>
      <p className="mt-2 mb-4 text-[13px] leading-[1.6] text-muted">Drag the picture to move it, and zoom in to get closer.</p>
      <div
        className="grid cursor-grab touch-none justify-items-center overflow-hidden rounded-[18px] bg-jet p-6 select-none active:cursor-grabbing"
        role="group"
        aria-label="Picture position. Use the arrow keys to move it."
        tabIndex={0}
        onKeyDown={key}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onPointerMove={drag}
        onPointerUp={lift}
        onPointerCancel={lift}
      >
        <div ref={frame} className="relative aspect-square w-[min(100%,46dvh)]">
          {pic && (
            <img
              className="pointer-events-none absolute max-w-none"
              src={src}
              alt=""
              draggable={false}
              style={{
                width: (width / side) * 100 + '%',
                height: (height / side) * 100 + '%',
                left: (0.5 - view.x / side) * 100 + '%',
                top: (0.5 - view.y / side) * 100 + '%',
              }}
            />
          )}
          <span className="pointer-events-none absolute inset-0 border-2 border-solid border-white shadow-[0px_0px_0px_999px_rgb(11_11_12/0.6)]" />
        </div>
      </div>
      <label className="my-4 flex items-center gap-3 text-[13px] font-semibold">
        Zoom
        <input
          className="m-0 min-w-0 grow cursor-pointer accent-cherry"
          type="range"
          min="1"
          max="4"
          step="0.01"
          value={view.zoom}
          disabled={!pic}
          onChange={(e) => {
            const zoom = +e.target.value;
            change(() => ({ zoom }));
          }}
        />
      </label>
      <div className="flex justify-end gap-2">
        <button className={buttonStyle} type="button" onClick={() => dialog.current.close()}>
          Cancel
        </button>
        <button
          className="cursor-pointer rounded-full border border-cherry bg-cherry px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-white transition-[background,border-color] hover:border-cherry-deep hover:bg-cherry-deep"
          type="button"
          disabled={!pic}
          onClick={save}
        >
          Save crop
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
