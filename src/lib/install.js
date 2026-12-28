/* Putting Veyzo on the home screen. Chrome and its relatives hand over their own question, which can be asked once;
   Safari on iPhone and iPad has none, so there people get the steps. */
let question = null;

const tell = () => window.dispatchEvent(new Event('veyzo:install'));

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  question = e;
  tell();
});
window.addEventListener('appinstalled', () => {
  question = null;
  tell();
});

const opensAsApp = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
/* an iPad calls itself a Mac, but a Mac has no touch screen */
const apple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/* 'ask': the browser can ask. 'steps': explain how. '': already installed, or not possible here. */
export const installWay = () => (opensAsApp() ? '' : question ? 'ask' : apple() ? 'steps' : '');

export async function askInstall() {
  const now = question;
  question = null;
  tell();
  await now?.prompt();
}
