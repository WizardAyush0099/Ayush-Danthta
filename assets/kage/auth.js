/* The nav's account control. Signed out it offers one quiet "Sign in"; signed
   in it becomes the avatar, and the avatar opens a small menu rather than
   Clerk's profile straight away. That menu is where the Admin link lives, at
   every width: on a phone the nav has no room for a second inline link, which
   is why the register was unreachable there. Nothing here blocks the first
   paint: the SDK is warmed when the browser is idle, and immediately if
   someone asks for it. */
(function () {
  var A = window.HimachalAuth;
  if (!A) return;

  var signIn = document.getElementById('clerkSignIn');
  var userBtn = document.getElementById('clerkUser');
  var avatar = document.getElementById('clerkAvatar');
  var name = document.getElementById('clerkName');
  var admin = document.getElementById('clerkAdmin');
  var mail = document.getElementById('acctMail');
  var acct = document.getElementById('acct');
  var menu = document.getElementById('acctMenu');
  var profile = document.getElementById('acctProfile');
  var signOut = document.getElementById('acctSignOut');
  if (!signIn || !userBtn) return;

  var clerk = null;

  function setMenu(open) {
    if (!menu) return;
    menu.hidden = !open;
    if (acct) acct.classList.toggle('open', open);
    userBtn.setAttribute('aria-expanded', String(!!open));
  }
  function menuOpen() { return !!menu && !menu.hidden; }

  function emailOf(user) {
    var p = user && (user.primaryEmailAddress || (user.emailAddresses && user.emailAddresses[0]));
    return (p && p.emailAddress) || '';
  }

  function render(user) {
    var signedIn = !!user;
    signIn.hidden = signedIn;
    userBtn.hidden = !signedIn;
    if (!signedIn) setMenu(false);
    if (admin) admin.hidden = !A.isAdmin(user);
    if (signedIn) {
      var url = user.imageUrl || user.profileImageUrl || '';
      if (url) {
        avatar.src = url;
        avatar.alt = '';
      }
      name.textContent = A.displayName(user);
      if (mail) mail.textContent = emailOf(user);
      userBtn.setAttribute('aria-label', 'Account — ' + name.textContent);
    }
  }

  function wire(c) {
    clerk = c;
    render(c.user);
    c.addListener(function (state) { render(state.user); });
  }

  function boot() {
    if (clerk) return Promise.resolve(clerk);
    return A.loadClerk().then(wire).catch(function () {
      /* Clerk unreachable (offline, blocked, or a key mismatch): leave the
         page exactly as it was rather than showing a dead button. */
      signIn.hidden = true;
    });
  }

  signIn.addEventListener('click', function () {
    signIn.disabled = true;
    A.loadClerk()
      .then(function (c) {
        wire(c);
        c.openSignIn({ appearance: A.appearance });
      })
      .catch(function () {
        signIn.textContent = 'Sign-in unavailable';
      })
      .then(function () { signIn.disabled = false; });
  });

  userBtn.addEventListener('click', function (e) {
    /* the document listener below closes the menu on any outside click; this
       one must not bubble up to it and reopen what it just closed */
    e.stopPropagation();
    if (!clerk) {
      boot().then(function () { if (clerk) setMenu(true); });
      return;
    }
    setMenu(!menuOpen());
  });

  if (profile) profile.addEventListener('click', function () {
    setMenu(false);
    if (!clerk) return boot().then(function () {
      if (clerk) clerk.openUserProfile({ appearance: A.appearance });
    });
    clerk.openUserProfile({ appearance: A.appearance });
  });

  if (signOut) signOut.addEventListener('click', function () {
    setMenu(false);
    if (!clerk) return;
    signOut.disabled = true;
    clerk.signOut()
      .then(function () { render(null); })
      .catch(function () {})
      .then(function () { signOut.disabled = false; });
  });

  document.addEventListener('click', function (e) {
    if (menuOpen() && acct && !acct.contains(e.target)) setMenu(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && menuOpen()) {
      setMenu(false);
      userBtn.focus();
    }
  });

  // Keep the signed-in state honest on other tabs.
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && clerk) render(clerk.user);
  });

  // Warm the SDK after the scene has had a chance to build.
  var idle = window.requestIdleCallback || function (fn) { return setTimeout(fn, 2600); };
  idle(function () { boot(); });
})();
