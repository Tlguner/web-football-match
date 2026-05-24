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

  const scoredMatches = dataList.map(item => {
    const itemLower = item.toLowerCase();
    
    // Direct match / prefix / substring gets highest priority (score 0)
    if (itemLower.includes(val)) {
      // Prioritize startsWith over simple includes
      const score = itemLower.startsWith(val) ? 0 : 0.5;
      return { item, score };
    }

    // Levenshtein distance against the full item and each word in it
    let minDistance = levenshteinDistance(val, itemLower);
    const words = itemLower.split(/[\s-]+/);
    
    for (const word of words) {
      if (word.startsWith(val)) {
        minDistance = Math.min(minDistance, 1); // high match score if a word starts with query
      } else {
        minDistance = Math.min(minDistance, levenshteinDistance(val, word) + 1.5);
      }
    }

    return { item, score: minDistance + 1 }; // offset by 1 to make substring search always better
  });

  // Filter out matches with low scoring (e.g. edit distance > 2) and sort ascending
  return scoredMatches
    .filter(x => x.score <= 3.5)
    .sort((a, b) => a.score - b.score)
    .slice(0, maxResults)
    .map(x => x.item);
}
