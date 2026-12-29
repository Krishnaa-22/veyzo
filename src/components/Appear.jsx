import { useEffect, useRef, useState } from 'react';

/* A box whose children rise into place one after another, once, when it is scrolled into view. The motion is in
   index.css under .appear; people who asked for less motion see everything at once. */
export default function Appear({ className = '', children }) {
  const box = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setSeen(true);
        watch.disconnect();
      },
      { rootMargin: '0px 0px -12% 0px' },
    );
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} className={'appear ' + className} data-seen={seen ? '' : undefined}>
      {children}
    </div>
  );
}
