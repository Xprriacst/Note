// Importe les notes de l'ancienne base SQLite (version mono-utilisateur) dans le compte Supabase d'un utilisateur.
//
//   DATABASE_URL=postgres://… node scripts/import-sqlite.js <chemin/note.db> <email du compte>
//
// Le compte doit déjà exister (inscrit ou invité dans Supabase). Les notes déjà présentes
// avec le même identifiant ne sont pas écrasées : le script peut être relancé sans risque.
import { DatabaseSync } from 'node:sqlite';
import { connectPostgres, normalizeNote, openStore } from '../server/db.js';

const [file, email] = process.argv.slice(2);
if (!file || !email || !process.env.DATABASE_URL) {
  console.error('Usage : DATABASE_URL=postgres://… node scripts/import-sqlite.js <note.db> <email>');
  process.exit(1);
}

const db = await connectPostgres(process.env.DATABASE_URL);
try {
  await openStore(db); // crée les tables si besoin
  const user = (await db.query('SELECT id FROM auth.users WHERE lower(email) = lower($1)', [email])).rows[0];
  if (!user) throw new Error(`Aucun compte Supabase pour ${email}. Créez-le ou invitez-le d'abord.`);

  const sqlite = new DatabaseSync(file, { readOnly: true });
  const rows = sqlite.prepare('SELECT data FROM notes').all();
  sqlite.close();

  let imported = 0;
  for (const row of rows) {
    const note = normalizeNote(JSON.parse(row.data));
    const res = await db.query(
      'INSERT INTO notes (user_id, id, data, updated_at) VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, id) DO NOTHING',
      [user.id, note.id, JSON.stringify(note), note.updatedAt],
    );
    imported += res.rowCount;
  }
  console.log(`${imported} note(s) importée(s) sur ${rows.length} pour ${email}.`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await db.close();
}
