// All Firebase Firestore access is in this file.
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ credential: cert(require('./serviceAccountKey.json')) });
const fs = getFirestore();
const row = d => d.exists ? { id: d.id, ...d.data() } : null;

module.exports = {
  get: async (col, id) => /^[\w-]+$/.test(id) ? row(await fs.collection(col).doc(id).get()) : null,
  list: async (col, field, value) => (await (field ? fs.collection(col).where(field, '==', value) : fs.collection(col)).get()).docs.map(row),
  add: async (col, data, id) => { const ref = id ? fs.collection(col).doc(id) : fs.collection(col).doc(); await ref.create(data); },
  update: (col, id, data) => fs.collection(col).doc(id).update(data),
  remove: (col, id) => fs.collection(col).doc(id).delete(),
};
