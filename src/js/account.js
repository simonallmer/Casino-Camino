// The guest book. A guest signs it once, with a name of their own, and the house knows them after that.
// Firebase Authentication keeps the email and password; Firestore keeps the name:
//   usernames/{name in lowercase} → { uid }        one guest per name
//   users/{uid}                   → { username }   one name per guest
// firestore.rules enforces both. The config below is the public web config, safe to ship.

const CONFIG = {
  apiKey: 'AIzaSyAHI1IugmS4mAII7dEu2CFRezRqOiALwl8',
  authDomain: 'casino-camino.firebaseapp.com',
  projectId: 'casino-camino',
};
const SDK = 'https://www.gstatic.com/firebasejs/12.6.0/firebase-';
const KEY = 'camino_guest_v1';
const NAME = /^[A-Za-z0-9_]{3,20}$/;

// off in the demo, and in the file opened straight from disk
const open = /^https?:$/.test(location.protocol) && !/Demo/.test(document.title);

let state = { status: 'out', username: null, email: null };
let cached = null;
try { cached = open && localStorage.getItem(KEY); } catch { /* ignore */ }
if (cached && NAME.test(cached)) state = { status: 'in', username: cached, email: null };

const listeners = new Set();
function set(next) {
  state = next;
  try { state.username ? localStorage.setItem(KEY, state.username) : localStorage.removeItem(KEY); } catch { /* ignore */ }
  listeners.forEach(fn => fn(state));
}

export const account = {
  get name() { return state.status === 'in' ? `@${state.username}` : null; },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};

// ── Firebase, fetched only once it is needed
let loading = null, joining = false, turn = 0;
function load() {
  return loading ??= (async () => {
    const [App, A, F] = await Promise.all(['app', 'auth', 'firestore-lite'].map(m => import(`${SDK}${m}.js`)));
    const app = App.initializeApp(CONFIG);
    const fb = { A, F, auth: A.getAuth(app), db: F.getFirestore(app) };
    await fb.auth.authStateReady();
    A.onAuthStateChanged(fb.auth, () => { if (!joining) recognise(fb); });
    return fb;
  })().catch(err => { loading = null; throw err; });
}

async function recognise(fb) {
  const mine = ++turn, user = fb.auth.currentUser;
  if (!user) { set({ status: 'out', username: null, email: null }); return; }
  try {
    const snap = await fb.F.getDoc(fb.F.doc(fb.db, 'users', user.uid));
    if (mine !== turn) return;
    set(snap.exists()
      ? { status: 'in', username: snap.data().username, email: user.email }
      : { status: 'unnamed', username: null, email: user.email });
  } catch (err) {
    console.warn('guest book:', err);
    // can't reach the book just now: keep the name we last knew
    if (mine === turn && state.status === 'in') set({ ...state, email: user.email });
  }
}

const fail = code => Object.assign(new Error(code), { code });
const nameDoc = (fb, name) => fb.F.doc(fb.db, 'usernames', name.toLowerCase());

async function claim(fb, user, name) {
  const batch = fb.F.writeBatch(fb.db);
  batch.set(nameDoc(fb, name), { uid: user.uid });
  batch.set(fb.F.doc(fb.db, 'users', user.uid), { username: name, createdAt: fb.F.serverTimestamp() });
  try {
    await batch.commit();
  } catch (err) {
    const owner = await fb.F.getDoc(nameDoc(fb, name)).catch(() => null);
    if (owner?.exists() && owner.data().uid !== user.uid) throw fail('name-taken');
    throw err;
  }
  turn++;
  set({ status: 'in', username: name, email: user.email });
}

async function join(name, email, password) {
  if (!NAME.test(name)) throw fail('name-shape');
  const fb = await load();
  if ((await fb.F.getDoc(nameDoc(fb, name))).exists()) throw fail('name-taken');
  joining = true;
  try {
    const { user } = await fb.A.createUserWithEmailAndPassword(fb.auth, email, password);
    try {
      await claim(fb, user, name);
    } catch (err) {
      // the account exists but the name did not stick: ask for the name again
      set({ status: 'unnamed', username: null, email: user.email });
      throw err;
    }
  } finally { joining = false; }
}

async function signIn(email, password) {
  const fb = await load();
  joining = true;
  try { await fb.A.signInWithEmailAndPassword(fb.auth, email, password); } finally { joining = false; }
  await recognise(fb);
}

async function signOut() {
  const fb = await load();
  await fb.A.signOut(fb.auth);
  turn++;
  set({ status: 'out', username: null, email: null });
}

function explain(err) {
  switch (err?.code) {
    case 'name-shape': return 'A name is 3 to 20 letters, numbers or underscores, without spaces.';
    case 'name-taken': return 'Another guest already goes by that name.';
    case 'auth/email-already-in-use': return 'That email has already signed the book. Try signing in.';
    case 'auth/invalid-email': case 'auth/missing-email': return 'That doesn’t look like an email address.';
    case 'auth/weak-password': case 'auth/missing-password': case 'auth/password-does-not-meet-requirements': return 'Choose a password of at least 6 characters.';
    case 'auth/invalid-credential': case 'auth/wrong-password': case 'auth/user-not-found': return 'That email and password don’t match.';
    case 'auth/too-many-requests': return 'Too many tries. Give it a few minutes.';
    case 'auth/network-request-failed': case 'unavailable': return 'The house can’t reach the guest book. Check your connection.';
    case 'auth/operation-not-allowed': case 'auth/configuration-not-found': return 'The guest book isn’t open yet. Come back a little later.';
    default: console.error(err); return 'Something went wrong at the desk. Try again in a moment.';
  }
}

// ── the book itself
if (open) {
  const btn = document.createElement('button');
  btn.className = 'guest-btn';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20c.9-3.8 3.7-5.7 7.2-5.7s6.3 1.9 7.2 5.7"/></svg><span></span>';
  document.querySelector('.topbar-right').prepend(btn);

  const book = document.createElement('dialog');
  book.className = 'guestbook';
  book.setAttribute('aria-labelledby', 'guestbook-title');
  document.body.append(book);
  // what happens in the book stays in the book: no walking the house while typing
  for (const type of ['keydown', 'wheel', 'touchstart', 'touchend']) book.addEventListener(type, e => e.stopPropagation(), { passive: true });

  let page = 'join', busy = false, sentTo = null;

  const field = (name, label, attrs, hint = '') => `
    <label class="gb-field"><span>${label}</span><input name="${name}" required ${attrs}>${hint ? `<small>${hint}</small>` : ''}</label>`;
  const nameField = `
    <label class="gb-field"><span>Username</span><span class="gb-at"><i aria-hidden="true">@</i><input name="username" required type="text" autocomplete="nickname" autocapitalize="none" autocorrect="off" spellcheck="false" minlength="3" maxlength="21"></span><small>3 to 20 letters, numbers or underscores</small></label>`;
  const emailField = field('email', 'Email', 'type="email" autocomplete="username" autocapitalize="none" spellcheck="false"');

  const PAGES = {
    join: () => ({ title: 'Sign the guest book.', lead: 'Choose the name the house will know you by.',
      body: nameField + emailField + field('password', 'Password', 'type="password" autocomplete="new-password" minlength="6"', 'At least 6 characters'),
      go: 'Create account', foot: '<button type="button" class="link" data-page="in">I have an account</button>' }),
    in: () => ({ title: 'Welcome back.',
      body: emailField + field('password', 'Password', 'type="password" autocomplete="current-password"'),
      go: 'Sign in', foot: '<button type="button" class="link" data-page="join">Create an account</button><button type="button" class="link" data-page="reset">Forgot password</button>' }),
    reset: () => sentTo
      ? { title: 'Look in your letters.', lead: 'If that address has signed the book, a link to choose a new password is on its way.',
          body: '', foot: '<button type="button" class="link" data-page="in">← Back to sign in</button>' }
      : { title: 'A new password.', lead: 'The house will send you a link to choose one.',
          body: emailField, go: 'Send the link', foot: '<button type="button" class="link" data-page="in">← Back to sign in</button>' },
    name: () => ({ title: 'And your name?', lead: 'You’re signed in, but the book has no name for you yet.',
      body: nameField, go: 'Take this name', foot: '<button type="button" class="link" data-out>Sign out</button>' }),
    me: () => ({ title: '', lead: 'The house knows you. You’re signed in.',
      body: '<p class="gb-email"></p>', foot: '<button type="button" class="btn ghost" data-out>Sign out</button>' }),
  };

  function draw() {
    const p = PAGES[page]();
    book.innerHTML = `
      <form novalidate>
        <button type="button" class="link gb-close" data-close>Close</button>
        <p class="kicker">The Guest Book</p>
        <h2 id="guestbook-title">${p.title}</h2>
        ${p.lead ? `<p class="gb-lead">${p.lead}</p>` : ''}
        ${p.body}
        <p class="gb-error" role="alert"></p>
        ${p.go ? `<button class="btn gb-go">${p.go}</button>` : ''}
        <div class="gb-foot">${p.foot}</div>
      </form>`;
    if (page === 'me') {
      book.querySelector('h2').textContent = account.name;
      book.querySelector('.gb-email').textContent = state.email || '';
    }
  }
  function turnTo(next) {
    if (busy) return;
    // keep what was already typed when moving between pages
    const typed = book.querySelector('input[name="email"]')?.value;
    page = next; sentTo = null;
    draw();
    const email = book.querySelector('input[name="email"]');
    if (email && typed) email.value = typed;
    book.querySelector('input')?.focus();
  }
  const pageFor = () => state.status === 'in' ? 'me' : state.status === 'unnamed' ? 'name' : 'join';

  function render() {
    const label = state.status === 'in' ? account.name : state.status === 'unnamed' ? 'Your name' : 'Sign in';
    btn.querySelector('span').textContent = label;
    btn.classList.toggle('known', state.status === 'in');
    btn.title = state.status === 'in' ? `Signed in as ${account.name}` : 'Sign in or create an account';
    btn.setAttribute('aria-label', btn.title);
    if (book.open && !busy && (page === 'me') !== (state.status === 'in')) { page = pageFor(); draw(); }
    else if (book.open && page === 'me') draw();
  }
  account.subscribe(render);
  render();

  btn.addEventListener('click', () => {
    page = pageFor(); sentTo = null;
    draw();
    book.showModal();
    // on touch, let the guest read the page before the keyboard comes up
    if (matchMedia('(pointer: fine)').matches) book.querySelector('input')?.focus();
    load().catch(err => { const e = book.querySelector('.gb-error'); if (e) e.textContent = explain({ code: 'auth/network-request-failed' }); console.warn('guest book:', err); });
  });

  book.addEventListener('click', async e => {
    e.stopPropagation();
    if (e.target === book || e.target.closest('[data-close]')) { if (!busy) book.close(); return; }
    const to = e.target.closest('[data-page]');
    if (to) { turnTo(to.dataset.page); return; }
    if (e.target.closest('[data-out]') && !busy) {
      busy = true;
      try { await signOut(); book.close(); }
      catch (err) { book.querySelector('.gb-error').textContent = explain(err); }
      finally { busy = false; }
    }
  });
  book.addEventListener('cancel', e => { if (busy) e.preventDefault(); });

  book.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    const form = e.target, val = n => form.elements[n]?.value ?? '';
    const name = val('username').trim().replace(/^@/, ''), email = val('email').trim(), password = val('password');
    const error = book.querySelector('.gb-error'), go = book.querySelector('.gb-go');
    if (!go) return;
    error.textContent = '';
    busy = true; go.disabled = true; form.classList.add('busy');
    const from = page;
    try {
      if (from === 'join') {
        if (!NAME.test(name)) throw fail('name-shape');
        if (!email) throw fail('auth/missing-email');
        if (password.length < 6) throw fail('auth/weak-password');
        await join(name, email, password);
      } else if (from === 'in') {
        if (!email || !password) throw fail('auth/invalid-credential');
        await signIn(email, password);
      } else if (from === 'reset') {
        if (!email) throw fail('auth/missing-email');
        const fb = await load();
        await fb.A.sendPasswordResetEmail(fb.auth, email).catch(err => { if (err.code !== 'auth/user-not-found') throw err; });
        sentTo = email;
      } else if (from === 'name') {
        if (!NAME.test(name)) throw fail('name-shape');
        const fb = await load();
        if (!fb.auth.currentUser) { set({ status: 'out', username: null, email: null }); page = 'in'; draw(); return; }
        await claim(fb, fb.auth.currentUser, name);
      }
      if (from === 'reset') draw();
      else if (state.status === 'unnamed') { page = 'name'; draw(); }
      else book.close();
    } catch (err) {
      // signing up may have made the account and only lost the name
      if (from === 'join' && state.status === 'unnamed') { page = 'name'; draw(); }
      book.querySelector('.gb-error').textContent = explain(err);
    } finally {
      busy = false;
      form.classList.remove('busy');
      go.disabled = false;
    }
  });

  // a guest who was here before is recognised on arrival
  let known = false;
  try { known = !!localStorage.getItem(KEY) || !!localStorage.getItem(KEY + '_open'); } catch { /* ignore */ }
  if (known) load().catch(err => console.warn('guest book:', err));
  listeners.add(s => { try { s.status === 'out' ? localStorage.removeItem(KEY + '_open') : localStorage.setItem(KEY + '_open', '1'); } catch { /* ignore */ } });
}
