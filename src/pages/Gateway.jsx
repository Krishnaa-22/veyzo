import { useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Topbar from '../components/Topbar';
import Changed from '../components/Changed';
import MyQueries from '../components/MyQueries';
import { DiscoverArt, ReviewArt } from '../components/ChoiceArt';
import { usePage } from '../lib/usePage';

/* Choice page: find a product, write a review, and track your requests */
export default function Gateway() {
  usePage('gateway', 'Choose your Veyzo experience');
  const { search } = useLocation();
  const preview = new URLSearchParams(search).get('preview') === '1';
  const suffix = preview ? '?preview=1' : '';

  return (
    <>
      <Topbar />
      <main className="relative z-1 mx-auto w-[calc(100%_-_2*var(--spacing-edge))] shrink-0 grow pt-[clamp(62px,9vh,108px)] pb-edge max-md:pt-6 md:flex md:flex-col md:justify-start md:pt-0">
        <section className="mx-auto mb-11.5 max-w-290 animate-[0.7s_cubic-bezier(0.2,0.75,0.25,1)_1_both_rise] text-center max-md:mb-7.5 md:mb-[clamp(12px,3vh,36px)] md:w-full">
          <div className="inline-flex items-center gap-2.25 font-label text-[13px] leading-[normal] font-medium tracking-normal text-white normal-case before:h-px before:w-5.5 before:bg-cherry">
            Your experience starts here
          </div>
          <h1 className="mt-4.25 mb-3.25 font-display text-[clamp(46px,9.4vh,92px)] leading-[0.96] font-semibold tracking-normal text-balance whitespace-normal text-white uppercase max-md:text-[clamp(46px,13vw,64px)] md:mt-[clamp(5px,1.2vh,15px)] md:mb-[clamp(4px,1vh,12px)]">
            What brings you here today?
          </h1>
          <p className="my-0 font-label text-[17px] leading-[1.5] font-normal text-mist">
            Every great decision starts somewhere. Choose how you'd like to begin.
          </p>
        </section>
        <Changed className="mx-auto mb-2 w-full max-w-190" />
        <section
          className="mx-auto grid grid-cols-[1fr_1fr] gap-[clamp(10px,1.4vw,20px)] max-md:grid-cols-[1fr] md:w-full"
          aria-label="Choose your Veyzo experience"
        >
          <Choice
            to={'/discovery' + suffix}
            Art={DiscoverArt}
            title="Need a suggestion?"
            about="Ask people who already own it."
            action="Find my product"
          />
          <Choice
            dark
            to={'/review/new' + suffix}
            Art={ReviewArt}
            title="Write a review"
            about="Tell people if it's still good."
            action="Review something I own"
          />
        </section>
        <MyQueries />
        <p className="mx-auto mt-7.5 mb-0 text-center text-[11px] leading-[1.6] text-muted max-md:mt-5.5 md:mt-[clamp(8px,1.6vh,24px)] md:w-full">
          You can switch between discovering products and sharing experiences whenever you like.
        </p>
      </main>
    </>
  );
}

/* The whole card is the link, not only its button */
function Choice({ dark, to, Art, title, about, action }) {
  /* goes up when the drawing has to play again */
  const [round, setRound] = useState(0);
  const started = useRef(Date.now());
  function replay(e) {
    /* not on a touch screen, and not while it still plays */
    if (e.pointerType !== 'mouse' || Date.now() - started.current < 2600) return;
    started.current = Date.now();
    setRound((n) => n + 1);
  }
  return (
    <div
      className="group/choice relative flex h-full animate-[0.7s_cubic-bezier(0.2,0.75,0.25,1)_1_both_rise] flex-col overflow-hidden rounded-[32px] bg-cherry text-left text-white transition-[box-shadow,scale] duration-350 ease-[cubic-bezier(0.2,0.75,0.25,1)] [--accent:#C8102E] hover:shadow-[0px_24px_44px_-18px_rgb(11_11_12/0.6)] has-[a:active]:scale-[0.985] data-dark:bg-[#26272a] motion-reduce:scale-100"
      onPointerEnter={replay}
      data-dark={dark ? '' : undefined}
      style={{ animationDelay: dark ? '.12s' : undefined }}
    >
      <div className="relative flex h-36 w-full shrink-0 items-center justify-center overflow-hidden bg-transparent before:absolute before:size-61.25 before:rounded-full before:border before:border-white/22 before:mask-[linear-gradient(#000000_45%,transparent_82%)] before:shadow-[0px_0px_0px_25px_rgb(255_255_255/0.07),0px_0px_0px_50px_rgb(255_255_255/0.05)] md:h-[clamp(120px,25vh,300px)]">
        <Art round={round} />
      </div>
      <div className="flex grow flex-col px-5.5 pt-3 pb-5.5 md:px-[clamp(24px,2.6vw,44px)] md:pb-[clamp(18px,3vh,32px)]">
        <h2 className="my-0 font-display text-[clamp(36px,5.4vh,52px)] leading-[0.98] font-semibold tracking-normal text-balance whitespace-normal text-white uppercase">
          {title}
        </h2>
        <p className="mt-2 mb-0 font-label text-[16px] leading-[1.5] font-normal text-white md:text-[17px]">{about}</p>
        <div className="mt-auto pt-4.5">
          <Link
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-5.5 font-label text-[15px] leading-[normal] font-semibold text-jet no-underline transition-[background] duration-300 group-hover/choice:bg-[#e3e4e7] before:absolute before:inset-0 before:z-2 before:rounded-[32px] focus-visible:outline-none focus-visible:before:outline-3 focus-visible:before:-outline-offset-6 focus-visible:before:outline-white focus-visible:before:outline-solid"
            to={to}
          >
            {action}
            <span
              className="transition-transform duration-300 group-hover/choice:translate-x-0.5 group-hover/choice:-translate-y-0.5 motion-reduce:transition-none"
              aria-hidden="true"
            >
              ↗
            </span>
          </Link>
        </div>
      </div>
    </div>
  );
}
