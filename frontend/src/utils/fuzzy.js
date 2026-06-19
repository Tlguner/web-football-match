/**
 * Calculate Levenshtein distance between two strings to measure edit distance.
 */
export function levenshteinDistance(a, b) {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const matrix = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          Math.min(
            matrix[i][j - 1] + 1, // insertion
            matrix[i - 1][j] + 1  // deletion
          )
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

/**
 * Fuzzy search a list of strings and sort them by relevance.
 * @param {string} query The user input
 * @param {string[]} dataList List of items to search
 * @param {number} maxResults Limit number of matches returned
 * @returns {string[]} Sorted array of matching elements
 */
export function fuzzySearch(query, dataList, maxResults = 8) {
  const val = query.trim().toLowerCase();
  if (!val) return [];

  // Check if dataList elements are objects or strings
  const isObjectList = dataList.length > 0 && typeof dataList[0] === 'object';

  const scoredMatches = dataList.map(item => {
    const name = isObjectList ? item.name : item;
    const nameLower = name.toLowerCase();
    const marketValue = isObjectList ? (item.market_value || 0) : 0;
    
    let score = 999;
    
    // Direct match / prefix / substring gets highest priority
    if (nameLower.includes(val)) {
      score = nameLower.startsWith(val) ? 0 : 0.5;
    } else {
      // Levenshtein distance against the full name and each word in it
      let minDistance = levenshteinDistance(val, nameLower);
      const words = nameLower.split(/[\s-]+/);
      
      for (const word of words) {
        if (word.startsWith(val)) {
          minDistance = Math.min(minDistance, 1);
        } else {
          minDistance = Math.min(minDistance, levenshteinDistance(val, word) + 1.5);
        }
      }
      score = minDistance + 1; // offset by 1 to make substring search always better
    }

    // Market value score bonus: deduct up to 0.7 score for elite famous players (e.g. 100M+)
    // This allows "Cristiano Ronaldo" (includes match, base score 0.5) to get e.g. 0.5 - 0.6 = -0.1
    // which puts him above an obscure "Ronaldo Cabrais" (starts with match, base score 0) with 0 bonus.
    const mvBonus = Math.min(0.7, (marketValue / 100000000) * 0.7);
    score -= mvBonus;

    return { item, name, score };
  });

  // Filter out matches with low scoring and sort ascending by score
  return scoredMatches
    .filter(x => x.score <= 3.5)
    .sort((a, b) => a.score - b.score)
    .slice(0, maxResults)
    .map(x => x.name); // Always return array of strings (names) to keep UI compatibility
}
