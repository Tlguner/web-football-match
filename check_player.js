const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const path = require('path');

(async () => {
  const db = await open({ filename: path.join(__dirname, 'game.db'), driver: sqlite3.Database });

  const total    = (await db.get('SELECT COUNT(*) as c FROM players')).c;
  const withTeams= (await db.get('SELECT COUNT(DISTINCT player_id) as c FROM player_teams')).c;
  const noTeams  = total - withTeams;

  console.log('\n=== Genel İstatistik ===');
  console.log('Toplam oyuncu       :', total);
  console.log('Takım geçmişi OLAN  :', withTeams, `(${Math.round(withTeams/total*100)}%)`);
  console.log('Takım geçmişi YOK   :', noTeams,   `(${Math.round(noTeams/total*100)}%)`);

  // Kaç takımla oynamış dağılımı
  const dist = await db.all(`
    SELECT team_count, COUNT(*) as player_count FROM (
      SELECT player_id, COUNT(*) as team_count FROM player_teams GROUP BY player_id
    ) sub GROUP BY team_count ORDER BY team_count
  `);
  console.log('\n=== Takım sayısı dağılımı ===');
  dist.slice(0, 10).forEach(r => console.log(`  ${r.team_count} takım → ${r.player_count} oyuncu`));
  if (dist.length > 10) {
    const rest = dist.slice(10).reduce((a, r) => a + r.player_count, 0);
    console.log(`  5+ takım → ${rest} oyuncu (toplam)`);
  }

  // Tanınmış bazı oyuncuları kontrol et
  const stars = ['Messi', 'Ronaldo', 'Neymar', 'Mbappe', 'Benzema', 'Ibrahimovic', 'Rooney', 'Zidane', 'Maradona'];
  console.log('\n=== Yıldız oyuncular ===');
  for (const s of stars) {
    const p = await db.get('SELECT id, name FROM players WHERE name LIKE ? LIMIT 1', [`%${s}%`]);
    if (!p) { console.log(`  ${s}: DB'de yok`); continue; }
    const cnt = (await db.get('SELECT COUNT(*) as c FROM player_teams WHERE player_id = ?', [p.id])).c;
    if (cnt > 0) {
      const teams = await db.all(
        `SELECT COALESCE(t.display_name, t.name) as team FROM player_teams pt JOIN teams t ON pt.team_id = t.id WHERE pt.player_id = ?`,
        [p.id]
      );
      console.log(`  ${p.name}: ${cnt} takım → ${teams.map(t => t.team).join(', ')}`);
    } else {
      console.log(`  ${p.name}: takım geçmişi YOK`);
    }
  }

  await db.close();
})().catch(console.error);
