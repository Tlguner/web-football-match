import { getActiveSportConfig } from "../config/sport";

/**
 * Pure helper: computes fame score deduction for autocomplete ranking using sport config.
 */
export function calculateFameBonus(item, sportConfig = getActiveSportConfig()) {
  if (!item || typeof item !== "object") return 0;
  if (sportConfig && typeof sportConfig.fameBonus === "function") {
    return sportConfig.fameBonus(item);
  }
  return 0;
}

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
export function fuzzySearch(query, dataList, maxResults = 8, sportConfig = getActiveSportConfig()) {
  const val = query.trim().toLowerCase();
  if (!val) return [];

  // Check if dataList elements are objects or strings
  const isObjectList = dataList.length > 0 && typeof dataList[0] === 'object';

  const scoredMatches = dataList.map(item => {
    const name = isObjectList ? item.name : item;
    const nameLower = name.toLowerCase();
    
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

    // Sport-configured fame bonus: deducts up to 0.7 score for famous players
    const fameBonus = isObjectList ? calculateFameBonus(item, sportConfig) : 0;
    score -= fameBonus;

    return { item, name, score };
  });

  // Filter out matches with low scoring and sort ascending by score
  return scoredMatches
    .filter(x => x.score <= 3.5)
    .sort((a, b) => a.score - b.score)
    .slice(0, maxResults)
    .map(x => x.name); // Always return array of strings (names) to keep UI compatibility
}
