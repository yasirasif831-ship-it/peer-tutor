# Peer Tutor (Firebase)
1. In Firebase, create a Firestore database (production mode).
2. Project settings > Service accounts > Generate new private key. Save it here as serviceAccountKey.json. Keep it secret.
3. Change the admin password in server.js (search for addUser('Admin') before the first run.
4. In the VS Code terminal: npm install, then node server.js (or press F5).
5. Open http://localhost:3000 (admin: http://localhost:3000/admin, admin@demo.com).
Accounts, courses and sessions are saved in Firestore collections: users, courses, classes.
