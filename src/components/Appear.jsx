import { useEffect, useRef, useState } from 'react';

/* Slides its content in, once, when it is scrolled into view. Without motion for people who asked for less of it. */
export default function Appear({ children }) {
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
    <div ref={box}>
      <div
        className={`transition-[opacity,translate,scale] duration-700 ease-out motion-reduce:transition-none ${seen ? '' : 'translate-y-16 scale-[0.97] opacity-0 motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:opacity-100'}`}
      >
        {children}
      </div>
    </div>
  );
}
