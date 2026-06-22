const http = require('http');

function fetchQuestion() {
  return new Promise((resolve, reject) => {
    http.get('http://localhost:3000/api/game/singleplayer/question?difficulty=easy', (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        if (res.statusCode === 200) {
          resolve(JSON.parse(data));
        } else {
          reject(new Error(`Status: ${res.statusCode}, Body: ${data}`));
        }
      });
    }).on('error', (err) => {
      reject(err);
    });
  });
}

async function test() {
  console.log("Testing live API endpoint for Easy difficulty...");
  for (let i = 1; i <= 20; i++) {
    try {
      const q = await fetchQuestion();
      console.log(`Success ${i}: ${q.team1.name} vs ${q.team2.name} (Correct Answer: ${q.correctAnswer.name})`);
    } catch (err) {
      console.error(`Failure ${i}: ${err.message}`);
      process.exit(1);
    }
  }
  console.log("All 20 live API tests succeeded!");
  process.exit(0);
}

test();
