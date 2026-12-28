import { useAuth } from '../auth/auth';
import Topbar from '../components/Topbar';
import { CONTACT, PRIVACY, UPDATED } from '../lib/privacy';
import { usePage } from '../lib/usePage';
import { GuestBar } from './SharedRequest';

const titleStyle = 'mt-0 mb-3 font-display text-[28px] leading-[1] font-semibold text-balance uppercase';

/* What Veyzo keeps about people, in plain words. The text is in lib/privacy.js. */
export default function Privacy() {
  usePage('review', 'Privacy · Veyzo');
  const { user } = useAuth();

  return (
    <>
      {user ? <Topbar /> : <GuestBar />}
      <main className="mx-auto flex w-[min(760px,100%_-_2*var(--spacing-edge))] shrink-0 grow flex-col pt-3 pb-edge">
        <article className="grid gap-8 rounded-[32px] bg-white p-[clamp(20px,4vw,40px)] text-[16px] leading-[1.55] text-jet shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)]">
          <header>
            <h1 className="mt-0 mb-3 font-display text-[clamp(38px,7vw,64px)] leading-[0.96] font-semibold text-balance uppercase">
              Your privacy
            </h1>
            <p className="my-0 text-muted">
              What Veyzo keeps about you, who can see it, and what you can do about it. Last changed on {UPDATED}.
            </p>
          </header>
          {PRIVACY.map(([title, points]) => (
            <section key={title} className="border-t border-line pt-6">
              <h2 className={titleStyle}>{title}</h2>
              <ul className="my-0 grid gap-2.5 pl-5">
                {points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </section>
          ))}
          <section className="border-t border-line pt-6">
            <h2 className={titleStyle}>Contact</h2>
            <p className="my-0">
              {CONTACT ? (
                <>
                  Questions and requests about your data:{' '}
                  <a className="font-semibold wrap-anywhere text-cherry" href={'mailto:' + CONTACT}>
                    {CONTACT}
                  </a>
                </>
              ) : (
                'Our contact address will be added here before Veyzo opens to the public.'
              )}
            </p>
          </section>
        </article>
      </main>
    </>
  );
}
