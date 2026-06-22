const db = require("e:/web/web-game/db/db");

const eliteClubs = [
  'Real Madrid',
  'Barcelona',
  'Manchester United Football Club',
  'Manchester City Football Club',
  'Liverpool',
  'Chelsea',
  'Arsenal',
  'Tottenham Hotspur Football Club',
  'Bayern Munich',
  'Borussia Dortmund',
  'Juventus',
  'AC Milan',
  'Football Club Internazionale Milano S.p.A.',
  'Paris Saint-Germain Football Club',
  'Club Atlético de Madrid S.A.D.',
  'Sevilla Fútbol Club S.A.D.',
  'Bayer 04 Leverkusen Fußball',
  'Benfica',
  'Futebol Clube do Porto',
  'Borussia Verein für Leibesübungen 1900 Mönchengladbach'
];

async function checkNames() {
  const database = await db.getDB();
  console.log("Checking exact spellings in DB...");
  for (const club of eliteClubs) {
    const row = await database.get("SELECT id, name, display_name FROM teams WHERE name = ?", [club]);
    if (row) {
      console.log(`[MATCH] Target: "${club}" -> DB Name: "${row.name}", Display Name: "${row.display_name}"`);
    } else {
      console.log(`[MISSING] Target: "${club}" was not found!`);
      // Try to find a partial match
      const suggestions = await database.all("SELECT id, name, display_name FROM teams WHERE name LIKE ?", [`%${club.split(' ')[0]}%`]);
      console.log(`  Suggestions for ${club}:`);
      for (const sug of suggestions) {
        console.log(`    - "${sug.name}" (display: "${sug.display_name}")`);
      }
    }
  }
  process.exit(0);
}

checkNames().catch(err => {
  console.error(err);
  process.exit(1);
});
