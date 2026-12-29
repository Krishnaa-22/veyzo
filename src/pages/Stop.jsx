import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/auth';
import Topbar from '../components/Topbar';
import { stopReminders } from '../lib/account';
import { usePage } from '../lib/usePage';
import { GuestBar } from './SharedRequest';

/* Where "Stop these emails" in a reminder leads. Opening it is enough. */
export default function Stop() {
  usePage('review', 'Reminders · Veyzo');
  const { user } = useAuth();
  const { secret } = useParams();
  const [state, setState] = useState({ done: false, problem: '' });

  useEffect(() => {
    let here = true;
    stopReminders(secret).then((problem) => here && setState({ done: !problem, problem }));
    return () => {
      here = false;
    };
  }, [secret]);

  return (
    <>
      {user ? <Topbar /> : <GuestBar />}
      <main className="mx-auto flex w-[min(760px,100%_-_2*var(--spacing-edge))] shrink-0 grow flex-col pt-3 pb-edge">
        <section className="grid gap-3 rounded-[32px] bg-white p-[clamp(20px,4vw,40px)] text-[16px] leading-[1.55] text-jet shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)]">
          <h1 className="my-0 font-display text-[clamp(38px,7vw,64px)] leading-[0.96] font-semibold text-balance uppercase">
            {state.done ? 'No more reminders' : 'Reminders'}
          </h1>
          <p className="my-0" role="status">
            {state.problem ||
              (state.done
                ? 'We will not email you about your reviews any more. You can switch it on again in your account, under Notifications.'
                : 'One moment…')}
          </p>
          <p className="my-0">
            <Link className="font-semibold text-cherry" to="/">
              Go to Veyzo
            </Link>
          </p>
        </section>
      </main>
    </>
  );
}
