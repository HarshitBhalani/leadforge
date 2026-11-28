// Back up the database now: npm run db:backup  (also runs automatically every night while the worker is up)
import { backupDatabase } from "../worker/changes/backup";

backupDatabase()
  .then((f) => console.log(`Backup saved: ${f}\nRestore: gunzip -c "${f}" | docker exec -i leadforge-db-1 psql -U leadforge -d leadforge`))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
