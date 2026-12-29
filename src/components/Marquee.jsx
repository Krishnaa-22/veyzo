/* A column of cards that runs up without an end, or down with reverse. The cards are repeated so that there is
   no gap; it is only decoration, so what they say has to be on the page for screen readers as well. */
export default function Marquee({ children, reverse = false, paused = false, seconds = 40, repeat = 5 }) {
  return (
    <div className="group/run flex flex-col gap-4 [--gap:16px]" aria-hidden="true">
      {Array.from({ length: repeat }, (_, i) => (
        <div
          key={i}
          className="flex shrink-0 animate-[marqueeUp_linear_infinite] flex-col gap-4 group-hover/run:[animation-play-state:paused] motion-reduce:animate-none"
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
