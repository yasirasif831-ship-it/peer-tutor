const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const say = t => $('#msg').textContent = t;

async function call(url, body) {
  const r = await fetch('/api/' + url, body && { method: 'POST', body: JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) {
    if (r.status === 401 && $('#view')) location.href = '/';
    say(data.error); throw new Error(data.error);
  }
  return data;
}
function onSubmit(id, url, done) {
  $(id).onsubmit = async e => {
    e.preventDefault();
    await call(url, Object.fromEntries(new FormData(e.target)));
    done(e.target);
  };
}

if ($('#login')) {
  // already logged in? skip the login page (also when the Back button restores it)
  window.addEventListener('pageshow', async () => { if ((await fetch('/api/data')).ok) location.replace('/app.html'); });
  onSubmit('#login', 'login', () => location.replace('/app.html'));
  document.querySelectorAll('.eye').forEach(b => b.onclick = () => b.previousElementSibling.type = b.previousElementSibling.type === 'password' ? 'text' : 'password');
  $('#adm').onchange = () => say('Admin selected. Enter your admin email and password.');
  $('#forgot').onclick = () => say('Ask your admin to reset your account.');
  const view = v => { $('#signin').hidden = v !== 'signin'; $('#signup').hidden = v !== 'signup'; say(''); $('.hero h1').textContent = v === 'signup' ? 'Welcome!' : 'Welcome Back!'; $('.hero p').textContent = v === 'signup' ? 'Register to start your learning journey' : 'Log in to continue your learning journey'; };
  const remember = () => { try { localStorage.setItem('registered', '1'); } catch {} };
  let known = false;
  try { known = !!localStorage.getItem('registered'); } catch {}
  view(known || location.pathname === '/admin' ? 'signin' : 'signup');   // first visit: register first
  if (location.pathname === '/admin') {
    $('#adm').checked = true; $('#login .roles').hidden = true; $('.hero h1').textContent = 'Admin Login';
    $('.hero p').textContent = 'Manage Peer Tutor';
    document.querySelectorAll('[data-view], label[for=adm]').forEach(x => x.parentElement.hidden = true);
  }
  document.querySelectorAll('[data-view]').forEach(x => x.onclick = () => view(x.dataset.view));
  $('#login').addEventListener('submit', () => $('#login [name=email]').value && remember());
  onSubmit('#register', 'register', f => {
    const { email, role } = Object.fromEntries(new FormData(f));
    f.reset(); remember(); view('signin');
    $('#login [name=email]').value = email;
    $(`#login [value=${role}]`).checked = true;
    say('Account created. Enter your password to log in.');
  });
} else {
  let d, tab = 'Home', query = '';
  const tabs = { student: ['Home', 'Find Tutor', 'My Bookings', 'Profile'], tutor: ['Home', 'Register Course', 'Profile'], admin: ['Home', 'Courses', 'Users', 'Profile'] };
  const opts = a => a.map(v => `<option>${v}</option>`).join('');
  const field = (label, name, extra = '') => `<label>${label}<input name="${name}" ${extra} required></label>`;
  const empty = t => `<p class="item">${t}</p>`;
  const session = c => `<div class="item" data-id="${c.id}"><div><b>${esc(c.subject)} with ${esc(d.me.role === 'student' ? c.tutor : c.student)}</b><small>${new Date(c.starts_at).toLocaleString()} · ${c.status}</small><small>${esc(c.notes)}</small></div>` +
    (c.status === 'Scheduled' ? `<a class="btn" target="_blank" rel="noopener" href="https://meet.jit.si/PeerTutor-UMT-${c.id}">Join</a>` : '') +
    (d.me.role !== 'student' ? `<select aria-label="Status">${['Scheduled', 'Completed', 'Absent', 'Cancelled'].map(s => `<option ${s === c.status ? 'selected' : ''}>${s}</option>`).join('')}</select><input aria-label="Notes" placeholder="Notes" value="${esc(c.notes)}"><button class="save">Save</button>` : '') + '</div>';
  const course = c => `<div class="item"><div><b>${esc(c.subject)} (${esc(c.code)})</b><small>${esc(c.tutor)} · Semester ${esc(c.semester)} · ${esc(c.experience)} · PKR ${c.rate}/hr</small><small>${esc(c.description)}</small></div>` +
    (d.me.role === 'student' ? `<form class="book"><input type="hidden" name="course_id" value="${c.id}"><input type="datetime-local" name="starts_at" aria-label="Date and time" required><button>Book</button></form>`
      : `<em>${c.status}</em>` + (d.me.role === 'admin' && c.status === 'Pending' ? `<button class="review" data-id="${c.id}" data-s="Approved">Approve</button><button class="review" data-id="${c.id}" data-s="Rejected">Reject</button>` : '')) + '</div>';
  const list = (a, fn, none) => a.map(fn).join('') || empty(none);
  const found = () => list(d.courses.filter(c => (c.subject + c.tutor + c.code).toLowerCase().includes(query.toLowerCase())), course, 'No tutor found.');

  function show() {
    const { me, classes, courses, users } = d, upcoming = classes.filter(c => c.status === 'Scheduled');
    const hello = `<section class="welcome"><div><h1>Welcome Back,<br>${esc(me.name)}!</h1><p>${{ student: 'Find the best tutor for your needs.', tutor: 'Manage your courses and sessions.', admin: 'Review courses and manage users.' }[me.role]}</p></div><div class="books" aria-hidden="true">🎓<i></i><i></i></div></section>`;
    let html = '';
    if (tab === 'Home' && me.role === 'student') html = hello + `<input id="search" placeholder="🔍  Search Tutor or Subject..." aria-label="Search"><h2>Subjects</h2><div class="subjects">${[['🧮', 'Math'], ['&lt;/&gt;', 'Programming'], ['⚛️', 'Physics'], ['📖', 'English']].map(([i, s]) => `<button data-subject="${s}"><span>${i}</span>${s}</button>`).join('')}</div><div class="between"><h2>Upcoming Session</h2><button class="link" data-tab="My Bookings">See All →</button></div>` + list(upcoming.slice(0, 1), session, 'No upcoming session.');
    else if (tab === 'Home' && me.role === 'admin') html = hello + '<div class="two">' + [['Students', users.filter(u => u.role === 'student').length], ['Tutors', users.filter(u => u.role === 'tutor').length], ['Pending courses', courses.filter(c => c.status === 'Pending').length], ['Sessions', classes.length]].map(([k, v]) => `<div class="item stat"><b>${v}</b>${k}</div>`).join('') + '</div><h2>Waiting for approval</h2>' + list(courses.filter(c => c.status === 'Pending'), course, 'No courses waiting.') + '<h2>All sessions</h2>' + list(classes, session, 'No sessions yet.');
    else if (tab === 'Home') html = hello + `<div class="item"><b>${upcoming.length} upcoming sessions</b><b>${courses.length} courses</b></div><h2>Sessions</h2>` + list(classes, session, 'No sessions yet.') + (me.role === 'tutor' ? '<h2>My courses</h2>' + list(courses, course, 'Register your first course.') : '');
    else if (tab === 'Find Tutor') html = `<h2>Find Tutor</h2><input id="search" placeholder="Search Tutor or Subject..." aria-label="Search" value="${esc(query)}"><div id="results">${found()}</div>`;
    else if (tab === 'My Bookings') html = '<h2>My Bookings</h2>' + list(classes, session, 'No bookings yet. Open Find Tutor to book.');
    else if (tab === 'Register Course') html = `<h1>Register a Course</h1><p>Add a university subject you can teach to UMT students.</p><div class="progress"></div><p class="step">TUTOR PROFILE • STEP 2 OF 3</p><h2>Course details</h2><form id="course"><label>University subject<select name="subject" required><option value="">Select the course you want to teach</option>${opts(['Math', 'Programming', 'Physics', 'English'])}</select></label><div class="two">${field('Course code', 'code', 'placeholder="e.g. SE-101"')}<label>Teaching level / semester<select name="semester" required><option value="">Select semester</option>${opts([1, 2, 3, 4, 5, 6, 7, 8])}</select></label>${field('Your experience', 'experience', 'placeholder="e.g. 2 years"')}${field('Hourly rate (PKR)', 'rate', 'type="number" min="1" placeholder="e.g. 800"')}</div><label>Short course description<textarea name="description" placeholder="What topics can you help students understand?" required></textarea></label><small>ℹ️ Your course will be reviewed before it appears to students.</small><button>Register Course</button></form>`;
    else if (tab === 'Courses') html = '<h2>Course reviews</h2>' + list(courses, course, 'No courses yet.');
    else if (tab === 'Users') html = `<h2>Add user</h2><form id="addUser"><input name="name" placeholder="Full name" aria-label="Name" required><input name="email" type="email" placeholder="Email" aria-label="Email" required><input name="password" type="password" minlength="8" placeholder="Password (8+ characters)" aria-label="Password" required><select name="role" aria-label="Type"><option value="student">Student</option><option value="tutor">Tutor</option></select><button>Add user</button></form><h2>Users</h2>` + users.map(u => `<div class="item"><div><b>${esc(u.name)}</b><small>${esc(u.email)} · ${u.role}</small></div>${u.role === 'admin' ? '' : `<button class="del" data-id="${u.id}">Delete</button>`}</div>`).join('');
    else html = `<h2>Profile</h2><div class="item"><div><b>${esc(me.name)}</b>${me.role === 'student' ? `<small>Email ID: ${esc(me.email || '')}</small>` : `<small>Username: ${esc((me.email || '').split('@')[0])}</small><small>Email: ${esc(me.email || '')}</small><small>Account type: ${me.role}</small>`}</div></div><button id="logout">Log out</button>`;
    $('#view').innerHTML = html;
    $('#nav').innerHTML = tabs[me.role].map(t => `<button class="${t === tab ? 'on' : ''}" data-tab="${t}">${t}</button>`).join('');
  }
  const load = async () => { d = await call('data'); show(); };
  const send = async (url, body, text) => { await call(url, body); await load(); say(text); };

  document.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'logout') { await call('logout', {}); location.replace('/'); }
    if (b.dataset.tab) { tab = b.dataset.tab; query = ''; say(''); show(); }
    if (b.dataset.subject) { tab = 'Find Tutor'; query = b.dataset.subject; show(); }
    if (b.matches('.save')) { const r = b.closest('.item'); await send('classes/update', { id: r.dataset.id, status: r.querySelector('select').value, notes: r.querySelector('input').value }, 'Saved.'); }
    if (b.matches('.review')) await send('courses/review', { id: b.dataset.id, status: b.dataset.s }, 'Course ' + b.dataset.s.toLowerCase() + '.');
    if (b.matches('.del')) { if (b.textContent === 'Delete') return b.textContent = 'Confirm delete'; await send('users/delete', { id: b.dataset.id }, 'User deleted.'); }
  };
  document.onsubmit = async e => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    if (e.target.id === 'course') { await call('courses', body); tab = 'Home'; await load(); say('Course sent for review.'); }
    else if (e.target.id === 'addUser') await send('users', body, 'User added.');
    else await send('book', body, 'Session booked.');
  };
  document.onkeyup = e => {
    if (e.target.id !== 'search') return;
    query = e.target.value;
    if (tab === 'Home' && e.key === 'Enter') { tab = 'Find Tutor'; show(); }
    else if (tab === 'Find Tutor') $('#results').innerHTML = found();
  };
  load();
  window.addEventListener('pageshow', e => { if (e.persisted) load(); });
}
