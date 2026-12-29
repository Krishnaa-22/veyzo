import { useEffect, useRef } from 'react';

/* A list whose cards lie in one pile and are dealt to their places when they are scrolled into view, once. Below each
   other, on a phone, every card is dealt when its own place comes into view. The motion is in index.css under .deal. */
export default function Deal({ className = '', children }) {
  const list = useRef(null);
  useEffect(() => {
    const watch = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) continue;
          target.dataset.dealt = '';
          watch.unobserve(target);
        }
      },
      { threshold: 0.3 },
    );
    for (const card of list.current.children) watch.observe(card);
    return () => watch.disconnect();
  }, []);
  return (
    <ol ref={list} className={'deal ' + className}>
      {children}
    </ol>
  );
}
