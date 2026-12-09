/**
 * Loads backend/dibbs/bounty-catalog.json into a campus's bounties. Adds new
 * rows and updates existing ones by slug; never deletes, never changes status,
 * never touches claims. Safe to run more than once.
 *
 *   npm run bounties:import                         # local database, Arizona
 *   npm run bounties:import -- --campus arizona
 *   npm run bounties:import -- --file other.json
 *
 * Writes to DATABASE_URL when it is set. Sample rows ("isDemo") are refused
 * there unless you add --allow-demo, so made-up prices are never published to
 * real students by accident. Stop the local backend first: the local database
 * can only be opened by one process.
 */
function flag(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main(): Promise<void> {
  const { env } = await import('../backend/env');
  const { db, dbKind, pgPool, pglite } = await import('../backend/db/client');
  const { runMigrations } = await import('../backend/db/migrate');
  const { campuses } = await import('../backend/db/schema');
  const { BOUNTY_CATALOG_PATH, importBountyCatalog, readBountyCatalog } = await import('../backend/dibbs/catalog');
  const { eq } = await import('drizzle-orm');

  const file = flag('--file') ?? BOUNTY_CATALOG_PATH;
  const slug = flag('--campus') ?? 'arizona';
  const rows = readBountyCatalog(file);
  const demo = rows.filter((r) => r.isDemo).length;

  if (env.databaseUrl && demo > 0 && !process.argv.includes('--allow-demo')) {
    throw new Error(
      `${demo} of ${rows.length} rows are sample (demo) bounties and DATABASE_URL is set. ` +
        'Remove them from the file, or add --allow-demo if you really want sample prices there.',
    );
  }

  console.log(`Database: ${dbKind}`);
  await runMigrations();

  const [campus] = await db.select().from(campuses).where(eq(campuses.slug, slug)).limit(1);
  if (!campus) throw new Error(`No campus with slug "${slug}". Run npm run db:seed (or db:seed-campus) first.`);

  const result = await importBountyCatalog(db, campus.id, rows);
  console.log(`${campus.name}: ${result.added} added, ${result.updated} updated (${demo} marked demo).`);

  await pgPool?.end();
  await pglite?.close();
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
