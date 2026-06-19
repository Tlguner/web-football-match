/**
 * DB Migration Script — Step 1+2+3
 * 
 * 1. Adds `display_name` column to teams  → clean short names for the UI
 * 2. Adds `market_value` column to players → fame/difficulty signal
 * 3. Patches market_value from kaggle/players.csv (no full re-import needed)
 * 
 * Run: node migrate_db.js
 */

const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const DB_PATH    = path.join(__dirname, 'game.db');
const PLAYERS_CSV = path.join(__dirname, 'kaggle', 'players.csv');

// ─── Display name overrides ───────────────────────────────────────────────────
// Full official Transfermarkt name → Short display name everyone knows
const DISPLAY_OVERRIDES = {
  // ─── English Premier League ───
  'Arsenal Football Club':                    'Arsenal',
  'Aston Villa Football Club':                'Aston Villa',
  'Association Football Club Bournemouth':    'Bournemouth',
  'Brentford Football Club':                  'Brentford',
  'Brighton and Hove Albion Football Club':   'Brighton',
  'Burnley Football Club':                    'Burnley',
  'Chelsea Football Club':                    'Chelsea',
  'Crystal Palace Football Club':             'Crystal Palace',
  'Everton Football Club':                    'Everton',
  'Fulham Football Club':                     'Fulham',
  'Ipswich Town':                             'Ipswich Town',
  'Leeds United Association Football Club':   'Leeds United',
  'Leicester City':                           'Leicester City',
  'Liverpool Football Club':                  'Liverpool',
  'Luton Town':                               'Luton Town',
  'Manchester City Football Club':            'Manchester City',
  'Manchester United Football Club':          'Manchester United',
  'Newcastle United Football Club':           'Newcastle United',
  'Nottingham Forest Football Club':          'Nottingham Forest',
  'Sheffield United':                         'Sheffield United',
  'Southampton':                              'Southampton',
  'Tottenham Hotspur Football Club':          'Tottenham Hotspur',
  'West Ham United Football Club':            'West Ham United',
  'Wolverhampton Wanderers Football Club':    'Wolverhampton',
  'West Bromwich Albion':                     'West Brom',
  'Huddersfield Town':                        'Huddersfield',
  'Watford':                                  'Watford',
  'Norwich City':                             'Norwich City',
  'Swansea City':                             'Swansea City',
  'Cardiff City':                             'Cardiff City',
  'Queens Park Rangers':                      'QPR',
  'Hull City':                                'Hull City',
  'Stoke City':                               'Stoke City',
  'Sunderland Association Football Club':     'Sunderland',
  'Middlesbrough':                            'Middlesbrough',
  'Wigan Athletic':                           'Wigan Athletic',
  'Reading':                                  'Reading',

  // ─── Spanish La Liga ───
  'Real Madrid Club de Fútbol':               'Real Madrid',
  'Futbol Club Barcelona':                    'Barcelona',
  'Club Atlético de Madrid S.A.D.':           'Atlético Madrid',
  'Sevilla Fútbol Club S.A.D.':              'Sevilla',
  'Real Sociedad de Fútbol S.A.D.':          'Real Sociedad',
  'Villarreal Club de Fútbol S.A.D.':        'Villarreal',
  'Athletic Club Bilbao':                     'Athletic Club',
  'Real Betis Balompié S.A.D.':              'Real Betis',
  'Valencia Club de Fútbol S. A. D.':        'Valencia',
  'Reial Club Deportiu Espanyol de Barcelona S.A.D.': 'Espanyol',
  'Girona Fútbol Club S. A. D.':             'Girona',
  'Rayo Vallecano de Madrid S. A. D.':       'Rayo Vallecano',
  'Real Club Celta de Vigo S. A. D.':        'Celta Vigo',
  'Real Club Deportivo Mallorca S.A.D.':     'Mallorca',
  'Club Atlético Osasuna':                   'Osasuna',
  'Deportivo Alavés S. A. D.':              'Alavés',
  'Getafe Club de Fútbol S. A. D. Team Dubai': 'Getafe',
  'Deportivo de La Coruña':                  'Deportivo',
  'UD Almería':                              'Almería',
  'UD Las Palmas':                           'Las Palmas',
  'SD Eibar':                                'Eibar',
  'SD Huesca':                               'Huesca',
  'Elche Club de Fútbol S.A.D.':            'Elche',
  'CD Leganés':                              'Leganés',
  'Levante Unión Deportiva S.A.D.':          'Levante',
  'Real Valladolid':                         'Valladolid',
  'Real Zaragoza':                           'Zaragoza',
  'Granada':                                 'Granada',
  'Cádiz':                                   'Cádiz',
  'Córdoba':                                 'Córdoba',
  'Málaga':                                  'Málaga',
  'Sporting Gijón':                          'Sporting Gijón',

  // ─── Italian Serie A ───
  'Juventus Football Club':                  'Juventus',
  'Associazione Calcio Milan':               'AC Milan',
  'Football Club Internazionale Milano S.p.A.': 'Inter Milan',
  'Associazione Sportiva Roma':              'Roma',
  'Società Sportiva Calcio Napoli':          'Napoli',
  'Società Sportiva Lazio S.p.A.':          'Lazio',
  'Associazione Calcio Fiorentina':          'Fiorentina',
  'Atalanta Bergamasca Calcio S.p.a.':      'Atalanta',
  'Bologna Football Club 1909':              'Bologna',
  'Genoa Cricket and Football Club':         'Genoa',
  'UC Sampdoria':                            'Sampdoria',
  'Udinese Calcio':                          'Udinese',
  'Torino Calcio':                           'Torino',
  'Parma Calcio 1913':                       'Parma',
  'Brescia Calcio':                          'Brescia',
  'Cagliari Calcio':                         'Cagliari',
  'Empoli':                                  'Empoli',
  'AC Monza':                                'Monza',
  'Spezia Calcio':                           'Spezia',
  'Frosinone Calcio':                        'Frosinone',
  'Verona Hellas Football Club':             'Hellas Verona',
  'Unione Sportiva Lecce':                   'Lecce',
  'Unione Sportiva Sassuolo Calcio':         'Sassuolo',
  'Unione Sportiva Cremonese S.p.A.':        'Cremonese',
  'US Salernitana 1919':                     'Salernitana',
  'Venezia':                                 'Venezia',
  'SPAL':                                    'SPAL',
  'Palermo':                                 'Palermo',
  'Delfino Pescara 1936':                    'Pescara',
  'Crotone':                                 'Crotone',
  'Benevento Calcio':                        'Benevento',
  'Chievo Verona':                           'Chievo',
  'Cesena':                                  'Cesena',
  'Calcio Como':                             'Como',
  'Catania':                                 'Catania',
  'Siena':                                   'Siena',
  'AC Carpi':                                'Carpi',
  'Pisa Sporting Club':                      'Pisa',
  'US Livorno 1915':                         'Livorno',

  // ─── German Bundesliga ───
  'Bayern München':                          'Bayern Munich',
  'Borussia Dortmund':                       'Borussia Dortmund',
  'Bayer 04 Leverkusen Fußball':             'Bayer Leverkusen',
  'RasenBallsport Leipzig':                  'RB Leipzig',
  'Borussia Verein für Leibesübungen 1900 Mönchengladbach': "Borussia M'gladbach",
  'Eintracht Frankfurt Fußball AG':          'Eintracht Frankfurt',
  'Hamburger Sport Verein':                  'Hamburger SV',
  'Verein für Bewegungsspiele Stuttgart 1893': 'VfB Stuttgart',
  'Verein für Leibesübungen Wolfsburg':      'VfL Wolfsburg',
  '1. Fußball-Club Köln':                    '1. FC Köln',
  'Sportverein Werder Bremen von 1899':      'Werder Bremen',
  'Turn- und Sportgemeinschaft 1899 Hoffenheim Fußball-Spielbetriebs': 'Hoffenheim',
  '1. Fußball- und Sportverein Mainz 05':    'Mainz 05',
  'Fußball-Club Augsburg 1907':              'FC Augsburg',
  'Fußball-Club St. Pauli von 1910':         'St. Pauli',
  '1. Fußballclub Union Berlin':             'Union Berlin',
  '1. Fußballclub Heidenheim 1846':          'Heidenheim',
  '1.FC Nuremberg':                          '1. FC Nürnberg',
  'VfL Bochum':                              'VfL Bochum',
  'Hannover 96':                             'Hannover 96',
  'Schalke 04':                              'Schalke 04',
  'Hertha BSC':                              'Hertha BSC',
  'Arminia Bielefeld':                       'Arminia Bielefeld',
  'Fortuna Düsseldorf':                      'Fortuna Düsseldorf',
  'SC Paderborn 07':                         'SC Paderborn',
  'SpVgg Greuther Fürth':                    'Greuther Fürth',
  'SV Darmstadt 98':                         'Darmstadt 98',
  'Sport-Club Freiburg':                     'SC Freiburg',
  'Holstein Kiel':                           'Holstein Kiel',
  'Ingolstadt 04':                           'Ingolstadt',
  'Eintracht Braunschweig':                  'Eintracht Braunschweig',

  // ─── French Ligue 1 ───
  'Paris Saint-Germain Football Club':       'Paris Saint-Germain',
  'Olympique Lyonnais':                      'Lyon',
  'Olympique de Marseille':                  'Marseille',
  'Lille Olympique Sporting Club':           'Lille',
  'Association sportive de Monaco Football Club': 'Monaco',
  'Stade Rennais Football Club':             'Rennes',
  'Girondins Bordeaux':                      'Bordeaux',
  'Football Club de Nantes':                 'Nantes',
  'Football Club de Metz':                   'Metz',
  'Football Club Lorient-Bretagne Sud':      'Lorient',
  'Olympique Gymnaste Club Nice Côte d\'Azur': 'Nice',
  'Le Havre Athletic Club':                  'Le Havre',
  'Racing Club de Lens':                     'Lens',
  'Racing Club de Strasbourg Alsace':        'Strasbourg',
  'Toulouse Football Club':                  'Toulouse',
  'Stade Reims':                             'Reims',
  'AS Saint-Étienne':                        'Saint-Étienne',
  'Montpellier HSC':                         'Montpellier',
  'Angers Sporting Club de l\'Ouest':        'Angers',
  'Stade brestois 29':                       'Brest',
  'Dijon FCO':                               'Dijon',
  'SM Caen':                                 'Caen',
  'EA Guingamp':                             'Guingamp',
  'AS Nancy-Lorraine':                       'Nancy',
  'Sochaux-Montbéliard':                     'Sochaux',
  'Clermont Foot 63':                        'Clermont',
  'Amiens SC':                               'Amiens',
  'AC Ajaccio':                              'Ajaccio',
  'Paris Football Club':                     'Paris FC',
  'Nîmes Olympique':                         'Nîmes',
  'ESTAC Troyes':                            'Troyes',
  'Association de la Jeunesse auxerroise':   'Auxerre',
  'GFC Ajaccio':                             'GFC Ajaccio',
  'SC Bastia':                               'Bastia',
  'Thonon Évian Grand Genève':               'Évian',
  'Valenciennes':                            'Valenciennes',

  // ─── Turkish Süper Lig ───
  'Galatasaray Spor Kulübü':                 'Galatasaray',
  'Fenerbahçe Spor Kulübü':                  'Fenerbahçe',
  'Beşiktaş Jimnastik Kulübü':              'Beşiktaş',
  'Trabzonspor Kulübü':                      'Trabzonspor',
  'İstanbul Başakşehir Futbol Kulübü A.Ş.': 'Başakşehir',
  'Fatih Karagümrük Sportif Faaliyetler San. Tic. A.Ş.': 'Karagümrük',
  'Kasımpaşa A.Ş.':                          'Kasımpaşa',
  'Kayserispor Kulübü':                      'Kayserispor',
  'Konyaspor':                               'Konyaspor',
  'Sivasspor':                               'Sivasspor',
  'Antalyaspor':                             'Antalyaspor',
  'Alanyaspor':                              'Alanyaspor',
  'Adana Demirspor':                         'Adana Demirspor',
  'MKE Ankaragücü':                          'Ankaragücü',
  'Bursaspor':                               'Bursaspor',
  'Gençlerbirliği Spor Kulübü':              'Gençlerbirliği',
  'Giresunspor':                             'Giresunspor',
  'Hatayspor':                               'Hatayspor',
  'Samsunspor':                              'Samsunspor',
  'Pendikspor':                              'Pendikspor',
  'Eyüp Spor Kulübü':                        'Eyüpspor',
  'Bodrum':                                  'Bodrum FK',
  'Ümraniyespor':                            'Ümraniyespor',
  'Gaziantep Futbol Kulübü A.Ş.':           'Gaziantep FK',
  'Çaykur Rizespor Kulübü':                 'Rizespor',
  'Altay SK':                                'Altay',
  'Kayseri Erciyesspor':                     'Erciyesspor',
  'Göztepe Sportif Yatırımlar A.Ş.':        'Göztepe',

  // ─── Portuguese Primeira Liga ───
  'Sport Lisboa e Benfica':                  'Benfica',
  'Futebol Clube do Porto':                  'Porto',
  'Sporting Clube de Portugal':              'Sporting CP',
  'Sporting Clube de Braga':                 'Braga',
  'Rio Ave Futebol Clube':                   'Rio Ave',
  'Vitória Sport Clube':                     'Vitória SC',
  'Futebol Clube de Arouca':                 'Arouca',
  'Futebol Clube de Famalicão':              'Famalicão',
  'Paços de Ferreira':                       'Paços de Ferreira',
  'Gil Vicente Futebol Clube':               'Gil Vicente',
  'Moreirense Futebol Clube':                'Moreirense',
  'Grupo Desportivo Estoril Praia':          'Estoril',
  'Casa Pia Atlético Clube':                 'Casa Pia',
  'Clube Desportivo Santa Clara':            'Santa Clara',
  'Clube Desportivo de Tondela':             'Tondela',
  'Clube Desportivo Nacional':               'Nacional',
  'Clube Desportivo da Cova da Piedade':     'Cova da Piedade',
  'CF União Madeira (-2021)':                'União Madeira',
  'Desportivo Aves (- 2020)':               'Desportivo Aves',
  'SC Beira-Mar':                            'Beira-Mar',
  'B SAD':                                   'Belenenses SAD',
  'CF Os Belenenses':                        'Belenenses',
  'CS Marítimo':                             'Marítimo',
  'Futebol Clube de Alverca':                'Alverca',
  'GD Chaves':                               'Chaves',
  'AVS Futebol SAD':                         'AVS',
  'SC Farense':                              'Farense',
  'SC Olhanense':                            'Olhanense',
  'Penafiel':                                'Penafiel',
  'Portimonense SC':                         'Portimonense',
  'Vizela':                                  'Vizela',
  'Boavista':                                'Boavista',
  'Académica Coimbra':                       'Académica',
  'CD Feirense':                             'Feirense',
  'Club Football Estrela da Amadora':        'Estrela Amadora',
  'Vitória Setúbal':                         'Vitória Setúbal',

  // ─── Saudi Pro League ───
  'Al-Hilal Saudi Football Club':            'Al-Hilal',
  'Al-Nassr Football Club':                  'Al-Nassr',
  'Al-Ittihad Football Club':                'Al-Ittihad',
  'Al-Ahli Saudi Football Club':             'Al-Ahli',
  'Al-Ettifaq Football Club':                'Al-Ettifaq',
  'Al-Shabab Club':                          'Al-Shabab',
  'Al-Qadsiah Saudi Football Club':          'Al-Qadsiah',
  'Al-Fateh Club':                           'Al-Fateh',
  'Al-Taawoun Football Club':                'Al-Taawoun',
  'Al-Raed SFC':                             'Al-Raed',
  'Al-Fayha':                                'Al-Fayha',
  'Al-Hazem Sport Club':                     'Al-Hazem',
  'Al-Khaleej Club (Saihat)':               'Al-Khaleej',
  'Al-Kholood Club':                         'Al-Kholood',
  'Al-Najma Sport Club':                     'Al-Najma',
  'Al-Okhdood Club':                         'Al-Okhdood',
  'Al-Orobah':                               'Al-Orobah',
  'Al-Riyadh Saudi Club':                    'Al-Riyadh',
  'Al-Wehda':                                'Al-Wehda',
  'Damac Football Club':                     'Damac',
  'Neom Sports Club':                        'Neom SC',

  // ─── Turkish Süper Lig Mappings ───
  'İstanbul Başakşehir Futbol Kulübü':       'Başakşehir',
  'Mersin Talimyurdu SK':                    'Mersin İdman Yurdu',
  'Göztepe Sportif Yatırımlar A.Ş.':        'Göztepe',
  'Gaziantep Futbol Kulübü A.Ş.':           'Gaziantep FK',
  'Kayserispor Kulübü':                      'Kayserispor',
  'Kayseri Erciyesspor':                     'Erciyesspor',
  'Eyüp Spor Kulübü':                        'Eyüpspor',
  'Bodrum':                                  'Bodrum FK',

  // ─── Greek Super League Overrides ───
  'Athlitiki Enosi Konstantinoupoleos':      'AEK Athens',
  'Olympiacos Syndesmos Filathlon Peiraios': 'Olympiacos',
  'Panathinaikos Athlitikos Omilos':         'Panathinaikos',
  'Panthessalonikios Athlitikos Omilos Konstantinoupoliton': 'PAOK',
  'A.G.S Asteras Tripolis':                  'Asteras Tripolis',
  'APS Atromitos Athinon':                   'Atromitos',
  'Volou Neos Podosferikos Syllogos':        'Volos NPS',

  // ─── Russian / Ukrainian / Slavic Overrides ───
  'PFK CSKA Moskva':                         'CSKA Moscow',
  'FK Dinamo Moskva':                        'Dinamo Moscow',
  'FK Spartak Moskva':                       'Spartak Moscow',
  'Футбольный клуб Локомотив Москва':        'Lokomotiv Moscow',
  'AO FK Zenit Sankt-Peterburg':             'Zenit St. Petersburg',
  'PFK Krylya Sovetov Samara':               'Krylya Sovetov',
  'Anzhi Makhachkala ( -2022)':              'Anzhi Makhachkala',
  'Anzhi Makhachkala':                       'Anzhi Makhachkala',
  'FK Obolon Kyiv':                          'Obolon Kyiv',
  'Karpaty Lviv (-2021)':                    'Karpaty Lviv',
  'FK Karpaty Lviv':                         'Karpaty Lviv',
  'Metalurg Donetsk (- 2015)':               'Metalurh Donetsk',
  'Metalist Kharkiv (- 2016)':               'Metalist Kharkiv',
  'TOV FK Metalist 1925 Kharkiv':            'Metalist 1925',
  'Livyi Bereg Kyiv':                        'Livyi Bereg Kyiv',
  'FK Nizhny Novgorod':                      'Nizhny Novgorod',

  // ─── Portuguese Primeira Liga Overrides ───
  'Sporting Clube de Portugal':              'Sporting CP',
  'Vitória Sport Clube':                     'Vitória SC',
  'Clube Desportivo Santa Clara':            'Santa Clara',
  'Club Football Estrela da Amadora':        'Estrela Amadora',
  'B SAD':                                   'Belenenses SAD',
  'Futebol Clube de Alverca':                'Alverca',
  'Futebol Clube de Famalicão':              'Famalicão',
  'Futebol Clube de Arouca':                 'Arouca',
  'Clube Desportivo de Tondela':             'Tondela',
  'GD Chaves':                               'Chaves',
  'CD Feirense':                             'Feirense',
  'SC Farense':                              'Farense',
  'SC Olhanense':                            'Olhanense',
  'Portimonense SC':                         'Portimonense',
  'Paços de Ferreira':                       'Paços de Ferreira',

  // ─── Romanian Liga I Overrides ───
  'Asociația Fotbal Club UTA Arad':          'UTA Arad',
  'Asociația Sportivă Fotbal Club Universitatea Cluj': 'Universitatea Cluj',
  'Asociația Fotbal Club Botoșani':          'Botoșani',
  'Asociația Fotbal Club Unirea 04 Slobozia': 'Unirea Slobozia',
  'Asociația Clubul Sportiv Campionii Fotbal Club Argeș': 'FC Argeș',
  'Asociația Fotbal Club Hermannstadt':      'Hermannstadt',
  'ACSM Politehnica Iasi':                   'Politehnica Iași',
  'F.C.V. Farul Constanța SA':               'Farul Constanța',
  'Sepsi OSK Sf. Gheorghe':                  'Sepsi OSK',
  'SC Fotbal Club FCSB SA':                  'FCSB',
  'SC Dinamo 1948 SA':                       'Dinamo București',
  'Fotbal Club Rapid 1923 SA':               'Rapid București',
  'SC Oţelul Galaţi':                        'Oțelul Galați',

  // ─── South American Overrides ───
  'Club de Regatas Vasco da Gama':           'Vasco da Gama',
  'Sociedade Esportiva Palmeiras':           'Palmeiras',
  'Clube Atlético Mineiro':                  'Atlético Mineiro',
  'São Paulo Futebol Clube':                 'São Paulo',
  'Clube de Regatas do Flamengo':            'Flamengo',
  'Fluminense Futebol Clube':                'Fluminense',
  'Club Atlético Boca Juniors':              'Boca Juniors',
  'Club Atlético River Plate':               'River Plate',
  'Grêmio Foot-Ball Porto Alegrense':        'Grêmio',
  'Santos Futebol Clube':                    'Santos',
  'Esporte Clube Juventude':                 'Juventude',
  'Fortaleza Esporte Clube':                 'Fortaleza',
  'Clube do Remo':                           'Remo',
  'Club Atlético Talleres':                  'Talleres de Córdoba',
  'Sport Club Internacional':                'Internacional',
  'Sport Club do Recife':                    'Sport Recife',
  'Red Bull Bragantino':                     'RB Bragantino',
  'Esporte Clube Bahia':                     'Bahia',
  'Club de Fútbol Monterrey Rayados A.C.':   'Monterrey',
  'Club de Futbol América S. A. de C. V.':   'Club América',
  'Club de Fútbol Cruz Azul S.A. de C.V.':   'Cruz Azul',
  'Club Santos Laguna S. A. de C. V.':       'Santos Laguna',
  'Deportivo Toluca Futbol Club, S. A. de C. V.': 'Toluca',
  'Club León Fútbol Club':                   'León',
  'Querétaro Fútbol Club':                   'Querétaro',
  'Club de Futbol Puebla de La Franja':      'Puebla',
  'Club Deportivo Guadalajara S. A. de C. V.': 'Guadalajara (Chivas)',
  'Club Tigres UANL Sinergia Deportiva S.A. de C.V.': 'Tigres UANL',
  'Club Universidad Nacional A. C.':         'Pumas UNAM',
  'Club de Futbol Rojinegros S.A. de C.V.':  'Atlas',
  'Club Atlético Huracán':                   'Huracán',
  'Club Atlético Banfield':                  'Banfield',
  'Club Atlético Platense':                  'Platense',
  'Club Atlético Lanús':                     'Lanús',
  'Club Atlético Belgrano':                  'Belgrano',
  'Club Atlético Unión':                     'Unión de Santa Fe',
  'Club Social y Deportivo Defensa y Justicia': 'Defensa y Justicia',
  'CD América de Cali':                      'América de Cali',
  'Club Estudiantes de La Plata':            'Estudiantes',
  'Asociación Deportivo Pasto':              'Deportivo Pasto',
  'Independiente Santa Fe':                  'Santa Fe',
  'Club Atlético Tigre':                     'Tigre',
  'Club Sportivo Independiente Rivadavia':   'Independiente Rivadavia',
  'Club Atlético Rosario Central':           'Rosario Central',
  'Racing Club Asociación Civil de Avellaneda': 'Racing Club',
  'Club Atlético San Lorenzo de Almagro':    'San Lorenzo',
  'Instituto Atlético Central Córdoba':      'Instituto Córdoba',
  'Ceará Sporting Club':                     'Ceará',
  'CD Godoy Cruz Antonio Tomba':             'Godoy Cruz',
  'Club Tijuana Xoloitzcuintles de Caliente': 'Tijuana',
  'Club Atlético Tucumán':                   'Atlético Tucumán',

  // ─── German / Austrian / Swiss Overrides ───
  'Fußballclub Red Bull Salzburg':           'Red Bull Salzburg',
  'Berner Sport Club Young Boys':            'Young Boys',
  'Grasshopper Club Zürich':                 'Grasshoppers',
  'Basel 1893 AG':                           'Basel',
  'Fußballclub Austria Wien':                'Austria Wien',
  'Grazer Athletiksport Klub 1902':          'GAK',
  'Fußballclub Blau-Weiß Linz':              'Blau-Weiß Linz',
  'Wattener Sportgemeinschaft Swarovski Tirol': 'WSG Tirol',
  'Sportclub Rheindorf Altach':              'SCR Altach',
  'RZ Pellets Wolfsberger Athletiksport Club': 'Wolfsberger AC',
  'Turn- und Sportverein Egger Glas Hartberg': 'TSV Hartberg',
  'SK Austria Klagenfurt':                   'Austria Klagenfurt',

  // ─── Belgian / Dutch Overrides ───
  'Yellow-Red Koninklijke Voetbalclub Mechelen': 'KV Mechelen',
  'Koninklijke Voetbal Club Westerlo':       'KVC Westerlo',
  'Koninklijke Racing Club Genk':            'KRC Genk',
  'Cercle Brugge Koninklijke Sportvereniging': 'Cercle Brugge',
  'Club Brugge Koninklijke Voetbalvereniging': 'Club Brugge',
  'Nooit Opgeven Altijd Doorzetten Aangenaam Door Vermaak En Nuttig Door Ontspanning Combinatie Breda': 'NAC Breda',
  'Eindhovense Voetbalvereniging Philips Sport Vereniging': 'PSV Eindhoven',
  'SC Cambuur Leeuwarden':                   'SC Cambuur',
  'AFC Ajax Amsterdam':                      'Ajax',
  'Prins Hendrik Ende Desespereert Nimmer Combinatie Zwolle': 'PEC Zwolle',
  'Go Ahead Eagles':                         'Go Ahead Eagles',
  'Nijmegen Eendracht Combinatie':           'NEC Nijmegen',
  'Fortuna Sittardia Combinatie':            'Fortuna Sittard',
  'De Graafschap Doetinchem':                'De Graafschap',
  'Sportvereniging Zulte Waregem':           'Zulte Waregem',
  'Royale Union Saint-Gilloise':             'Union SG',
  'Royal Charleroi Sporting Club':           'Charleroi',
  'Royal Standard Club de Liège':            'Standard Liège',
  'RAAL La Louvière':                        'La Louvière',

  // ─── Polish / Czech / Slovak / Croatian / Serbian Overrides ───
  'GNK Dinamo Zagreb':                       'Dinamo Zagreb',
  'HNK Hajduk Split':                        'Hajduk Split',
  'HNK Vukovar 1991':                        'Vukovar 1991',
  'NK Slaven Belupo Koprivnica':             'Slaven Belupo',
  'NK Osijek s.d.d.':                        'NK Osijek',
  'NK Lokomotiva Zagreb':                    'Lokomotiva Zagreb',
  'Zagłębie Lubin Spółka Akcyjna':           'Zagłębie Lubin',
  'Morski Klub Sportowy Pogoń Szczecin':     'Pogoń Szczecin',
  'Wisła Płock Spółka Akcyjna':              'Wisła Płock',
  'RKS Raków Częstochowa SA':                'Raków Częstochowa',
  'Klub Sportowy Lechia Gdańsk':             'Lechia Gdańsk',
  'Motor Lublin Spółka Akcyjna':             'Motor Lublin',
  'Jagiellonia-Bialystok Sportowa Spólka Akcyjna': 'Jagiellonia Białystok',
  'Klub Sportowy Górnik Zabrze Sportowa Spółka Akcyjna': 'Górnik Zabrze',
  'SK Sigma Olomouc, a.s.':                  'Sigma Olomouc',
  'Viktoria Plzeň, a.s.':                    'Viktoria Plzeň',
  'SK Dynamo Ceske Budejovice':              'Dynamo České Budějovice',
  'FK Jablonec a.s.':                        'Jablonec',
  'Hradec Králové a.s.':                     'Hradec Králové',
  '1. FC Slovácko':                          '1. FC Slovácko',
  'FK Mladá Boleslav, a.s.':                 'Mladá Boleslav',
  'Fudbalski Klub Partizan Beograd':         'Partizan Belgrade',
  'Fudbalski Klub Vojvodina':                'Vojvodina',
  'Fudbalski klub TSC Bačka Topola':         'TSC Bačka Topola',
  'Fudbalski Klub Novi Pazar':               'Novi Pazar',
  'FK Radnički 1923 Kraguyenac':             'Radnički Kragujevac',
  'Fudbalski Klub Javor Matis Ivanjica':     'Javor Ivanjica',
  'Fudbalski Klub Spartak Ždrepčeva krv':    'Spartak Subotica',
  'FK Jedinstvo Ub':                         'Jedinstvo Ub',
  'FK Tekstilac Odzaci':                     'Tekstilac Odžaci',

  // ─── Others ───
  'Club Internacional de Fútbol Miami':      'Inter Miami',
  'Red Bull New York':                       'New York Red Bulls',
  'Los Angeles Galaxy':                      'LA Galaxy',
  'Western Sydney Wanderers':                'Western Sydney Wanderers',
  'Macarthur South West Sydney (A-League)':  'Macarthur FC',
  'Urawa Red Diamonds':                      'Urawa Reds',
  'Nagoya Grampus Eight':                    'Nagoya Grampus',
  'Jeonbuk Hyundai Motors':                  'Jeonbuk Hyundai Motors',
  'Hitachi Kashiwa Reysol':                  'Kashiwa Reysol',
  'Falkirk Football & Athletic Club':        'Falkirk',
};

// ─── Generic fallback cleanup ─────────────────────────────────────────────────
function generateDisplayName(fullName) {
  if (DISPLAY_OVERRIDES[fullName]) return DISPLAY_OVERRIDES[fullName];

  let n = fullName
    // Remove historical trailing brackets (e.g. (- 2018), (-2020), (2016-2025))
    .replace(/\s*\(-?\s*\d{4}\s*\)\s*$/i, '')
    .replace(/\s*\(-?\s*20\d{2}-\d{4}\s*\)\s*$/i, '')
    .replace(/\s*\(\d{4}-\d{4}\)\s*$/i, '')
    // Trailing suffixes
    .replace(/\s+Football Club\s*$/i, '')
    .replace(/\s+Soccer Club\s*$/i, '')
    .replace(/\s+Futebol Clube\s*$/i, '')
    .replace(/\s+Futebol Club\s*$/i, '')
    .replace(/\s+Futbol Club\s*$/i, '')
    .replace(/\s+Fußball\s*(AG|GmbH|e\.V\.)?\s*$/i, '')
    .replace(/\s+S\.p\.A\..*$/i, '')
    .replace(/\s+S\.A\.D\..*$/i, '')
    .replace(/\s+S\.\s*A\.\s*D\..*$/i, '')
    .replace(/\s+Spółka Akcyjna\s*$/i, '')
    .replace(/\s+Sportowa Spółka Akcyjna\s*$/i, '')
    .replace(/\s+Spólka Akcyjna\s*$/i, '')
    .replace(/\s+Sportowa Spólka Akcyjna\s*$/i, '')
    .replace(/\s+s\.d\.d\.\s*$/i, '')
    .replace(/\s+a\.\s*s\.\s*$/i, '')
    .replace(/\s+a\.s\.\s*$/i, '')
    .replace(/\s+A\.S\.\s*$/i, '')
    .replace(/\s+SA\s*$/i, '')
    .replace(/\s+S\.A\.\s*$/i, '')
    .replace(/\s+A\.Ş\.\s*$/i, '')
    .replace(/\s+Spor Kulübü\s*$/i, '')
    .replace(/\s+Futbol Kulübü\s*A\.Ş\.\s*$/i, '')
    .replace(/\s+Jimnastik Kulübü\s*$/i, '')
    .replace(/\s+Sportif Faaliyetler.*$/i, '')
    .replace(/\s+e\.V\.\s*$/i, '')
    .replace(/\s+von \d{4}\s*$/i, '')
    .replace(/\s+1879\s*$/i, '') 
    .replace(/\s+1902\s*$/i, '') 
    .replace(/\s+1912\s*$/i, '') 
    .replace(/\s+1948\s*$/i, '')
    .replace(/\s+1961\s*$/i, '')
    .replace(/\s+1991\s*$/i, '')
    .replace(/\s+1923\s*$/i, '')
    .replace(/\s+1905\s*$/i, '')
    .replace(/\s+1995\s*$/i, '')
    .replace(/\s+1964\s*$/i, '')
    // Leading prefixes to remove or clean
    .replace(/^Futbol Club\s+/i, '')
    .replace(/^Football Club\s+/i, '')
    .replace(/^Fudbalski klub\s+/i, '')
    .replace(/^Futbolniy Klub\s+/i, '')
    .replace(/^Futbol\'nyy Klub\s+/i, '')
    .replace(/^Футбольный клуб\s+/i, '')
    .replace(/^FK\s+/i, '')
    .replace(/^PFK\s+/i, '')
    .replace(/^PFC\s+/i, '')
    .replace(/^GNK\s+/i, '')
    .replace(/^HNK\s+/i, '')
    .replace(/^NK\s+/i, '')
    .replace(/^KKS\s+/i, '')
    .replace(/^MKS\s+/i, '')
    .replace(/^OFK\s+/i, '')
    .replace(/^Morski Klub Sportowy\s+/i, '')
    .replace(/^Associazione Calcio\s+/i, 'AC ')
    .replace(/^Associazione Sportiva\s+/i, 'AS ')
    .replace(/^Società Sportiva Calcio\s+/i, '')
    .replace(/^Società Sportiva\s+/i, '')
    .replace(/^Futebol Clube (de|do|da)\s+/i, '')
    .replace(/^Futebol Clube\s+/i, '')
    .replace(/^Sporting Clube (de|do|da)\s+/i, 'Sporting ')
    .replace(/^Club Atlético\s+/i, '')
    .replace(/^Sport Club\s+/i, '')
    .replace(/^Sportklub\s+/i, '')
    .replace(/^Sportvereinigung\s+/i, 'SV ')
    .replace(/^Yellow-Red\s+Koninklijke\s+Voetbalclub\s+/i, 'KV ')
    .replace(/^Koninklijke\s+Atletiek\s+Associatie\s+/i, 'KAA ')
    .replace(/^Koninklijke\s+Voetbal\s+Club\s+/i, 'KVC ')
    .replace(/^Koninklijke\s+/i, 'K. ')
    .trim();

  return n || fullName;
}

// ─── CSV parser ───────────────────────────────────────────────────────────────
function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { inQuotes = !inQuotes; }
    else if (ch === ',' && !inQuotes) { result.push(current.trim()); current = ''; }
    else { current += ch; }
  }
  result.push(current.trim());
  return result;
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  const db = await open({ filename: DB_PATH, driver: sqlite3.Database });
  console.log('✅ Database connected.');

  // ── Step 1: Add columns (safe — ignore if already exist) ──────────────────
  console.log('\n📐 Step 1: Adding new columns...');
  try {
    await db.run('ALTER TABLE teams ADD COLUMN display_name TEXT;');
    console.log('  + teams.display_name column added.');
  } catch { console.log('  teams.display_name already exists, skipping.'); }

  try {
    await db.run('ALTER TABLE players ADD COLUMN market_value INTEGER DEFAULT 0;');
    console.log('  + players.market_value column added.');
  } catch { console.log('  players.market_value already exists, skipping.'); }

  // ── Step 2: Populate display_name for all teams ───────────────────────────
  console.log('\n🏷️  Step 2: Setting display names for all clubs...');
  const teams = await db.all('SELECT id, name FROM teams');
  let displayUpdated = 0;

  await db.run('BEGIN TRANSACTION');
  for (const team of teams) {
    const displayName = generateDisplayName(team.name);
    await db.run('UPDATE teams SET display_name = ? WHERE id = ?', [displayName, team.id]);
    displayUpdated++;
  }
  await db.run('COMMIT');
  console.log(`  ✅ Set display_name for ${displayUpdated} clubs.`);

  // ── Step 3: Patch market_value from players.csv ───────────────────────────
  if (!fs.existsSync(PLAYERS_CSV)) {
    console.log('\n⚠️  kaggle/players.csv not found — skipping market_value patch.');
  } else {
    console.log('\n💰 Step 3: Patching market_value from players.csv...');

    const rl = readline.createInterface({
      input: fs.createReadStream(PLAYERS_CSV),
      crlfDelay: Infinity
    });

    let headers = [];
    let isFirst = true;
    const valueMap = new Map(); // player name → market_value

    for await (const line of rl) {
      if (isFirst) { headers = parseCSVLine(line); isFirst = false; continue; }
      const row = parseCSVLine(line);
      const name = row[headers.indexOf('name')];
      const value = parseInt(row[headers.indexOf('market_value_in_eur')]) || 0;
      if (name && value > 0) {
        // Keep highest value if player appears multiple times
        const existing = valueMap.get(name) || 0;
        if (value > existing) valueMap.set(name, value);
      }
    }

    console.log(`  Parsed ${valueMap.size} players with market values from CSV.`);

    // Batch update in chunks of 500
    const entries = [...valueMap.entries()];
    let updated = 0;
    await db.run('BEGIN TRANSACTION');
    for (const [name, value] of entries) {
      const res = await db.run('UPDATE players SET market_value = ? WHERE name = ? AND (market_value IS NULL OR market_value = 0)', [value, name]);
      if (res.changes > 0) updated++;
    }
    await db.run('COMMIT');
    console.log(`  ✅ Updated market_value for ${updated} players in DB.`);
  }

  // ── Verification ──────────────────────────────────────────────────────────
  console.log('\n📊 Verification:');

  const sampleTeams = await db.all(`
    SELECT name, display_name FROM teams 
    WHERE display_name IS NOT NULL 
    ORDER BY RANDOM() LIMIT 8
  `);
  console.log('  Sample display names:');
  sampleTeams.forEach(t => console.log(`    "${t.name}" → "${t.display_name}"`));

  const mvStats = await db.get(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN market_value > 0 THEN 1 ELSE 0 END) as with_value,
           MAX(market_value) as max_val,
           AVG(CASE WHEN market_value > 0 THEN market_value END) as avg_val
    FROM players
  `);
  console.log(`\n  Players total: ${mvStats.total}`);
  console.log(`  With market value: ${mvStats.with_value}`);
  console.log(`  Max value: €${(mvStats.max_val / 1e6).toFixed(1)}M`);
  console.log(`  Avg value (non-zero): €${(mvStats.avg_val / 1e6).toFixed(2)}M`);

  await db.close();
  console.log('\n🎉 Migration complete!');
}

main().catch(err => {
  console.error('❌ Migration failed:', err);
  process.exit(1);
});
