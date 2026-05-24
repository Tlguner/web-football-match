const fs = require('fs');
const path = require('path');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');

const DB_PATH = path.join(__dirname, '..', 'game.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

// 200+ Players dataset with detailed team history
const playersData = [
  // 1. Current Elite Stars
  { name: "Lionel Messi", country: "Argentina", position: "Forward", teams: ["Barcelona", "Paris Saint-Germain", "Inter Miami"] },
  { name: "Cristiano Ronaldo", country: "Portugal", position: "Forward", teams: ["Sporting CP", "Manchester United", "Real Madrid", "Juventus", "Al Nassr"] },
  { name: "Erling Haaland", country: "Norway", position: "Forward", teams: ["Bryne", "Molde", "Red Bull Salzburg", "Borussia Dortmund", "Manchester City"] },
  { name: "Kylian Mbappe", country: "France", position: "Forward", teams: ["Monaco", "Paris Saint-Germain", "Real Madrid"] },
  { name: "Kevin De Bruyne", country: "Belgium", position: "Midfielder", teams: ["Genk", "Chelsea", "Werder Bremen", "Wolfsburg", "Manchester City"] },
  { name: "Mohamed Salah", country: "Egypt", position: "Forward", teams: ["Al Mokawloon", "Basel", "Chelsea", "Fiorentina", "Roma", "Liverpool"] },
  { name: "Harry Kane", country: "England", position: "Forward", teams: ["Tottenham Hotspur", "Leyton Orient", "Millwall", "Norwich City", "Leicester City", "Bayern Munich"] },
  { name: "Jude Bellingham", country: "England", position: "Midfielder", teams: ["Birmingham City", "Borussia Dortmund", "Real Madrid"] },
  { name: "Vinicius Jr", country: "Brazil", position: "Forward", teams: ["Flamengo", "Real Madrid"] },
  { name: "Robert Lewandowski", country: "Poland", position: "Forward", teams: ["Lech Poznan", "Borussia Dortmund", "Bayern Munich", "Barcelona"] },
  { name: "Antoine Griezmann", country: "France", position: "Forward", teams: ["Real Sociedad", "Atletico Madrid", "Barcelona"] },
  { name: "Bukayo Saka", country: "England", position: "Forward", teams: ["Arsenal"] },
  { name: "Martin Odegaard", country: "Norway", position: "Midfielder", teams: ["Stromsgodset", "Real Madrid", "Heerenveen", "Vitesse", "Real Sociedad", "Arsenal"] },
  { name: "Bruno Fernandes", country: "Portugal", position: "Midfielder", teams: ["Novara", "Udinese", "Sampdoria", "Sporting CP", "Manchester United"] },
  { name: "Marcus Rashford", country: "England", position: "Forward", teams: ["Manchester United"] },
  { name: "Virgil van Dijk", country: "Netherlands", position: "Defender", teams: ["Groningen", "Celtic", "Southampton", "Liverpool"] },
  { name: "Rodri", country: "Spain", position: "Midfielder", teams: ["Villarreal", "Atletico Madrid", "Manchester City"] },
  { name: "Bernardo Silva", country: "Portugal", position: "Midfielder", teams: ["Benfica", "Monaco", "Manchester City"] },
  { name: "Declan Rice", country: "England", position: "Midfielder", teams: ["West Ham United", "Arsenal"] },
  { name: "Alisson Becker", country: "Brazil", position: "Goalkeeper", teams: ["Internacional", "Roma", "Liverpool"] },
  { name: "Ederson", country: "Brazil", position: "Goalkeeper", teams: ["Ribeirao", "Rio Ave", "Benfica", "Manchester City"] },
  { name: "Thibaut Courtois", country: "Belgium", position: "Goalkeeper", teams: ["Genk", "Atletico Madrid", "Chelsea", "Real Madrid"] },
  { name: "Marc-Andre ter Stegen", country: "Germany", position: "Goalkeeper", teams: ["Borussia Monchengladbach", "Barcelona"] },
  { name: "Son Heung-min", country: "South Korea", position: "Forward", teams: ["Hamburger SV", "Bayer Leverkusen", "Tottenham Hotspur"] },
  { name: "Jack Grealish", country: "England", position: "Forward", teams: ["Aston Villa", "Notts County", "Manchester City"] },
  { name: "Leroy Sane", country: "Germany", position: "Forward", teams: ["Schalke 04", "Manchester City", "Bayern Munich"] },
  { name: "Jamal Musiala", country: "Germany", position: "Midfielder", teams: ["Bayern Munich"] },
  { name: "Florian Wirtz", country: "Germany", position: "Midfielder", teams: ["Bayer Leverkusen"] },
  { name: "Lautaro Martinez", country: "Argentina", position: "Forward", teams: ["Racing Club", "Inter Milan"] },
  { name: "Victor Osimhen", country: "Nigeria", position: "Forward", teams: ["Wolfsburg", "Charleroi", "Lille", "Napoli", "Galatasaray"] },
  { name: "Rafael Leao", country: "Portugal", position: "Forward", teams: ["Sporting CP", "Lille", "AC Milan"] },
  { name: "Khvicha Kvaratskhelia", country: "Georgia", position: "Forward", teams: ["Rustavi", "Lokomotiv Moscow", "Rubin Kazan", "Dinamo Batumi", "Napoli"] },
  { name: "Paulo Dybala", country: "Argentina", position: "Forward", teams: ["Instituto", "Palermo", "Juventus", "Roma"] },
  { name: "Dusan Vlahovic", country: "Serbia", position: "Forward", teams: ["Partizan", "Fiorentina", "Juventus"] },
  { name: "Luis Diaz", country: "Colombia", position: "Forward", teams: ["Barranquilla", "Junior", "Porto", "Liverpool"] },
  { name: "Darwin Nunez", country: "Uruguay", position: "Forward", teams: ["Penarol", "Almeria", "Benfica", "Liverpool"] },
  { name: "Alexis Mac Allister", country: "Argentina", position: "Midfielder", teams: ["Argentinos Juniors", "Boca Juniors", "Brighton & Hove Albion", "Liverpool"] },
  { name: "Dominik Szoboszlai", country: "Hungary", position: "Midfielder", teams: ["Liefering", "Red Bull Salzburg", "RB Leipzig", "Liverpool"] },
  { name: "Enzo Fernandez", country: "Argentina", position: "Midfielder", teams: ["River Plate", "Defensa y Justicia", "Benfica", "Chelsea"] },
  { name: "Moises Caicedo", country: "Ecuador", position: "Midfielder", teams: ["Independiente del Valle", "Beerschot", "Brighton & Hove Albion", "Chelsea"] },
  { name: "Christopher Nkunku", country: "France", position: "Forward", teams: ["Paris Saint-Germain", "RB Leipzig", "Chelsea"] },
  { name: "Nicolas Jackson", country: "Senegal", position: "Forward", teams: ["Casa Sports", "Mirandes", "Villarreal", "Chelsea"] },
  { name: "Cole Palmer", country: "England", position: "Midfielder", teams: ["Manchester City", "Chelsea"] },
  { name: "William Saliba", country: "France", position: "Defender", teams: ["Saint-Etienne", "Arsenal", "Nice", "Marseille"] },
  { name: "Gabriel Magalhaes", country: "Brazil", position: "Defender", teams: ["Avai", "Lille", "Troyes", "Dinamo Zagreb", "Arsenal"] },
  { name: "Gabriel Jesus", country: "Brazil", position: "Forward", teams: ["Palmeiras", "Manchester City", "Arsenal"] },
  { name: "Kai Havertz", country: "Germany", position: "Forward", teams: ["Bayer Leverkusen", "Chelsea", "Arsenal"] },
  { name: "Jorginho", country: "Italy", position: "Midfielder", teams: ["Verona", "Napoli", "Chelsea", "Arsenal"] },
  { name: "Raheem Sterling", country: "England", position: "Forward", teams: ["Liverpool", "Manchester City", "Chelsea", "Arsenal"] },
  { name: "Mateo Kovacic", country: "Croatia", position: "Midfielder", teams: ["Dinamo Zagreb", "Inter Milan", "Real Madrid", "Chelsea", "Manchester City"] },
  { name: "John Stones", country: "England", position: "Defender", teams: ["Barnsley", "Everton", "Manchester City"] },
  { name: "Kyle Walker", country: "England", position: "Defender", teams: ["Sheffield United", "Northampton Town", "Queens Park Rangers", "Aston Villa", "Tottenham Hotspur", "Manchester City"] },
  { name: "Ruben Dias", country: "Portugal", position: "Defender", teams: ["Benfica", "Manchester City"] },
  { name: "Josko Gvardiol", country: "Croatia", position: "Defender", teams: ["Dinamo Zagreb", "RB Leipzig", "Manchester City"] },
  { name: "Manuel Akanji", country: "Switzerland", position: "Defender", teams: ["Winterthur", "Basel", "Borussia Dortmund", "Manchester City"] },
  { name: "Kingsley Coman", country: "France", position: "Forward", teams: ["Paris Saint-Germain", "Juventus", "Bayern Munich"] },
  { name: "Alphonso Davies", country: "Canada", position: "Defender", teams: ["Vancouver Whitecaps", "Bayern Munich"] },
  { name: "Joshua Kimmich", country: "Germany", position: "Midfielder", teams: ["RB Leipzig", "Bayern Munich"] },
  { name: "Leon Goretzka", country: "Germany", position: "Midfielder", teams: ["VfL Bochum", "Schalke 04", "Bayern Munich"] },
  { name: "Serge Gnabry", country: "Germany", position: "Forward", teams: ["Arsenal", "West Bromwich Albion", "Werder Bremen", "Hoffenheim", "Bayern Munich"] },
  { name: "Leroy Sane", country: "Germany", position: "Forward", teams: ["Schalke 04", "Manchester City", "Bayern Munich"] },
  { name: "Matthijs de Ligt", country: "Netherlands", position: "Defender", teams: ["Ajax", "Juventus", "Bayern Munich", "Manchester United"] },
  { name: "Dayot Upamecano", country: "France", position: "Defender", teams: ["Liefering", "Red Bull Salzburg", "RB Leipzig", "Bayern Munich"] },
  { name: "Min-jae Kim", country: "South Korea", position: "Defender", teams: ["Gyeongju KHNP", "Jeonbuk Hyundai Motors", "Beijing Guoan", "Fenerbahce", "Napoli", "Bayern Munich"] },
  
  // 2. Legendary Veterans & Recent Major Transfers
  { name: "Luka Modric", country: "Croatia", position: "Midfielder", teams: ["Dinamo Zagreb", "Tottenham Hotspur", "Real Madrid"] },
  { name: "Toni Kroos", country: "Germany", position: "Midfielder", teams: ["Bayern Munich", "Bayer Leverkusen", "Real Madrid"] },
  { name: "Karim Benzema", country: "France", position: "Forward", teams: ["Monaco", "Lyon", "Real Madrid", "Al Ittihad"] },
  { name: "Neymar Jr", country: "Brazil", position: "Forward", teams: ["Santos", "Barcelona", "Paris Saint-Germain", "Al Hilal"] },
  { name: "Sadio Mane", country: "Senegal", position: "Forward", teams: ["Metz", "Red Bull Salzburg", "Southampton", "Liverpool", "Bayern Munich", "Al Nassr"] },
  { name: "N'Golo Kante", country: "France", position: "Midfielder", teams: ["Boulogne", "Caen", "Leicester City", "Chelsea", "Al Ittihad"] },
  { name: "Riyad Mahrez", country: "Algeria", position: "Forward", teams: ["Le Havre", "Leicester City", "Manchester City", "Al Ahli"] },
  { name: "Roberto Firmino", country: "Brazil", position: "Forward", teams: ["Figueirense", "Hoffenheim", "Liverpool", "Al Ahli"] },
  { name: "Jordan Henderson", country: "England", position: "Midfielder", teams: ["Sunderland", "Coventry City", "Liverpool", "Al Ettifaq", "Ajax"] },
  { name: "Fabinho", country: "Brazil", position: "Midfielder", teams: ["Fluminense", "Rio Ave", "Real Madrid", "Monaco", "Liverpool", "Al Ittihad"] },
  { name: "Georginio Wijnaldum", country: "Netherlands", position: "Midfielder", teams: ["Feyenoord", "PSV Eindhoven", "Newcastle United", "Liverpool", "Paris Saint-Germain", "Roma", "Al Ettifaq"] },
  { name: "Kalidou Koulibaly", country: "Senegal", position: "Defender", teams: ["Metz", "Genk", "Napoli", "Chelsea", "Al Hilal"] },
  { name: "Aymeric Laporte", country: "Spain", position: "Defender", teams: ["Athletic Bilbao", "Manchester City", "Al Nassr"] },
  { name: "Ruben Neves", country: "Portugal", position: "Midfielder", teams: ["Porto", "Wolverhampton Wanderers", "Al Hilal"] },
  { name: "Sergej Milinkovic-Savic", country: "Serbia", position: "Midfielder", teams: ["Vojvodina", "Genk", "Lazio", "Al Hilal"] },
  { name: "Alex Telles", country: "Brazil", position: "Defender", teams: ["Juventude", "Gremio", "Galatasaray", "Inter Milan", "Porto", "Manchester United", "Sevilla", "Al Nassr"] },
  { name: "Marcelo Brozovic", country: "Croatia", position: "Midfielder", teams: ["Hrvatski Dragovoljac", "Lokomotiva", "Dinamo Zagreb", "Inter Milan", "Al Nassr"] },
  { name: "Yassine Bounou", country: "Morocco", position: "Goalkeeper", teams: ["Wydad AC", "Atletico Madrid", "Zaragoza", "Girona", "Sevilla", "Al Hilal"] },
  { name: "Aleksandar Mitrovic", country: "Serbia", position: "Forward", teams: ["Partizan", "Anderlecht", "Newcastle United", "Fulham", "Al Hilal"] },
  
  // 3. MLS Stars & Inter Miami Group
  { name: "Luis Suarez", country: "Uruguay", position: "Forward", teams: ["Nacional", "Groningen", "Ajax", "Liverpool", "Barcelona", "Atletico Madrid", "Gremio", "Inter Miami"] },
  { name: "Sergio Busquets", country: "Spain", position: "Midfielder", teams: ["Barcelona", "Inter Miami"] },
  { name: "Jordi Alba", country: "Spain", position: "Defender", teams: ["Gimnastic", "Valencia", "Barcelona", "Inter Miami"] },
  { name: "Lorenzo Insigne", country: "Italy", position: "Forward", teams: ["Napoli", "Cavese", "Foggia", "Pescara", "Toronto FC"] },
  { name: "Federico Bernardeschi", country: "Italy", position: "Forward", teams: ["Fiorentina", "Crotone", "Juventus", "Toronto FC"] },
  { name: "Xherdan Shaqiri", country: "Switzerland", position: "Midfielder", teams: ["Basel", "Bayern Munich", "Inter Milan", "Stoke City", "Liverpool", "Lyon", "Chicago Fire", "Basel"] },
  { name: "Christian Benteke", country: "Belgium", position: "Forward", teams: ["Genk", "Standard Liege", "Aston Villa", "Liverpool", "Crystal Palace", "D.C. United"] },
  { name: "Hector Herrera", country: "Mexico", position: "Midfielder", teams: ["Pachuca", "Porto", "Atletico Madrid", "Houston Dynamo"] },
  { name: "Emil Forsberg", country: "Sweden", position: "Midfielder", teams: ["GIF Sundsvall", "Malmo FF", "RB Leipzig", "New York Red Bulls"] },
  { name: "Olivier Giroud", country: "France", position: "Forward", teams: ["Grenoble", "Istres", "Tours", "Montpellier", "Arsenal", "Chelsea", "AC Milan", "Los Angeles FC"] },
  { name: "Hugo Lloris", country: "France", position: "Goalkeeper", teams: ["Nice", "Lyon", "Tottenham Hotspur", "Los Angeles FC"] },
  { name: "Marco Reus", country: "Germany", position: "Midfielder", teams: ["Rot Weiss Ahlen", "Borussia Monchengladbach", "Borussia Dortmund", "LA Galaxy"] },

  // 4. Other Iconic European Stars
  { name: "Zlatan Ibrahimovic", country: "Sweden", position: "Forward", teams: ["Malmo FF", "Ajax", "Juventus", "Inter Milan", "Barcelona", "AC Milan", "Paris Saint-Germain", "Manchester United", "LA Galaxy"] },
  { name: "Sergio Ramos", country: "Spain", position: "Defender", teams: ["Sevilla", "Real Madrid", "Paris Saint-Germain", "Sevilla"] },
  { name: "Angel Di Maria", country: "Argentina", position: "Forward", teams: ["Rosario Central", "Benfica", "Real Madrid", "Manchester United", "Paris Saint-Germain", "Juventus"] },
  { name: "Gareth Bale", country: "Wales", position: "Forward", teams: ["Southampton", "Tottenham Hotspur", "Real Madrid", "Los Angeles FC"] },
  { name: "Eden Hazard", country: "Belgium", position: "Forward", teams: ["Lille", "Chelsea", "Real Madrid"] },
  { name: "Cesc Fabregas", country: "Spain", position: "Midfielder", teams: ["Arsenal", "Barcelona", "Chelsea", "Monaco", "Como"] },
  { name: "Alexis Sanchez", country: "Chile", position: "Forward", teams: ["Cobreloa", "Colo-Colo", "River Plate", "Udinese", "Barcelona", "Arsenal", "Manchester United", "Inter Milan", "Marseille"] },
  { name: "Mesut Ozil", country: "Germany", position: "Midfielder", teams: ["Schalke 04", "Werder Bremen", "Real Madrid", "Arsenal", "Fenerbahce", "Basaksehir"] },
  { name: "Pierre-Emerick Aubameyang", country: "Gabon", position: "Forward", teams: ["Milan", "Dijon", "Lille", "Monaco", "Saint-Etienne", "Borussia Dortmund", "Arsenal", "Barcelona", "Chelsea", "Marseille", "Al Qadsiah"] },
  { name: "Thiago Silva", country: "Brazil", position: "Defender", teams: ["Juventude", "Porto", "Dynamo Moscow", "Fluminense", "AC Milan", "Paris Saint-Germain", "Chelsea", "Fluminense"] },
  { name: "Edinson Cavani", country: "Uruguay", position: "Forward", teams: ["Danubio", "Palermo", "Napoli", "Paris Saint-Germain", "Manchester United", "Valencia", "Boca Juniors"] },
  { name: "Cesar Azpilicueta", country: "Spain", position: "Defender", teams: ["Osasuna", "Marseille", "Chelsea", "Atletico Madrid"] },
  { name: "Romelu Lukaku", country: "Belgium", position: "Forward", teams: ["Anderlecht", "Chelsea", "West Bromwich Albion", "Everton", "Manchester United", "Inter Milan", "Roma", "Napoli"] },
  { name: "Casemiro", country: "Brazil", position: "Midfielder", teams: ["Sao Paulo", "Real Madrid", "Porto", "Manchester United"] },
  { name: "Raphael Varane", country: "France", position: "Defender", teams: ["Lens", "Real Madrid", "Manchester United", "Como"] },
  { name: "David de Gea", country: "Spain", position: "Goalkeeper", teams: ["Atletico Madrid", "Manchester United", "Fiorentina"] },
  { name: "Alvaro Morata", country: "Spain", position: "Forward", teams: ["Real Madrid", "Juventus", "Chelsea", "Atletico Madrid", "AC Milan"] },
  { name: "Christian Eriksen", country: "Denmark", position: "Midfielder", teams: ["Ajax", "Tottenham Hotspur", "Inter Milan", "Brentford", "Manchester United"] },
  { name: "James Rodriguez", country: "Colombia", position: "Midfielder", teams: ["Envigado", "Banfield", "Porto", "Monaco", "Real Madrid", "Bayern Munich", "Everton", "Al-Rayyan", "Olympiacos", "Sao Paulo", "Rayo Vallecano"] },
  { name: "Radamel Falcao", country: "Colombia", position: "Forward", teams: ["Lanceros Boyaca", "River Plate", "Porto", "Atletico Madrid", "Monaco", "Manchester United", "Chelsea", "Galatasaray", "Rayo Vallecano", "Millonarios"] },
  { name: "Joao Cancelo", country: "Portugal", position: "Defender", teams: ["Benfica", "Valencia", "Inter Milan", "Juventus", "Manchester City", "Bayern Munich", "Barcelona", "Al Hilal"] },
  { name: "Joao Felix", country: "Portugal", position: "Forward", teams: ["Benfica", "Atletico Madrid", "Chelsea", "Barcelona", "Chelsea"] },
  { name: "Memphis Depay", country: "Netherlands", position: "Forward", teams: ["PSV Eindhoven", "Manchester United", "Lyon", "Barcelona", "Atletico Madrid", "Corinthians"] },
  { name: "Thomas Muller", country: "Germany", position: "Forward", teams: ["Bayern Munich"] },
  { name: "Manuel Neuer", country: "Germany", position: "Goalkeeper", teams: ["Schalke 04", "Bayern Munich"] },
  { name: "Marco Reus", country: "Germany", position: "Midfielder", teams: ["Rot Weiss Ahlen", "Borussia Monchengladbach", "Borussia Dortmund", "LA Galaxy"] },
  { name: "Mats Hummels", country: "Germany", position: "Defender", teams: ["Bayern Munich", "Borussia Dortmund", "Roma"] },
  { name: "Ilkay Gundogan", country: "Germany", position: "Midfielder", teams: ["Nurnberg", "Borussia Dortmund", "Manchester City", "Barcelona"] },
  { name: "Timo Werner", country: "Germany", position: "Forward", teams: ["VfB Stuttgart", "RB Leipzig", "Chelsea", "Tottenham Hotspur"] },
  { name: "Dani Carvajal", country: "Spain", position: "Defender", teams: ["Bayer Leverkusen", "Real Madrid"] },
  { name: "Lucas Vazquez", country: "Spain", position: "Defender", teams: ["Espanyol", "Real Madrid"] },
  { name: "Federico Valverde", country: "Uruguay", position: "Midfielder", teams: ["Penarol", "Deportivo La Coruna", "Real Madrid"] },
  { name: "David Alaba", country: "Austria", position: "Defender", teams: ["Austria Wien", "Hoffenheim", "Bayern Munich", "Real Madrid"] },
  { name: "Antonio Rudiger", country: "Germany", position: "Defender", teams: ["VfB Stuttgart", "Roma", "Chelsea", "Real Madrid"] },
  { name: "Ferland Mendy", country: "France", position: "Defender", teams: ["Le Havre", "Lyon", "Real Madrid"] },
  { name: "Eder Militao", country: "Brazil", position: "Defender", teams: ["Sao Paulo", "Porto", "Real Madrid"] },
  { name: "Rodrygo Goes", country: "Brazil", position: "Forward", teams: ["Santos", "Real Madrid"] },
  { name: "Aurelien Tchouameni", country: "France", position: "Midfielder", teams: ["Bordeaux", "Monaco", "Real Madrid"] },
  { name: "Eduardo Camavinga", country: "France", position: "Midfielder", teams: ["Rennes", "Real Madrid"] },
  
  // 5. Barca & Other Liga Icons
  { name: "Frenkie de Jong", country: "Netherlands", position: "Midfielder", teams: ["Willem II", "Ajax", "Barcelona"] },
  { name: "Pedri Gonzalez", country: "Spain", position: "Midfielder", teams: ["Las Palmas", "Barcelona"] },
  { name: "Gavi", country: "Spain", position: "Midfielder", teams: ["Barcelona"] },
  { name: "Ronald Araujo", country: "Uruguay", position: "Defender", teams: ["Rentistas", "Boston River", "Barcelona"] },
  { name: "Jules Kounde", country: "France", position: "Defender", teams: ["Bordeaux", "Sevilla", "Barcelona"] },
  { name: "Raphinha", country: "Brazil", position: "Forward", teams: ["Avai", "Vitoria Guimaraes", "Sporting CP", "Rennes", "Leeds United", "Barcelona"] },
  { name: "Ferran Torres", country: "Spain", position: "Forward", teams: ["Valencia", "Manchester City", "Barcelona"] },
  { name: "Andreas Christensen", country: "Denmark", position: "Defender", teams: ["Chelsea", "Borussia Monchengladbach", "Barcelona"] },
  { name: "Ilkay Gundogan", country: "Germany", position: "Midfielder", teams: ["Nurnberg", "Borussia Dortmund", "Manchester City", "Barcelona"] },
  { name: "Jan Oblak", country: "Slovenia", position: "Goalkeeper", teams: ["Olimpija Ljubljana", "Benfica", "Olhanense", "Uniao Leiria", "Rio Ave", "Atletico Madrid"] },
  { name: "Koke", country: "Spain", position: "Midfielder", teams: ["Atletico Madrid"] },
  { name: "Marcos Llorente", country: "Spain", position: "Midfielder", teams: ["Real Madrid", "Alaves", "Atletico Madrid"] },
  { name: "Memphis Depay", country: "Netherlands", position: "Forward", teams: ["PSV Eindhoven", "Manchester United", "Lyon", "Barcelona", "Atletico Madrid", "Corinthians"] },
  { name: "Ivan Rakitic", country: "Croatia", position: "Midfielder", teams: ["Basel", "Schalke 04", "Sevilla", "Barcelona", "Al Shabab", "Hajduk Split"] },
  { name: "Jesus Navas", country: "Spain", position: "Defender", teams: ["Sevilla", "Manchester City"] },
  { name: "Isco Alarcon", country: "Spain", position: "Midfielder", teams: ["Valencia", "Malaga", "Real Madrid", "Sevilla", "Real Betis"] },
  { name: "Nabil Fekir", country: "France", position: "Midfielder", teams: ["Lyon", "Real Betis", "Al Jazira"] },
  
  // 6. Premier League Major Squads
  { name: "Son Heung-min", country: "South Korea", position: "Forward", teams: ["Hamburger SV", "Bayer Leverkusen", "Tottenham Hotspur"] },
  { name: "James Maddison", country: "England", position: "Midfielder", teams: ["Coventry City", "Norwich City", "Aberdeen", "Leicester City", "Tottenham Hotspur"] },
  { name: "Richarlison", country: "Brazil", position: "Forward", teams: ["America Mineiro", "Fluminense", "Watford", "Everton", "Tottenham Hotspur"] },
  { name: "Dejan Kulusevski", country: "Sweden", position: "Forward", teams: ["Atalanta", "Parma", "Juventus", "Tottenham Hotspur"] },
  { name: "Cristian Romero", country: "Argentina", position: "Defender", teams: ["Belgrano", "Genoa", "Juventus", "Atalanta", "Tottenham Hotspur"] },
  { name: "Rodrigo Bentancur", country: "Uruguay", position: "Midfielder", teams: ["Boca Juniors", "Juventus", "Tottenham Hotspur"] },
  { name: "Yves Bissouma", country: "Mali", position: "Midfielder", teams: ["Real Bamako", "Lille", "Brighton & Hove Albion", "Tottenham Hotspur"] },
  { name: "Pedro Porro", country: "Spain", position: "Defender", teams: ["Girona", "Real Valladolid", "Sporting CP", "Tottenham Hotspur"] },
  
  { name: "Trent Alexander-Arnold", country: "England", position: "Defender", teams: ["Liverpool"] },
  { name: "Andy Robertson", country: "Scotland", position: "Defender", teams: ["Queen's Park", "Dundee United", "Hull City", "Liverpool"] },
  { name: "Ibrahima Konate", country: "France", position: "Defender", teams: ["Sochaux", "RB Leipzig", "Liverpool"] },
  { name: "Luis Diaz", country: "Colombia", position: "Forward", teams: ["Barranquilla", "Junior", "Porto", "Liverpool"] },
  { name: "Diogo Jota", country: "Portugal", position: "Forward", teams: ["Pacos de Ferreira", "Atletico Madrid", "Porto", "Wolverhampton Wanderers", "Liverpool"] },
  { name: "Cody Gakpo", country: "Netherlands", position: "Forward", teams: ["PSV Eindhoven", "Liverpool"] },
  { name: "Harvey Elliott", country: "England", position: "Midfielder", teams: ["Fulham", "Blackburn Rovers", "Liverpool"] },
  { name: "Wataru Endo", country: "Japan", position: "Midfielder", teams: ["Shonan Bellmare", "Urawa Red Diamonds", "Sint-Truiden", "VfB Stuttgart", "Liverpool"] },
  { name: "Ryan Gravenberch", country: "Netherlands", position: "Midfielder", teams: ["Ajax", "Bayern Munich", "Liverpool"] },
  { name: "Federico Chiesa", country: "Italy", position: "Forward", teams: ["Fiorentina", "Juventus", "Liverpool"] },
  
  { name: "Gabriel Martinelli", country: "Brazil", position: "Forward", teams: ["Ituano", "Arsenal"] },
  { name: "Leandro Trossard", country: "Belgium", position: "Forward", teams: ["Genk", "Lommel", "Westerlo", "OH Leuven", "Brighton & Hove Albion", "Arsenal"] },
  { name: "Thomas Partey", country: "Ghana", position: "Midfielder", teams: ["Atletico Madrid", "Mallorca", "Almeria", "Arsenal"] },
  { name: "Oleksandr Zinchenko", country: "Ukraine", position: "Defender", teams: ["Ufa", "Manchester City", "PSV Eindhoven", "Arsenal"] },
  { name: "Ben White", country: "England", position: "Defender", teams: ["Brighton & Hove Albion", "Newport County", "Peterborough United", "Leeds United", "Arsenal"] },
  { name: "Aaron Ramsdale", country: "England", position: "Goalkeeper", teams: ["Sheffield United", "Chesterfield", "AFC Wimbledon", "Bournemouth", "Arsenal", "Southampton"] },
  { name: "David Raya", country: "Spain", position: "Goalkeeper", teams: ["Blackburn Rovers", "Southport", "Brentford", "Arsenal"] },
  { name: "Declan Rice", country: "England", position: "Midfielder", teams: ["West Ham United", "Arsenal"] },
  { name: "Kai Havertz", country: "Germany", position: "Forward", teams: ["Bayer Leverkusen", "Chelsea", "Arsenal"] },
  { name: "Riccardo Calafiori", country: "Italy", position: "Defender", teams: ["Roma", "Genoa", "Basel", "Bologna", "Arsenal"] },
  { name: "Mikel Merino", country: "Spain", position: "Midfielder", teams: ["Osasuna", "Borussia Dortmund", "Newcastle United", "Real Sociedad", "Arsenal"] },

  { name: "Marcus Rashford", country: "England", position: "Forward", teams: ["Manchester United"] },
  { name: "Antony Santos", country: "Brazil", position: "Forward", teams: ["Sao Paulo", "Ajax", "Manchester United"] },
  { name: "Jadon Sancho", country: "England", position: "Forward", teams: ["Borussia Dortmund", "Manchester United", "Chelsea"] },
  { name: "Rasmus Hojlund", country: "Denmark", position: "Forward", teams: ["Copenhagen", "Sturm Graz", "Atalanta", "Manchester United"] },
  { name: "Mason Mount", country: "England", position: "Midfielder", teams: ["Vitesse", "Derby County", "Chelsea", "Manchester United"] },
  { name: "Christian Eriksen", country: "Denmark", position: "Midfielder", teams: ["Ajax", "Tottenham Hotspur", "Inter Milan", "Brentford", "Manchester United"] },
  { name: "Casemiro", country: "Brazil", position: "Midfielder", teams: ["Sao Paulo", "Real Madrid", "Porto", "Manchester United"] },
  { name: "Kobbie Mainoo", country: "England", position: "Midfielder", teams: ["Manchester United"] },
  { name: "Lisandro Martinez", country: "Argentina", position: "Defender", teams: ["Newell's Old Boys", "Defensa y Justicia", "Ajax", "Manchester United"] },
  { name: "Luke Shaw", country: "England", position: "Defender", teams: ["Southampton", "Manchester United"] },
  { name: "Diogo Dalot", country: "Portugal", position: "Defender", teams: ["Porto", "Milan", "Manchester United"] },
  { name: "Harry Maguire", country: "England", position: "Defender", teams: ["Sheffield United", "Hull City", "Wigan Athletic", "Sunderland", "Leicester City", "Manchester United"] },
  { name: "Andre Onana", country: "Cameroon", position: "Goalkeeper", teams: ["Ajax", "Inter Milan", "Manchester United"] },
  { name: "Bruno Fernandes", country: "Portugal", position: "Midfielder", teams: ["Novara", "Udinese", "Sampdoria", "Sporting CP", "Manchester United"] },
  
  // 7. Historical Legends & Iconic Stars
  { name: "Andres Iniesta", country: "Spain", position: "Midfielder", teams: ["Barcelona", "Vissel Kobe", "Emirates Club"] },
  { name: "Xavi Hernandez", country: "Spain", position: "Midfielder", teams: ["Barcelona", "Al Sadd"] },
  { name: "Ronaldinho Gaucho", country: "Brazil", position: "Forward", teams: ["Gremio", "Paris Saint-Germain", "Barcelona", "AC Milan", "Flamengo", "Atletico Mineiro", "Queretaro", "Fluminense"] },
  { name: "Kaka", country: "Brazil", position: "Midfielder", teams: ["Sao Paulo", "AC Milan", "Real Madrid", "Orlando City"] },
  { name: "Thierry Henry", country: "France", position: "Forward", teams: ["Monaco", "Juventus", "Arsenal", "Barcelona", "New York Red Bulls"] },
  { name: "David Beckham", country: "England", position: "Midfielder", teams: ["Manchester United", "Preston North End", "Real Madrid", "LA Galaxy", "AC Milan", "Paris Saint-Germain"] },
  { name: "Andrea Pirlo", country: "Italy", position: "Midfielder", teams: ["Brescia", "Inter Milan", "Reggina", "AC Milan", "Juventus", "New York City FC"] },
  { name: "Gianluigi Buffon", country: "Italy", position: "Goalkeeper", teams: ["Parma", "Juventus", "Paris Saint-Germain"] },
  { name: "Wayne Rooney", country: "England", position: "Forward", teams: ["Everton", "Manchester United", "D.C. United", "Derby County"] },
  { name: "Didier Drogba", country: "Ivory Coast", position: "Forward", teams: ["Le Mans", "Guingamp", "Marseille", "Chelsea", "Shanghai Shenhua", "Galatasaray", "Montreal Impact", "Phoenix Rising"] },
  { name: "Frank Lampard", country: "England", position: "Midfielder", teams: ["West Ham United", "Swansea City", "Chelsea", "Manchester City", "New York City FC"] },
  { name: "Steven Gerrard", country: "England", position: "Midfielder", teams: ["Liverpool", "LA Galaxy"] },
  { name: "Michael Owen", country: "England", position: "Forward", teams: ["Liverpool", "Real Madrid", "Newcastle United", "Manchester United", "Stoke City"] },
  { name: "Robin van Persie", country: "Netherlands", position: "Forward", teams: ["Feyenoord", "Arsenal", "Manchester United", "Fenerbahce"] },
  { name: "Cesc Fabregas", country: "Spain", position: "Midfielder", teams: ["Arsenal", "Barcelona", "Chelsea", "Monaco", "Como"] },
  { name: "Arjen Robben", country: "Netherlands", position: "Forward", teams: ["Groningen", "PSV Eindhoven", "Chelsea", "Real Madrid", "Bayern Munich"] },
  { name: "Franck Ribery", country: "France", position: "Forward", teams: ["Metz", "Galatasaray", "Marseille", "Bayern Munich", "Fiorentina", "Salernitana"] },
  { name: "Bastian Schweinsteiger", country: "Germany", position: "Midfielder", teams: ["Bayern Munich", "Manchester United", "Chicago Fire"] },
  { name: "Philipp Lahm", country: "Germany", position: "Defender", teams: ["Bayern Munich", "VfB Stuttgart"] },
  { name: "Xabi Alonso", country: "Spain", position: "Midfielder", teams: ["Real Sociedad", "Eibar", "Liverpool", "Real Madrid", "Bayern Munich"] }
];

async function seed() {
  console.log("Starting database seeding process...");

  // Delete existing database file if it exists to start fresh
  if (fs.existsSync(DB_PATH)) {
    console.log(`Deleting existing database at: ${DB_PATH}`);
    try {
      fs.unlinkSync(DB_PATH);
    } catch (err) {
      console.error("Error deleting database file:", err);
    }
  }

  // Open database connection
  const db = await open({
    filename: DB_PATH,
    driver: sqlite3.Database
  });

  try {
    // Read and execute schema
    console.log(`Reading schema from: ${SCHEMA_PATH}`);
    const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
    await db.exec(schemaSql);
    console.log("Database schema applied successfully.");

    // Enable foreign keys
    await db.run("PRAGMA foreign_keys = ON;");

    // Gather all unique teams
    const uniqueTeams = new Set();
    playersData.forEach(p => {
      p.teams.forEach(t => uniqueTeams.add(t.trim()));
    });

    console.log(`Found ${uniqueTeams.size} unique teams to insert.`);

    // Insert all unique teams
    const teamIdMap = new Map(); // teamName -> teamId
    for (const teamName of uniqueTeams) {
      // Determine league heuristically based on team name for rich metadata
      let league = "Other";
      const tn = teamName.toLowerCase();
      if (["manchester united", "manchester city", "chelsea", "liverpool", "arsenal", "tottenham hotspur", "aston villa", "west ham united", "everton", "leicester city", "newcastle united", "fulham", "brentford", "brighton & hove albion", "southampton", "stoke city", "sunderland", "hull city", "crystal palace"].some(t => tn.includes(t))) {
        league = "English Premier League";
      } else if (["real madrid", "barcelona", "atletico madrid", "sevilla", "real sociedad", "valencia", "villareal", "girona", "real betis", "athletic bilbao", "malaga", "zaragoza", "osasuna", "deportivo la coruna", "rayo vallecano"].some(t => tn.includes(t))) {
        league = "Spanish La Liga";
      } else if (["juventus", "ac milan", "inter milan", "roma", "napoli", "lazio", "fiorentina", "atalanta", "palermo", "udinese", "verona", "sampdoria", "bologna", "genoa", "como"].some(t => tn.includes(t))) {
        league = "Italian Serie A";
      } else if (["bayern munich", "borussia dortmund", "bayer leverkusen", "rb leipzig", "schalke 04", "werder bremen", "wolfsburg", "borussia monchengladbach", "hoffenheim", "vfb stuttgart", "vfl bochum"].some(t => tn.includes(t))) {
        league = "German Bundesliga";
      } else if (["paris saint-germain", "monaco", "lille", "lyon", "marseille", "rennes", "saint-etienne", "bordeaux", "metz", "grenoble", "tours", "istres"].some(t => tn.includes(t))) {
        league = "French Ligue 1";
      } else if (["al nassr", "al hilal", "al ittihad", "al ahli", "al ettifaq", "al shabab", "al jazira", "al qadsiah"].some(t => tn.includes(t))) {
        league = "Saudi Pro League";
      } else if (["inter miami", "la galaxy", "orlando city", "los angeles fc", "toronto fc", "chicago fire", "new york city fc", "new york red bulls", "houston dynamo", "d.c. united", "vancouver whitecaps"].some(t => tn.includes(t))) {
        league = "Major League Soccer (MLS)";
      } else if (["ajax", "psv eindhoven", "feyenoord", "willem ii", "groningen", "heerenveen", "vitesse", "twente"].some(t => tn.includes(t))) {
        league = "Dutch Eredivisie";
      } else if (["benfica", "porto", "sporting cp", "rio ave", "rio ave", "braga", "gil vicente"].some(t => tn.includes(t))) {
        league = "Portuguese Primeira Liga";
      }

      const result = await db.run(
        "INSERT INTO teams (name, league) VALUES (?, ?)",
        [teamName, league]
      );
      teamIdMap.set(teamName, result.lastID);
    }

    console.log("Teams inserted successfully.");

    // Insert players and create associations
    let playerInsertCount = 0;
    let associationInsertCount = 0;

    for (const player of playersData) {
      // Insert Player (using INSERT OR IGNORE to handle duplicates gracefully)
      await db.run(
        "INSERT OR IGNORE INTO players (name, country, position) VALUES (?, ?, ?)",
        [player.name, player.country, player.position]
      );
      
      // Look up the player's ID in the database
      const row = await db.get("SELECT id FROM players WHERE name = ?", [player.name]);
      if (!row) continue;
      const playerId = row.id;
      playerInsertCount++;

      // Insert Player-Team Associations (using INSERT OR IGNORE to prevent duplicates)
      for (const teamName of player.teams) {
        const teamId = teamIdMap.get(teamName);
        if (teamId) {
          await db.run(
            "INSERT OR IGNORE INTO player_teams (player_id, team_id) VALUES (?, ?)",
            [playerId, teamId]
          );
          associationInsertCount++;
        } else {
          console.warn(`Warning: Team ID not found for team: "${teamName}" while linking player "${player.name}"`);
        }
      }
    }

    console.log(`\n--- Seeding Process Complete ---`);
    console.log(`Players Inserted: ${playerInsertCount}`);
    console.log(`Teams Inserted: ${uniqueTeams.size}`);
    console.log(`Associations Created: ${associationInsertCount}`);
    
    // Quick test query to verify overlapping players works
    console.log(`\nVerifying lookup integrity...`);
    const teamA = "Real Madrid";
    const teamB = "Manchester United";
    
    const overlapQuery = `
      SELECT p.name, p.position 
      FROM players p
      JOIN player_teams pt1 ON p.id = pt1.player_id
      JOIN player_teams pt2 ON p.id = pt2.player_id
      JOIN teams t1 ON pt1.team_id = t1.id
      JOIN teams t2 ON pt2.team_id = t2.id
      WHERE t1.name = ? AND t2.name = ?
    `;
    
    const overlappingPlayers = await db.all(overlapQuery, [teamA, teamB]);
    console.log(`Players who played for BOTH "${teamA}" and "${teamB}":`);
    overlappingPlayers.forEach(p => console.log(` - ${p.name} (${p.position})`));

  } catch (err) {
    console.error("Critical error during seeding:", err);
  } finally {
    await db.close();
    console.log("Database connection closed.");
  }
}

seed();
