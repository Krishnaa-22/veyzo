/* Cards that run on without an end: up, or to the left with across; the other way with reverse. The cards are repeated
   so that there is no gap; it is only decoration, so what they say has to be on the page for screen readers as well. */
export default function Marquee({ children, across = false, reverse = false, paused = false, seconds = 40, repeat = 5 }) {
  const line = across ? 'flex-row' : 'flex-col';
  return (
    <div className={`group/run flex gap-4 [--gap:16px] ${line}`} aria-hidden="true">
      {Array.from({ length: repeat }, (_, i) => (
        <div
          key={i}
          className={`flex shrink-0 gap-4 group-hover/run:[animation-play-state:paused] motion-reduce:animate-none ${line} ${across ? 'animate-[marqueeLeft_linear_infinite]' : 'animate-[marqueeUp_linear_infinite]'}`}
          style={{
            animationDuration: seconds + 's',
            animationDirection: reverse ? 'reverse' : undefined,
            animationPlayState: paused ? 'paused' : undefined,
          }}
        >
          {children}
        </div>
      ))}
    </div>
  );
}
