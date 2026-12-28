import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { forgetAccount, getProfile } from '../lib/account';
import Confirm from './Confirm';
import { forgetQueries } from '../lib/queries';
import { askInstall, installWay } from '../lib/install';
import { signOut } from '../lib/storage';
import { ACCOUNT_ICONS, AccountIcon, Avatar } from './Avatar';

const LINKS = [
  ['profile', 'user', 'My Profile'],
  ['settings', 'set', 'Account Settings'],
  ['notifications', 'bell', 'Notifications & Preferences'],
];

/* Opens the logout question from anywhere, such as the Logout button in settings */
export const askLogout = () => window.dispatchEvent(new Event('veyzo:logout'));

export default function AccountMenu() {
  const [open, setOpen] = useState(false);
  const [, refresh] = useState(0);
  const { search } = useLocation();
  const navigate = useNavigate();
  const button = useRef(null);
  const dialog = useRef(null);
  const steps = useRef(null);

  useEffect(() => {
    const click = (e) => {
      if (!button.current.contains(e.target)) setOpen(false); // a press anywhere else closes the menu
    };
    const key = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const profileChanged = () => refresh((n) => n + 1);
    const logout = () => dialog.current.showModal();
    document.addEventListener('click', click);
    document.addEventListener('keydown', key);
    window.addEventListener('veyzo:profile', profileChanged);
    window.addEventListener('veyzo:install', profileChanged);
    window.addEventListener('veyzo:logout', logout);
    return () => {
      document.removeEventListener('click', click);
      document.removeEventListener('keydown', key);
      window.removeEventListener('veyzo:profile', profileChanged);
      window.removeEventListener('veyzo:install', profileChanged);
      window.removeEventListener('veyzo:logout', logout);
    };
  }, []);

  function logOut() {
    forgetAccount();
    forgetQueries();
    signOut();
    navigate('/signin');
  }

  const install = installWay();

  return (
    <div className="pointer-events-auto relative">
      <button
        ref={button}
        type="button"
        className="grid size-10 shrink-0 cursor-pointer items-center justify-items-center overflow-hidden rounded-full border border-white bg-white p-0 text-jet transition-[border-color,box-shadow] hover:border-white hover:shadow-[0px_0px_0px_4px_rgb(255_255_255/0.25)] focus-visible:outline-white aria-expanded:border-white aria-expanded:shadow-[0px_0px_0px_4px_rgb(255_255_255/0.25)] xs:group-data-chat/topbar:border-mist xs:hover:group-data-chat/topbar:border-jet xs:hover:group-data-chat/topbar:shadow-[0px_0px_0px_4px_var(--color-pale)] xs:focus-visible:group-data-chat/topbar:outline-cherry xs:aria-expanded:group-data-chat/topbar:border-jet xs:aria-expanded:group-data-chat/topbar:shadow-[0px_0px_0px_4px_var(--color-pale)]"
        aria-label="Account menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Avatar src={getProfile().pic} />
      </button>
      {open && (
        <nav className="absolute top-12 right-0 w-62.5 animate-[0.18s_ease_1_none_drop] rounded-[20px] bg-white p-1.5 shadow-[0px_24px_50px_rgb(0_0_0/0.4)] motion-reduce:animate-none">
          {LINKS.map(([hash, icon, label]) => (
            <Link
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-[14px] bg-transparent p-2.5 text-left font-label text-[13px] leading-[normal] font-medium text-jet no-underline hover:bg-pale focus-visible:outline-white xs:focus-visible:group-data-chat/topbar:outline-cherry"
              key={hash}
              to={`/account/${hash}${search}`}
            >
              <AccountIcon path={ACCOUNT_ICONS[icon]} />
              {label}
            </Link>
          ))}
          {install && (
            <button
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-[14px] border-0 bg-transparent p-2.5 text-left font-label text-[13px] leading-[normal] font-medium text-jet hover:bg-pale focus-visible:outline-white xs:focus-visible:group-data-chat/topbar:outline-cherry"
              type="button"
              onClick={() => (install === 'ask' ? askInstall() : steps.current.showModal())}
            >
              <AccountIcon path={ACCOUNT_ICONS.install} />
              Install Veyzo
            </button>
          )}
          <button
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-[14px] border-0 bg-transparent p-2.5 text-left font-label text-[13px] leading-[normal] font-medium text-cherry transition-[background,border-color] hover:border-jet hover:bg-pale! focus-visible:outline-white aria-pressed:border-jet aria-pressed:bg-jet aria-pressed:text-white xs:focus-visible:group-data-chat/topbar:outline-cherry in-[.page-ask]:xl:px-5.5 in-[.page-ask]:xl:py-3.5 in-[.page-ask]:xl:text-[15px]"
            type="button"
            onClick={askLogout}
          >
            <AccountIcon path={ACCOUNT_ICONS.out} />
            Logout
          </button>
        </nav>
      )}
      <Confirm ref={dialog} title="Log out of Veyzo?" yes="Log out" onYes={logOut}>
        Your profile, requests and their chats stay saved in your account.
      </Confirm>
      <Confirm ref={steps} title="Install Veyzo" yes="Got it">
        1. Tap the Share button of your browser.
        <br />
        2. Choose “Add to Home Screen”, then “Add”.
        <br />
        You sign in once more when you open it from there.
      </Confirm>
    </div>
  );
}
