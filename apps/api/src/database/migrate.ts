import dataSource from './data-source';

/** Production migration entry (PROD2): runs the compiled migrations without ts-node or the TypeORM CLI. */
async function main() {
  await dataSource.initialize();
  try {
    const applied = await dataSource.runMigrations({ transaction: 'each' });
    console.log(applied.length ? `Applied migrations:\n${applied.map(m => `- ${m.name}`).join('\n')}` : 'No pending migrations');
  } finally {
    await dataSource.destroy();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
