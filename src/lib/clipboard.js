/* The older way, for browsers inside other apps, which often refuse the modern one. Works only right after a tap. */
function copyTheOldWay(text) {
  const before = document.activeElement;
  const box = document.createElement('textarea');
  box.value = text;
  box.readOnly = true; /* so that no keyboard opens */
  box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  /* behind an open window nothing can be selected */
  (before?.closest('dialog') || document.body).append(box);
  box.select();
  box.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    /* refused as well */
  }
  box.remove();
  before?.focus?.({ preventScroll: true });
  return copied;
}

/* true if the text was copied, false if the browser refused */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyTheOldWay(text);
  }
}
