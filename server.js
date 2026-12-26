const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const db = require('./db');

const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
const verify = (pw, stored) => crypto.timingSafeEqual(Buffer.from(hash(pw, stored.split(':')[0])), Buffer.from(stored));
const addUser = (name, email, pw, role) => db.add('users', { name, email: email.toLowerCase(), password: hash(pw), role },
  crypto.createHash('sha256').update(email.toLowerCase()).digest('hex')); // one account per email

const sessions = new Map(); // token -> user id (logins reset when the server restarts)
const fail = (status, msg) => { throw Object.assign(new Error(msg), { status }); };
const need = (...v) => v.every(x => typeof x === 'string' && x.trim()) || fail(400, 'Fill in all fields.');
const newUser = async (b, role) => {
  need(b.name, b.email, b.password);
  if (b.password.length < 8) fail(400, 'Password needs at least 8 characters.');
  try { await addUser(b.name.trim(), b.email.trim(), b.password, role); }
  catch (e) { if (e.code === 6) fail(400, 'That email is already registered.'); throw e; }
};

async function api(route, b, me, res, token) {
  if (route === 'POST /api/login') {
    need(b.email, b.password);
    const [u] = await db.list('users', 'email', b.email.trim().toLowerCase());
    if (!u || u.role !== b.role || !verify(b.password, u.password)) fail(401, 'Wrong email, password or account type.');
    const t = crypto.randomBytes(32).toString('hex');
    sessions.set(t, u.id);
    res.setHeader('Set-Cookie', `sid=${t}; HttpOnly; SameSite=Strict; Path=/${b.remember ? '; Max-Age=2592000' : ''}`);
    return {};
  }
  if (route === 'POST /api/register') { await newUser(b, b.role === 'tutor' ? 'tutor' : 'student'); return {}; }
  if (!me) fail(401, 'Please log in.');
  if (route === 'POST /api/logout') { sessions.delete(token); return {}; }
  const admin = me.role === 'admin';

  if (route === 'GET /api/data') {
    const users = (await db.list('users')).map(({ password, ...u }) => u);
    const name = id => users.find(u => u.id === id)?.name || 'Deleted user';
    const classes = (await (admin ? db.list('classes') : db.list('classes', `${me.role}_id`, me.id)))
      .map(c => ({ ...c, tutor: name(c.tutor_id), student: name(c.student_id) }))
      .sort((x, y) => x.starts_at.localeCompare(y.starts_at));
    const courses = (await (admin ? db.list('courses') : me.role === 'tutor' ? db.list('courses', 'tutor_id', me.id) : db.list('courses', 'status', 'Approved')))
      .map(c => ({ ...c, tutor: name(c.tutor_id) }));
    return { me, classes, courses, users: admin ? users : [] };
  }
  if (route === 'POST /api/classes/update' && me.role !== 'student') {
    if (!['Scheduled', 'Completed', 'Absent', 'Cancelled'].includes(b.status)) fail(400, 'Unknown status.');
    const c = await db.get('classes', String(b.id));
    if (!c || (!admin && c.tutor_id !== me.id)) fail(404, 'Class not found.');
    await db.update('classes', c.id, { status: b.status, notes: String(b.notes || '') });
    return {};
  }
  if (route === 'POST /api/courses' && me.role === 'tutor') {
    need(b.subject, b.code, b.semester, b.experience, b.rate, b.description);
    if (!(Number(b.rate) > 0)) fail(400, 'Enter an hourly rate above 0.');
    const { subject, code, semester, experience, description } = b;
    await db.add('courses', { tutor_id: me.id, subject, code, semester, experience, description, rate: Number(b.rate), status: 'Pending' });
    return {};
  }
  if (route === 'POST /api/book' && me.role === 'student') {
    need(b.course_id, b.starts_at);
    const c = await db.get('courses', b.course_id);
    if (c?.status !== 'Approved' || !(new Date(b.starts_at) > new Date())) fail(400, 'Choose a future date and time.');
    await db.add('classes', { tutor_id: c.tutor_id, student_id: me.id, subject: c.subject, starts_at: b.starts_at, status: 'Scheduled', notes: '' });
    return {};
  }
  if (!admin) fail(403, 'Not allowed.');
  if (route === 'POST /api/users') {
    if (!['tutor', 'student'].includes(b.role)) fail(400, 'Choose tutor or student.');
    await newUser(b, b.role); return {};
  }
  if (route === 'POST /api/users/delete') {
    const u = await db.get('users', String(b.id));
    if (!u || u.role === 'admin') fail(400, 'This user cannot be deleted.');
    for (const [col, field] of [['classes', 'tutor_id'], ['classes', 'student_id'], ['courses', 'tutor_id']])
      for (const r of await db.list(col, field, u.id)) await db.remove(col, r.id);
    await db.remove('users', u.id); return {};
  }
  if (route === 'POST /api/courses/review') {
    if (!['Approved', 'Rejected'].includes(b.status)) fail(400, 'Unknown status.');
    await db.update('courses', String(b.id), { status: b.status }); return {};
  }
  fail(404, 'Not found.');
}

const files = { '/': 'index.html', '/app.html': 'app.html', '/admin': 'index.html', '/hero.png': 'hero.png', '/style.css': 'style.css', '/app.js': 'app.js' };
const types = { '.html': 'text/html', '.png': 'image/png', '.css': 'text/css', '.js': 'text/javascript' };

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (!url.startsWith('/api/')) {
    const f = Object.hasOwn(files, url) && files[url];
    if (!f) return res.writeHead(404).end('Not found');
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] + '; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(__dirname, 'public', f)));
  }
  let raw = '';
  req.on('data', d => { raw += d; if (raw.length > 1e5) req.destroy(); });
  req.on('end', async () => {
    const send = (code, data) => res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
    try {
      const token = /(?:^|; )sid=(\w+)/.exec(req.headers.cookie || '')?.[1];
      const u = sessions.has(token) && await db.get('users', sessions.get(token));
                  const me = u ? { id: u.id, name: u.name, email: u.email, role: u.role } : null;
      send(200, await api(`${req.method} ${url}`, JSON.parse(raw || '{}') || {}, me, res, token));
    } catch (e) {
      if (!e.status) console.error(e);
      send(e.status || 500, { error: e.status ? e.message : 'Server error.' });
    }
  });
});

(async () => {
  const adminId = crypto.createHash('sha256').update('admin@demo.com').digest('hex');
  if (!(await db.get('users', adminId))) await addUser('Admin', 'admin@demo.com', 'Admin123@', 'admin'); // first run only
  server.listen(process.env.PORT || 3000, '127.0.0.1', () => console.log(`Open http://localhost:${process.env.PORT || 3000}`));
})().catch(e => { console.error('Could not connect to Firebase:', e.message); process.exit(1); });
