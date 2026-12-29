import { useLayoutEffect, useRef } from 'react';

/* the black bar at the top of the page */
const BAR = 76;

/* A list of cards that are dealt from one pile when they come into view, and gathered again when they leave it: into a
   pile below when you scroll back up, above when you scroll on, so coming back deals them from there. Under each other,
   on a phone, every card moves by itself. The motion is in index.css under .deal. */
export default function Deal({ as: List = 'ol', className = '', children }) {
  const list = useRef(null);
  useLayoutEffect(() => {
    const cards = [...list.current.children];
    let frame = 0;

    function place() {
      frame = 0;
      const start = list.current.getBoundingClientRect().top;
      const high = window.innerHeight;
      /* under each other the cards fade, so there they stay until they are nearly out of sight */
      const row = window.matchMedia('(min-width: 901px)').matches;
      const [lowIn, lowOut, highIn, highOut] = row ? [0.6, 0.72, 0.42, 0.3] : [0.82, 0.94, 0.18, 0.06];
      for (const card of cards) {
        /* where the card belongs, not where the motion has it now */
        const top = start + card.offsetTop;
        const bottom = top + card.offsetHeight;
        const { pile } = card.dataset;
        /* gathering takes a longer way than dealing, so that a card on the edge does not go to and fro */
        const below = top > high * (pile === 'below' ? lowIn : lowOut);
        const above = bottom < BAR + (high - BAR) * (pile === 'above' ? highIn : highOut);
        const next = below ? 'below' : above ? 'above' : '';
        if (next === pile) continue;
        if (next) card.dataset.pile = card.dataset.from = next;
        else delete card.dataset.pile;
      }
    }
    const later = () => {
      frame ||= requestAnimationFrame(place);
    };

    place();
    window.addEventListener('scroll', later, { passive: true });
    window.addEventListener('resize', later);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', later);
      window.removeEventListener('resize', later);
    };
  }, []);
  return (
    <List ref={list} className={'deal relative ' + className}>
      {children}
    </List>
  );
}
