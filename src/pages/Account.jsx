import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Confirm from '../components/Confirm';
import Topbar from '../components/Topbar';
import { askLogout } from '../components/AccountMenu';
import { ACCOUNT_ICONS, AccountIcon, Avatar } from '../components/Avatar';
import { SAMPLE_AVATARS } from '../lib/sampleAvatars';
import { deleteAccount, forgetAccount, getPrefs, getProfile, loadAccount, savePref, saveProfile } from '../lib/account';
import { eraseQueries } from '../lib/queries';
import { accountDeleted, useAuth } from '../auth/auth';
import { cropSquare } from '../lib/image';
import { myReviews } from '../lib/liveChat';
import { billsWaiting } from '../lib/bills';
import { reportsWaiting } from '../lib/reports';
import { usePage } from '../lib/usePage';

const titleStyle =
  'uppercase whitespace-normal text-balance my-0 text-jet font-display text-[clamp(26px,2.4vw,34px)] font-semibold leading-[0.98] tracking-normal';
const inputStyle =
  'p-3 w-full border border-mist rounded-[14px] bg-white text-jet font-label text-[14px] font-normal leading-[normal] xl:py-3.75 xl:px-4 xl:text-[16px] hover:border-smoke';
const linkButtonStyle =
  'justify-self-start cursor-pointer py-2.75 px-4 border border-mist rounded-full bg-white text-jet font-label text-[13px] font-semibold leading-[normal] no-underline transition-[background,border-color] hover:border-jet';
const sectionStyle = 'grid content-start gap-4 border-0 border-t border-solid border-line pt-6 xl:text-[16px]';
const boxStyle = 'rounded-[14px] border border-solid border-line bg-pale/60 px-4 py-3 xl:py-3.75';
const buttonStyle =
  'cursor-pointer py-2.75 px-4 border border-mist rounded-full bg-white text-jet font-label text-[13px] font-semibold leading-[normal] transition-[background,border-color] aria-pressed:border-jet aria-pressed:bg-jet aria-pressed:text-white hover:border-jet';
const CODES = ['+91', '+1', '+44', '+61', '+65', '+971'];

/* The tabs down the side: address, icon, short name, page title, panel */
const TABS = [
  ['profile', 'user', 'Profile', 'My Profile', Profile],
  ['settings', 'set', 'Settings', 'Account Settings', Settings],
  ['notifications', 'bell', 'Notifications', 'Notifications & Preferences', Notifications],
];

/* The saved profile, or null while it is loading for the first time on this device */
function useProfile() {
  const saved = () => (getProfile().uid ? getProfile() : null);
  const [profile, setProfile] = useState(saved);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let here = true;
    const refresh = () => setProfile(saved());
    window.addEventListener('veyzo:profile', refresh);
    if (!saved())
      loadAccount().then((text) => {
        if (here) setProblem(text);
      });
    return () => {
      here = false;
      window.removeEventListener('veyzo:profile', refresh);
    };
  }, []);
  return { profile, problem };
}

const Waiting = ({ problem }) => (
  <p className="my-0 text-[15px] text-muted" role="status">
    {problem || 'Loading…'}
  </p>
);

export default function Account() {
  usePage('account', 'Your account · Veyzo');
  const view = useParams()['*'];
  const current = Math.max(
    0,
    TABS.findIndex(([path]) => path === view),
  );
  const [, , , title, View] = TABS[current];
  const [toast, setToast] = useState({ text: '', bad: false, show: false });
  const timer = useRef();
  const navigate = useNavigate();
  const { search } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function notify(text, bad = false) {
    clearTimeout(timer.current);
    setToast({ text, bad, show: true });
    timer.current = setTimeout(() => setToast({ text, bad: false, show: false }), 2800);
  }

  return (
    <>
      <Topbar />
      <main className="mx-auto flex w-[calc(100%_-_2*var(--spacing-edge))] shrink-0 grow flex-col pt-3 pb-edge">
        <button
          type="button"
          className="shrink-0 cursor-pointer self-start rounded-full border-0 bg-transparent px-0 py-2 -my-2 font-label text-[13px] leading-[normal] font-semibold text-white transition-[background,border-color] hover:underline hover:underline-offset-[6px] focus-visible:outline-white"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/gateway' + search))}
        >
          ← Back
        </button>
        <h1 className="mt-5 mb-2 shrink-0 font-display text-[clamp(44px,7vw,76px)] leading-[0.96] font-semibold tracking-normal text-balance whitespace-normal text-white uppercase">
          {title}
        </h1>
        <div className="flex shrink-0 grow flex-col rounded-[32px] bg-white shadow-[0px_24px_44px_-30px_rgb(11_11_12/0.35)] md:flex-row">
          <Tabs current={current} search={search} />
          <div className="flex min-w-0 grow flex-col p-[clamp(18px,4vw,30px)] xl:p-[clamp(28px,3vw,48px)]">
            <View key={view} notify={notify} />
          </div>
        </div>
      </main>
      <div
        className="pointer-events-none fixed bottom-6 left-[50%] transform-[translateX(-50%)] rounded-full bg-jet px-4.5 py-3 text-[13px] text-white opacity-0 transition-[opacity] duration-250 data-bad:bg-cherry-deep data-show:opacity-100"
        role="status"
        data-show={toast.show ? '' : undefined}
        data-bad={toast.bad ? '' : undefined}
      >
        {toast.text}
      </div>
    </>
  );
}

/* A column on laptops, a row on phones. The cherry line slides to the open tab.
   Tabs replace each other in the history, so "Back" still leaves the page. */
function Tabs({ current, search }) {
  return (
    <nav
      className="shrink-0 border-0 border-solid border-line max-md:border-b max-md:px-2 md:w-52 md:border-r md:py-[clamp(18px,3vw,40px)] xl:w-64"
      aria-label="Account"
    >
      <div className="relative flex md:flex-col" style={{ '--tab': current }}>
        {TABS.map(([path, icon, label], i) => (
          <Link
            className="flex h-13 items-center gap-2.5 font-label text-[14px] leading-[normal] font-medium text-muted no-underline transition-[color] hover:text-jet focus-visible:-outline-offset-3 aria-[current]:font-semibold aria-[current]:text-jet max-md:flex-1 max-md:justify-center max-md:gap-1.5 max-md:text-[13px] md:pr-4 md:pl-[clamp(18px,2.4vw,36px)] xl:text-[16px]"
            key={path}
            to={'/account/' + path + search}
            replace
            aria-current={i === current ? 'page' : undefined}
          >
            <AccountIcon path={ACCOUNT_ICONS[icon]} className="size-5 shrink-0 max-md:size-4.5" />
            {label}
          </Link>
        ))}
        <span
          className="pointer-events-none absolute bg-cherry transition-[transform] duration-250 motion-reduce:transition-none max-md:-bottom-px max-md:left-0 max-md:h-0.75 max-md:w-1/3 max-md:transform-[translateX(calc(var(--tab)*100%))] md:top-0 md:-right-px md:h-13 md:w-0.75 md:transform-[translateY(calc(var(--tab)*100%))]"
          aria-hidden="true"
        />
      </div>
    </nav>
  );
}

function Rows({ list }) {
  return (
    <dl className="my-0 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2.5 text-[14px] xl:text-[16px]">
      {list.map(([label, value]) => (
        <Row key={label} label={label} value={value} />
      ))}
    </dl>
  );
}

function Row({ label, value }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="ml-0 wrap-anywhere">{value || 'Not added'}</dd>
    </>
  );
}

const details = (p) => [
  ['Full name', p.name],
  ['Phone', p.phone ? (p.code || '+91') + ' ' + p.phone : ''],
  ['Email', p.email],
  ['City', p.city],
];

function Field({ label, ...props }) {
  return (
    <label className="grid gap-2 text-[13px] font-semibold xl:text-[14px]">
      {label}
      <input className={inputStyle} {...props} />
    </label>
  );
}

function Profile({ notify }) {
  const { profile, problem } = useProfile();
  const [editing, setEditing] = useState(false);

  if (!profile) return <Waiting problem={problem} />;
  if (!editing && profile.name)
    return (
      <section className="flex grow flex-col gap-7 xl:gap-8 xl:text-[16px]">
        <span className="grid size-33 shrink-0 cursor-default items-center justify-items-center overflow-hidden rounded-full border border-solid border-jet/25 bg-pale text-jet max-md:self-center xl:size-[clamp(132px,12vw,200px)]">
          <Avatar src={profile.pic} icon="size-[40%]" />
        </span>
        <dl className="my-0 grid gap-x-[clamp(20px,3vw,48px)] gap-y-5 md:grid-cols-[1fr_1fr] xl:gap-y-6">
          {details(profile).map(([label, value]) => (
            <div className="grid content-start gap-2" key={label}>
              <dt className="text-[13px] font-semibold xl:text-[14px]">{label}</dt>
              <dd className={`ml-0 text-[15px] wrap-anywhere xl:text-[17px] ${boxStyle} ${value ? '' : 'text-muted'}`}>
                {value || 'Not added'}
              </dd>
            </div>
          ))}
        </dl>
        <button
          type="button"
          className="max-md:mt-auto cursor-pointer self-start rounded-full border border-cherry bg-cherry px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-white transition-[background,border-color] hover:border-cherry-deep hover:bg-cherry-deep max-md:self-stretch max-md:py-3.75"
          onClick={() => setEditing(true)}
        >
          Edit Profile
        </button>
      </section>
    );

  return (
    <ProfileForm
      profile={profile}
      notify={notify}
      onCancel={() => setEditing(false)}
      onSaved={() => {
        setEditing(false);
        notify('Profile saved.');
      }}
    />
  );
}

function ProfileForm({ profile, notify, onCancel, onSaved }) {
  const [pic, setPic] = useState(profile.pic || '');
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef(null);

  async function choosePhoto(e) {
    const chosen = e.target.files[0];
    e.target.value = ''; // so the same file can be chosen again
    if (!chosen) return;
    try {
      setPic(await cropSquare(chosen));
      setFileName(chosen.name);
    } catch {
      notify('That file is not a readable image.', true);
    }
  }

  function pick(src) {
    setPic(src);
    setFileName('');
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const d = {};
    for (const k of ['name', 'code', 'phone', 'city']) d[k] = e.target.elements[k].value.trim();
    d.phone = d.phone.replace(/[\s-]/g, '');
    let problem = '';
    if (d.name.length < 2) problem = 'Enter your full name.';
    else if (!(d.code === '+91' ? /^[6-9]\d{9}$/ : /^\d{6,14}$/).test(d.phone))
      problem = 'Enter a valid phone number (10 digits for +91).';
    setError(problem);
    if (problem) return;
    setBusy(true);
    problem = await saveProfile({ ...d, pic });
    if (!problem) return onSaved();
    setBusy(false);
    setError(problem);
  }

  return (
    <form
      className="mb-0 grid shrink-0 grow content-start gap-4.5 md:gap-y-[clamp(18px,3.2vh,32px)] xl:grid-cols-[1fr_1fr] xl:gap-x-[clamp(20px,3vw,48px)] xl:text-[16px]"
      noValidate
      onSubmit={submit}
    >
      <div className="flex items-center gap-4" role="group" aria-label="Profile picture">
        <span className="grid size-21 shrink-0 cursor-default items-center justify-items-center overflow-hidden rounded-full border border-solid border-jet/25 bg-pale text-jet">
          <Avatar src={pic} />
        </span>
        <div className="grid min-w-0 justify-items-start gap-2">
          <span className="text-[13px] font-semibold xl:text-[14px]">Profile picture (optional)</span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              className="cursor-pointer rounded-full border border-solid border-jet bg-jet px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-white transition-[background,border-color] hover:border-muted hover:bg-muted"
              type="button"
              onClick={() => file.current.click()}
            >
              {pic ? 'Change image' : 'Upload image'}
            </button>
            {pic && (
              <button
                className="cursor-pointer border-0 bg-transparent px-0 py-2 font-label text-[13px] leading-[normal] font-semibold text-cherry hover:text-cherry-deep hover:underline hover:underline-offset-4"
                type="button"
                onClick={() => pick('')}
              >
                Remove
              </button>
            )}
          </div>
          {fileName && <span className="max-w-full truncate text-[13px] text-muted">{fileName}</span>}
          <input ref={file} type="file" accept="image/*" hidden onChange={choosePhoto} />
        </div>
      </div>
      <div
        className="grid max-w-93 grid-cols-6 content-start gap-2.5 max-xs:gap-1"
        role="group"
        aria-label="Profile icons"
      >
        <span className="col-span-full text-[13px] text-muted">Or pick a profile icon</span>
        {SAMPLE_AVATARS.map(({ name, src }) => (
          <button
            className="aspect-square w-full cursor-pointer rounded-full border-solid border-transparent bg-transparent p-0.5 font-label text-[13px] leading-[normal] font-semibold text-jet transition-[transform,border-color] hover:transform-[translateY(-3px)] aria-pressed:border-jet aria-pressed:text-white"
            key={name}
            type="button"
            aria-label={'Profile icon: ' + name}
            aria-pressed={pic === src}
            onClick={() => pick(src)}
          >
            <img className="block size-[100%] rounded-full" src={src} alt="" />
          </button>
        ))}
      </div>
      <Field label="Full name" name="name" defaultValue={profile.name} autoComplete="name" maxLength={60} />
      <div className="grid grid-cols-[100px_1fr] gap-2.5">
        <label className="grid gap-2 text-[13px] font-semibold xl:text-[14px]">
          Code
          <select
            className="w-full rounded-[14px] border-mist bg-white p-3 font-label text-[14px] leading-[normal] font-normal text-jet hover:border-smoke xl:px-4 xl:py-3.75 xl:text-[16px]"
            name="code"
            defaultValue={profile.code || '+91'}
          >
            {CODES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <Field label="Phone number" name="phone" defaultValue={profile.phone} type="tel" inputMode="numeric" />
      </div>
      <Field label="Email address (used to sign in)" defaultValue={profile.email} type="email" readOnly />
      <Field label="City / location (optional)" name="city" defaultValue={profile.city} maxLength={100} />
      <p className="my-0 max-w-[75ch] text-[13px] text-cherry-deep xl:col-span-full" role="alert">
        {error}
      </p>
      <div className="flex flex-wrap items-center gap-2 xl:col-span-full">
        <button className="cursor-pointer rounded-full border border-cherry bg-cherry px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-white transition-[background,border-color] hover:border-cherry-deep hover:bg-cherry-deep">
          {busy ? 'Saving…' : 'Save Changes'}
        </button>
        {profile.name && (
          <button className={buttonStyle} type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

/* A checkbox drawn as a switch */
function Preference({ name, label, notify }) {
  const [on, setOn] = useState(() => getPrefs()[name]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const refresh = () => setOn(getPrefs()[name]);
    window.addEventListener('veyzo:profile', refresh);
    return () => window.removeEventListener('veyzo:profile', refresh);
  }, [name]);
  return (
    <label
      className={`flex cursor-pointer items-center justify-between gap-4 text-[14px] leading-[1.4] hover:border-smoke xl:text-[16px] ${boxStyle}`}
    >
      {label}
      <input
        className="relative my-0 mr-0 ml-0 h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-smoke transition-[background] before:absolute before:top-0.5 before:left-0.5 before:size-5 before:rounded-full before:bg-white before:transition-[transform] before:content-[''] checked:bg-cherry checked:before:transform-[translateX(20px)]"
        type="checkbox"
        checked={on}
        disabled={busy}
        onChange={async (e) => {
          const next = e.target.checked;
          setOn(next);
          setBusy(true);
          const problem = await savePref(name, next);
          setBusy(false);
          if (problem) setOn(!next);
          notify(problem || 'Preference saved.', !!problem);
        }}
      />
    </label>
  );
}

/* Asks once more in place: Delete, then Confirm or ×, then "Deleted!" for two seconds */
function DeleteButton({ label, onDelete }) {
  const [step, setStep] = useState('idle'); // idle, sure, done
  const button = useRef(null);
  const width = useRef(0);
  const sure = step === 'sure';

  /* the button glides to the width of its new label */
  useLayoutEffect(() => {
    const el = button.current;
    if (!el) return;
    const before = width.current;
    width.current = el.offsetWidth;
    if (before && before !== width.current && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      el.animate([{ width: before + 'px' }, { width: width.current + 'px' }], { duration: 260, easing: 'ease-out' });
  }, [step]);

  useEffect(() => {
    if (step !== 'done') return;
    const timer = setTimeout(() => setStep('idle'), 2000);
    return () => clearTimeout(timer);
  }, [step]);

  function press(e) {
    if (!sure) return setStep('sure');
    if (e.detail > 1) return; // a double click must not delete
    width.current = 0;
    setStep('done');
    onDelete();
  }

  function cancel() {
    setStep('idle');
    button.current.focus();
  }

  if (step === 'done') return <p className="my-0 flex h-10 items-center px-4 text-[14px] text-muted">Deleted!</p>;

  const face = (on, away) =>
    `flex items-center gap-2 transition-[opacity,transform] duration-150 motion-reduce:transition-none ${on ? 'delay-100' : `absolute left-4 opacity-0 ${away}`}`;

  return (
    <div className="flex h-10 items-center gap-2">
      <button
        ref={button}
        className={`relative flex h-10 cursor-pointer items-center overflow-hidden rounded-full border px-4 font-label text-[13px] leading-[normal] font-semibold whitespace-nowrap transition-[background,border-color,color,scale] active:scale-[0.97] ${sure ? 'border-cherry bg-cherry text-white hover:border-cherry-deep hover:bg-cherry-deep' : 'border-mist bg-white text-cherry hover:border-jet'}`}
        type="button"
        onClick={press}
      >
        <span className={face(!sure, '-translate-y-1.5')} aria-hidden={sure}>
          <AccountIcon className="size-4 shrink-0" path="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
          {label}
        </span>
        <span className={face(sure, 'translate-y-1.5')} aria-hidden={!sure}>
          <AccountIcon className="size-4 shrink-0" path="m5 12.5 4.5 4.5L19 7.5" />
          Confirm
        </span>
      </button>
      <button
        className={`grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-solid border-mist bg-white p-0 text-jet transition-[opacity,scale,visibility,background,border-color] hover:border-jet hover:bg-pale ${sure ? '' : 'invisible scale-75 opacity-0'}`}
        type="button"
        aria-label="Cancel"
        onClick={cancel}
      >
        <AccountIcon className="size-4" path="M6 6l12 12M18 6 6 18" />
      </button>
    </div>
  );
}

function Settings({ notify }) {
  const { search } = useLocation();
  const { user } = useAuth();
  const { profile, problem } = useProfile();
  /* the reviews you wrote in real communities; null until they are loaded */
  const [reviews, setReviews] = useState(null);
  /* how many reports and bills are waiting; null for everyone who does not moderate */
  const [waiting, setWaiting] = useState(null);
  useEffect(() => {
    let here = true;
    Promise.all([reportsWaiting(), billsWaiting()]).then(
      ([reports, bills]) => here && setWaiting(reports === null ? null : reports + (bills || 0)),
    );
    myReviews().then(({ data }) => here && data && setReviews(data));
    return () => {
      here = false;
    };
  }, []);

  async function erase() {
    const text = await saveProfile({ name: '', code: '', phone: '', city: '', pic: '' });
    notify(text || 'Profile details deleted.', !!text);
  }

  const question = useRef(null);
  const [leaving, setLeaving] = useState(false);
  async function leave() {
    setLeaving(true);
    const text = await deleteAccount();
    setLeaving(false);
    if (text) return notify(text, true);
    eraseQueries();
    forgetAccount();
    accountDeleted();
  }

  return (
    <div className="grid grow content-start gap-x-[clamp(28px,4vw,64px)] gap-y-7 xl:grid-cols-[1fr_1fr]">
      <section className={sectionStyle + ' border-t-0! pt-0!'}>
        <h2 className={titleStyle}>Personal information</h2>
        {profile ? <Rows list={details(profile)} /> : <Waiting problem={problem} />}
        <Link className={linkButtonStyle} to={'/account/profile' + search}>
          Edit in My Profile
        </Link>
      </section>
      <section className={sectionStyle + ' xl:border-t-0! xl:pt-0!'}>
        <h2 className={titleStyle}>Account details</h2>
        <Rows
          list={[
            ['Member since', new Date(user.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })],
            ['Contributions', reviews ? String(reviews.length) : '…'],
            ['XP', reviews ? String(reviews.reduce((sum, r) => sum + r.xp, 0)) : '…'],
          ]}
        />
      </section>
      <section className={sectionStyle}>
        <h2 className={titleStyle}>Privacy settings</h2>
        <Preference name="showName" label="Show my first name on my contributions" notify={notify} />
        <DeleteButton label="Delete my profile details" onDelete={erase} />
        <button
          type="button"
          className={linkButtonStyle + ' text-cherry!'}
          disabled={leaving}
          onClick={() => question.current.showModal()}
        >
          {leaving ? 'Deleting your account…' : 'Delete my account'}
        </button>
        <Confirm ref={question} title="Delete your account?" yes="Delete account" onYes={leave}>
          Your profile, photos and requests will be deleted, with the communities of your requests and everyone’s
          messages in them. What you wrote in other communities stays there without your name. This cannot be undone.
        </Confirm>
      </section>
      <section className={sectionStyle}>
        <h2 className={titleStyle}>Notification preferences</h2>
        <Link className={linkButtonStyle} to={'/account/notifications' + search}>
          Manage notifications
        </Link>
      </section>
      {waiting !== null && (
        <section className={sectionStyle}>
          <h2 className={titleStyle}>Moderating</h2>
          <Link className={linkButtonStyle} to="/reports">
            Reports{waiting ? ` (${waiting})` : ''}
          </Link>
        </section>
      )}
      <button
        className="cursor-pointer justify-self-start rounded-full border border-mist bg-white px-4 py-2.75 font-label text-[13px] leading-[normal] font-semibold text-jet transition-[background,border-color] hover:border-jet aria-pressed:border-jet aria-pressed:text-white xl:col-span-full"
        type="button"
        onClick={askLogout}
      >
        Logout
      </button>
    </div>
  );
}

function Notifications({ notify }) {
  return (
    <section className="grid content-start gap-3">
      <Preference name="replies" label="Alert me to new replies in a community" notify={notify} />
      <Preference name="invites" label="Show pending count on Invitations" notify={notify} />
      <Preference name="reminders" label="Email me the reminders I asked for" notify={notify} />
      <p className="my-0 mt-2 max-w-[75ch] text-[13px] text-muted">
        The first two are in-app only. We email you only the reminders you ticked in a review or a request, three for each
        at most. No texts or push messages are sent.
      </p>
    </section>
  );
}
