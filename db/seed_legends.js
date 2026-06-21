const fs = require('fs');
const path = require('path');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');

const DB_PATH = path.join(__dirname, '..', 'game.db');

// Helper to clean/generate display names
function generateDisplayName(fullName) {
  let n = fullName
    .replace(/\s*\(-?\s*\d{4}\s*\)\s*$/i, '')
    .replace(/\s+Football Club\s*$/i, '')
    .replace(/\s+Soccer Club\s*$/i, '')
    .replace(/\s+Futebol Clube\s*$/i, '')
    .replace(/\s+Futbol Club\s*$/i, '')
    .replace(/\s+AC\s*$/i, '')
    .replace(/\s+FC\s*$/i, '')
    .trim();
  return n || fullName;
}

const legendsData = [
  { name: "Pelé", country: "Brazil", position: "Forward", teams: ["Santos", "New York Cosmos"], value: 150000000 },
  { name: "Diego Maradona", country: "Argentina", position: "Midfielder", teams: ["Boca Juniors", "Barcelona", "Napoli", "Sevilla", "Newell's Old Boys"], value: 150000000 },
  { name: "Johan Cruyff", country: "Netherlands", position: "Forward", teams: ["Ajax", "Barcelona", "Los Angeles Aztecs", "Levante", "Feyenoord"], value: 120000000 },
  { name: "Franz Beckenbauer", country: "Germany", position: "Defender", teams: ["Bayern Munich", "New York Cosmos", "Hamburger SV"], value: 110000000 },
  { name: "Zinedine Zidane", country: "France", position: "Midfielder", teams: ["Bordeaux", "Juventus", "Real Madrid"], value: 130000000 },
  { name: "Ronaldo Nazário", country: "Brazil", position: "Forward", teams: ["Cruzeiro", "PSV Eindhoven", "Barcelona", "Inter Milan", "Real Madrid", "AC Milan", "Corinthians"], value: 140000000 },
  { name: "Michel Platini", country: "France", position: "Midfielder", teams: ["Nancy", "Saint-Etienne", "Juventus"], value: 100000000 },
  { name: "Marco van Basten", country: "Netherlands", position: "Forward", teams: ["Ajax", "AC Milan"], value: 110000000 },
  { name: "Ruud Gullit", country: "Netherlands", position: "Midfielder", teams: ["Feyenoord", "PSV Eindhoven", "AC Milan", "Sampdoria", "Chelsea"], value: 110000000 },
  { name: "Roberto Baggio", country: "Italy", position: "Forward", teams: ["Fiorentina", "Juventus", "AC Milan", "Bologna", "Inter Milan", "Brescia"], value: 100000000 },
  { name: "Paolo Maldini", country: "Italy", position: "Defender", teams: ["AC Milan"], value: 120000000 },
  { name: "Franco Baresi", country: "Italy", position: "Defender", teams: ["AC Milan"], value: 100000000 },
  { name: "Alessandro Del Piero", country: "Italy", position: "Forward", teams: ["Juventus", "Sydney FC", "Delhi Dynamos"], value: 90000000 },
  { name: "Francesco Totti", country: "Italy", position: "Forward", teams: ["Roma"], value: 95000000 },
  { name: "Dennis Bergkamp", country: "Netherlands", position: "Forward", teams: ["Ajax", "Inter Milan", "Arsenal"], value: 95000000 },
  { name: "Gheorghe Hagi", country: "Romania", position: "Midfielder", teams: ["Steaua Bucuresti", "Real Madrid", "Brescia", "Barcelona", "Galatasaray"], value: 90000000 },
  { name: "Alex de Souza", country: "Brazil", position: "Midfielder", teams: ["Palmeiras", "Flamengo", "Cruzeiro", "Fenerbahce", "Coritiba"], value: 85000000 },
  { name: "Romário", country: "Brazil", position: "Forward", teams: ["Vasco da Gama", "PSV Eindhoven", "Barcelona", "Flamengo", "Valencia", "Fluminense", "Al Sadd"], value: 110000000 },
  { name: "Rivaldo", country: "Brazil", position: "Forward", teams: ["Corinthians", "Palmeiras", "Deportivo La Coruna", "Barcelona", "AC Milan", "Olympiacos", "AEK Athens"], value: 105000000 },
  { name: "Cafu", country: "Brazil", position: "Defender", teams: ["Sao Paulo", "Zaragoza", "Palmeiras", "Roma", "AC Milan"], value: 95000000 },
  { name: "Roberto Carlos", country: "Brazil", position: "Defender", teams: ["Palmeiras", "Inter Milan", "Real Madrid", "Fenerbahce", "Corinthians", "Anzhi Makhachkala"], value: 110000000 },
  { name: "Luís Figo", country: "Portugal", position: "Midfielder", teams: ["Sporting CP", "Barcelona", "Real Madrid", "Inter Milan"], value: 110000000 },
  { name: "Rui Costa", country: "Portugal", position: "Midfielder", teams: ["Benfica", "Fiorentina", "AC Milan"], value: 90000000 },
  { name: "Gabriel Batistuta", country: "Argentina", position: "Forward", teams: ["Boca Juniors", "Fiorentina", "Roma", "Inter Milan"], value: 105000000 },
  { name: "Hernán Crespo", country: "Argentina", position: "Forward", teams: ["River Plate", "Parma", "Lazio", "Inter Milan", "Chelsea", "AC Milan", "Genoa"], value: 95000000 },
  { name: "Andriy Shevchenko", country: "Ukraine", position: "Forward", teams: ["Dynamo Kyiv", "AC Milan", "Chelsea"], value: 115000000 },
  { name: "Pavel Nedvěd", country: "Czech Republic", position: "Midfielder", teams: ["Sparta Prague", "Lazio", "Juventus"], value: 105000000 },
  { name: "Fabio Cannavaro", country: "Italy", position: "Defender", teams: ["Napoli", "Parma", "Inter Milan", "Juventus", "Real Madrid"], value: 100000000 },
  { name: "Alessandro Nesta", country: "Italy", position: "Defender", teams: ["Lazio", "AC Milan", "Montreal Impact"], value: 110000000 },
  { name: "Patrick Vieira", country: "France", position: "Midfielder", teams: ["Cannes", "AC Milan", "Arsenal", "Juventus", "Inter Milan", "Manchester City"], value: 100000000 },
  { name: "Robert Pires", country: "France", position: "Midfielder", teams: ["Metz", "Marseille", "Arsenal", "Villarreal", "Aston Villa"], value: 85000000 },
  { name: "Sol Campbell", country: "England", position: "Defender", teams: ["Tottenham Hotspur", "Arsenal", "Portsmouth", "Newcastle United"], value: 80000000 },
  { name: "Clarence Seedorf", country: "Netherlands", position: "Midfielder", teams: ["Ajax", "Sampdoria", "Real Madrid", "Inter Milan", "AC Milan"], value: 100000000 },
  { name: "Edgar Davids", country: "Netherlands", position: "Midfielder", teams: ["Ajax", "AC Milan", "Juventus", "Barcelona", "Inter Milan", "Tottenham Hotspur"], value: 90000000 },
  { name: "Michael Ballack", country: "Germany", position: "Midfielder", teams: ["Kaiserslautern", "Bayer Leverkusen", "Bayern Munich", "Chelsea"], value: 95000000 },
  { name: "Miroslav Klose", country: "Germany", position: "Forward", teams: ["Kaiserslautern", "Werder Bremen", "Bayern Munich", "Lazio"], value: 85000000 },
  { name: "Carles Puyol", country: "Spain", position: "Defender", teams: ["Barcelona"], value: 110000000 },
  { name: "Raúl González", country: "Spain", position: "Forward", teams: ["Real Madrid", "Schalke 04", "Al-Sadd", "New York Cosmos"], value: 110000000 },
  { name: "Iker Casillas", country: "Spain", position: "Goalkeeper", teams: ["Real Madrid", "Porto"], value: 115000000 },
  { name: "Samuel Eto'o", country: "Cameroon", position: "Forward", teams: ["Real Madrid", "Mallorca", "Barcelona", "Inter Milan", "Chelsea", "Everton", "Sampdoria", "Antalyaspor", "Konyaspor"], value: 120000000 },
  { name: "George Weah", country: "Liberia", position: "Forward", teams: ["Monaco", "Paris Saint-Germain", "AC Milan", "Chelsea", "Manchester City", "Marseille"], value: 110000000 },
  { name: "Hristo Stoichkov", country: "Bulgaria", position: "Forward", teams: ["CSKA Sofia", "Barcelona", "Parma", "Al-Nassr", "Chicago Fire", "D.C. United"], value: 95000000 },
  { name: "Henrik Larsson", country: "Sweden", position: "Forward", teams: ["Helsingborg", "Feyenoord", "Celtic", "Barcelona", "Manchester United"], value: 90000000 },
  { name: "Edwin van der Sar", country: "Netherlands", position: "Goalkeeper", teams: ["Ajax", "Juventus", "Fulham", "Manchester United"], value: 100000000 },
  { name: "Peter Schmeichel", country: "Denmark", position: "Goalkeeper", teams: ["Brondby", "Manchester United", "Sporting CP", "Aston Villa", "Manchester City"], value: 105000000 },
  { name: "Lothar Matthäus", country: "Germany", position: "Midfielder", teams: ["Borussia Monchengladbach", "Bayern Munich", "Inter Milan", "New York Red Bulls"], value: 110000000 },
  { name: "Jürgen Klinsmann", country: "Germany", position: "Forward", teams: ["Stuttgart", "Inter Milan", "Monaco", "Tottenham Hotspur", "Bayern Munich", "Sampdoria"], value: 95000000 },
  { name: "Alan Shearer", country: "England", position: "Forward", teams: ["Southampton", "Blackburn Rovers", "Newcastle United"], value: 100000000 },
  { name: "Ian Wright", country: "England", position: "Forward", teams: ["Crystal Palace", "Arsenal", "West Ham United", "Celtic", "Burnley"], value: 80000000 },
  { name: "Teddy Sheringham", country: "England", position: "Forward", teams: ["Millwall", "Nottingham Forest", "Tottenham Hotspur", "Manchester United", "Portsmouth", "West Ham United"], value: 80000000 },
  { name: "David Trezeguet", country: "France", position: "Forward", teams: ["Monaco", "Juventus", "River Plate", "Newell's Old Boys"], value: 90000000 },
  { name: "Youri Djorkaeff", country: "France", position: "Midfielder", teams: ["Strasbourg", "Monaco", "Paris Saint-Germain", "Inter Milan", "Kaiserslautern", "Bolton Wanderers", "Blackburn Rovers", "New York Red Bulls"], value: 85000000 },
  { name: "Claude Makélélé", country: "France", position: "Midfielder", teams: ["Nantes", "Marseille", "Celta Vigo", "Real Madrid", "Chelsea", "Paris Saint-Germain"], value: 95000000 },
  { name: "Lilian Thuram", country: "France", position: "Defender", teams: ["Monaco", "Parma", "Juventus", "Barcelona"], value: 105000000 },
  { name: "Laurent Blanc", country: "France", position: "Defender", teams: ["Montpellier", "Napoli", "Nimes", "Saint-Etienne", "Auxerre", "Barcelona", "Marseille", "Inter Milan", "Manchester United"], value: 90000000 },
  { name: "Gianfranco Zola", country: "Italy", position: "Forward", teams: ["Napoli", "Parma", "Chelsea", "Cagliari"], value: 85000000 },
  { name: "Javier Zanetti", country: "Argentina", position: "Defender", teams: ["Banfield", "Inter Milan"], value: 110000000 },
  { name: "Juan Sebastián Verón", country: "Argentina", position: "Midfielder", teams: ["Estudiantes", "Boca Juniors", "Sampdoria", "Parma", "Lazio", "Manchester United", "Chelsea", "Inter Milan"], value: 90000000 },
  { name: "Diego Simeone", country: "Argentina", position: "Midfielder", teams: ["Sevilla", "Atletico Madrid", "Inter Milan", "Lazio", "Racing Club"], value: 85000000 },
  { name: "Jay-Jay Okocha", country: "Nigeria", position: "Midfielder", teams: ["Eintracht Frankfurt", "Fenerbahce", "Paris Saint-Germain", "Bolton Wanderers", "Hull City"], value: 90000000 },
  { name: "Nwankwo Kanu", country: "Nigeria", position: "Forward", teams: ["Ajax", "Inter Milan", "Arsenal", "West Bromwich Albion", "Portsmouth"], value: 85000000 },
  { name: "Davor Šuker", country: "Croatia", position: "Forward", teams: ["Dinamo Zagreb", "Sevilla", "Real Madrid", "Arsenal", "West Ham United", "1860 Munich"], value: 90000000 },
  { name: "Predrag Mijatović", country: "Montenegro", position: "Forward", teams: ["Partizan", "Valencia", "Real Madrid", "Fiorentina", "Levante"], value: 85000000 },
  { name: "Christian Vieri", country: "Italy", position: "Forward", teams: ["Torino", "Venezia", "Atalanta", "Juventus", "Atletico Madrid", "Lazio", "Inter Milan", "AC Milan", "Monaco", "Fiorentina"], value: 100000000 },
  { name: "Filippo Inzaghi", country: "Italy", position: "Forward", teams: ["Piacenza", "Parma", "Atalanta", "Juventus", "AC Milan"], value: 95000000 },
  { name: "Deco", country: "Portugal", position: "Midfielder", teams: ["Corinthians", "Alverca", "Porto", "Barcelona", "Chelsea", "Fluminense"], value: 100000000 },
  { name: "Ricardo Carvalho", country: "Portugal", position: "Defender", teams: ["Porto", "Chelsea", "Real Madrid", "Monaco"], value: 90000000 },
  { name: "Petr Cech", country: "Czech Republic", position: "Goalkeeper", teams: ["Sparta Prague", "Rennes", "Chelsea", "Arsenal"], value: 110000000 },
  { name: "Wesley Sneijder", country: "Netherlands", position: "Midfielder", teams: ["Ajax", "Real Madrid", "Inter Milan", "Galatasaray", "Nice"], value: 110000000 },
  { name: "Dirk Kuyt", country: "Netherlands", position: "Forward", teams: ["Utrecht", "Feyenoord", "Liverpool", "Fenerbahce"], value: 80000000 },
  { name: "Rafael van der Vaart", country: "Netherlands", position: "Midfielder", teams: ["Ajax", "Hamburger SV", "Real Madrid", "Tottenham Hotspur", "Real Betis"], value: 85000000 },
  { name: "Ruud van Nistelrooy", country: "Netherlands", position: "Forward", teams: ["Heerenveen", "PSV Eindhoven", "Manchester United", "Real Madrid", "Hamburger SV", "Malaga"], value: 110000000 },
  { name: "David Trezeguet", country: "France", position: "Forward", teams: ["Monaco", "Juventus", "River Plate", "Newell's Old Boys"], value: 90000000 },
  { name: "Oliver Kahn", country: "Germany", position: "Goalkeeper", teams: ["Karlsruher SC", "Bayern Munich"], value: 115000000 },
  { name: "Eric Cantona", country: "France", position: "Forward", teams: ["Auxerre", "Marseille", "Bordeaux", "Montpellier", "Nimes", "Leeds United", "Manchester United"], value: 110000000 },
  { name: "Ryan Giggs", country: "Wales", position: "Midfielder", teams: ["Manchester United"], value: 105000000 },
  { name: "Paul Scholes", country: "England", position: "Midfielder", teams: ["Manchester United"], value: 100000000 },
  { name: "Roy Keane", country: "Ireland", position: "Midfielder", teams: ["Nottingham Forest", "Manchester United", "Celtic"], value: 95000000 },
  { name: "Gianluca Zambrotta", country: "Italy", position: "Defender", teams: ["Bari", "Juventus", "Barcelona", "AC Milan"], value: 90000000 },
  { name: "Gennaro Gattuso", country: "Italy", position: "Midfielder", teams: ["Perugia", "Rangers", "Salernitana", "AC Milan", "Sion"], value: 90000000 },
  { name: "Paul Gascoigne", country: "England", position: "Midfielder", teams: ["Newcastle United", "Tottenham Hotspur", "Lazio", "Rangers", "Middlesbrough", "Everton"], value: 85000000 },
  { name: "Alan Shearer", country: "England", position: "Forward", teams: ["Southampton", "Blackburn Rovers", "Newcastle United"], value: 100000000 }
];

async function seedLegends() {
  console.log("⚡ Historical Legends Seeding starting...");
  const db = await open({
    filename: DB_PATH,
    driver: sqlite3.Database
  });

  try {
    await db.run("PRAGMA foreign_keys = ON;");

    // Gather all unique teams from legends
    const uniqueTeams = new Set();
    legendsData.forEach(p => {
      p.teams.forEach(t => uniqueTeams.add(t.trim()));
    });

    console.log(`Found ${uniqueTeams.size} unique teams in historical list.`);

    // Insert any missing teams dynamically
    await db.run("BEGIN TRANSACTION;");
    
    // Get existing teams name map to prevent duplicate inserts
    const existingTeamsRows = await db.all("SELECT id, LOWER(name) as name_lower FROM teams;");
    const existingTeamsMap = new Map(); // name_lower -> id
    existingTeamsRows.forEach(row => existingTeamsMap.set(row.name_lower, row.id));

    const insertTeamStmt = await db.prepare("INSERT INTO teams (name, league, display_name) VALUES (?, ?, ?);");

    for (const teamName of uniqueTeams) {
      const tnLower = teamName.toLowerCase();
      if (!existingTeamsMap.has(tnLower)) {
        // Determine league heuristically based on team name
        let league = "Other";
        const tn = teamName.toLowerCase();
        if (["manchester united", "manchester city", "chelsea", "liverpool", "arsenal", "tottenham hotspur", "aston villa", "west ham united", "everton", "leicester city", "newcastle united", "fulham", "brentford", "brighton & hove albion", "southampton", "stoke city", "sunderland", "hull city", "crystal palace", "blackburn rovers", "millwall", "nottingham forest", "portsmouth", "leeds united", "aston villa", "middlesbrough", "bolton wanderers", "rangers"].some(t => tn.includes(t))) {
          league = "English Premier League";
        } else if (["real madrid", "barcelona", "atletico madrid", "sevilla", "real sociedad", "valencia", "villareal", "girona", "real betis", "athletic bilbao", "malaga", "zaragoza", "osasuna", "deportivo la coruna", "rayo vallecano", "levante", "celta vigo", "mallorca"].some(t => tn.includes(t))) {
          league = "Spanish La Liga";
        } else if (["juventus", "ac milan", "inter milan", "roma", "napoli", "lazio", "fiorentina", "atalanta", "palermo", "udinese", "verona", "sampdoria", "bologna", "genoa", "como", "brescia", "cagliari", "bari", "perugia", "salernitana", "venezia", "torino", "piacenza"].some(t => tn.includes(t))) {
          league = "Italian Serie A";
        } else if (["bayern munich", "borussia dortmund", "bayer leverkusen", "rb leipzig", "schalke 04", "werder bremen", "wolfsburg", "borussia monchengladbach", "hoffenheim", "vfb stuttgart", "vfl bochum", "hamburger sv", "kaiserslautern", "1860 munich"].some(t => tn.includes(t))) {
          league = "German Bundesliga";
        } else if (["paris saint-germain", "monaco", "lille", "lyon", "marseille", "rennes", "saint-etienne", "bordeaux", "metz", "grenoble", "tours", "istres", "cannes", "nantes", "nimes", "montpellier"].some(t => tn.includes(t))) {
          league = "French Ligue 1";
        } else if (["al nassr", "al hilal", "al ittihad", "al ahli", "al ettifaq", "al shabab", "al jazira", "al qadsiah", "al sadd", "al-arabi", "al-nassr", "al-sadd", "al-hilal", "al-ittihad"].some(t => tn.includes(t))) {
          league = "Saudi Pro League";
        } else if (["inter miami", "la galaxy", "orlando city", "los angeles fc", "toronto fc", "chicago fire", "new york city fc", "new york red bulls", "houston dynamo", "d.c. united", "vancouver whitecaps", "new york cosmos", "los angeles aztecs", "washington diplomats", "miami fc", "montreal impact"].some(t => tn.includes(t))) {
          league = "Major League Soccer (MLS)";
        } else if (["ajax", "psv eindhoven", "feyenoord", "willem ii", "groningen", "heerenveen", "vitesse", "twente", "utrecht"].some(t => tn.includes(t))) {
          league = "Dutch Eredivisie";
        } else if (["benfica", "porto", "sporting cp", "rio ave", "braga", "gil vicente", "alverca"].some(t => tn.includes(t))) {
          league = "Portuguese Primeira Liga";
        } else if (["galatasaray", "fenerbahce", "besiktas", "trabzonspor", "bursaspor", "basaksehir", "antalyaspor", "konyaspor", "sivasspor"].some(t => tn.includes(t))) {
          league = "Turkish Süper Lig";
        }

        const dispName = generateDisplayName(teamName);
        const result = await insertTeamStmt.run(teamName, league, dispName);
        existingTeamsMap.set(tnLower, result.lastID);
      }
    }
    await insertTeamStmt.finalize();
    await db.run("COMMIT;");
    console.log("Teams database synced successfully with missing historical clubs.");

    // Insert historical players and link them
    let playersInserted = 0;
    let relationsCreated = 0;

    await db.run("BEGIN TRANSACTION;");

    const insertPlayerStmt = await db.prepare(
      "INSERT OR REPLACE INTO players (name, country, position, market_value) VALUES (?, ?, ?, ?);"
    );
    const insertRelationStmt = await db.prepare(
      "INSERT OR IGNORE INTO player_teams (player_id, team_id) VALUES (?, ?);"
    );

    for (const p of legendsData) {
      // Insert or update player
      const result = await insertPlayerStmt.run(p.name, p.country, p.position, p.value);
      
      // Look up generated/inserted player ID
      const row = await db.get("SELECT id FROM players WHERE name = ?;", [p.name]);
      if (row) {
        const playerId = row.id;
        playersInserted++;

        // Insert player career relationships
        for (const teamName of p.teams) {
          const teamId = existingTeamsMap.get(teamName.toLowerCase());
          if (teamId) {
            await insertRelationStmt.run(playerId, teamId);
            relationsCreated++;
          }
        }
      }
    }

    await insertPlayerStmt.finalize();
    await insertRelationStmt.finalize();
    await db.run("COMMIT;");

    console.log(`\n🎉 Legends Database Seeding Complete!`);
    console.log(` - Legends Seeded/Updated: ${playersInserted}`);
    console.log(` - Career Connections Established: ${relationsCreated}`);

  } catch (err) {
    await db.run("ROLLBACK;");
    console.error("❌ Seeding database error:", err);
  } finally {
    await db.close();
    console.log("Database connection closed.");
  }
}

seedLegends();
