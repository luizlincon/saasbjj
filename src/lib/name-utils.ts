/**
 * Brazilian Naming Particles that should remain lowercase unless at the start.
 */
const PARTICLES = ["da", "de", "do", "das", "dos", "e"];

/**
 * Normalizes a name string:
 * 1. Trims start/end spaces.
 * 2. Removes multiple consecutive spaces.
 * 3. Capitalizes words, respecting Brazilian particles.
 */
export function normalizeName(name: string): string {
  if (!name) return "";

  const words = name
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return "";

  const capitalized = words.map((word, index) => {
    // Keep particles lowercase if not the first word
    if (index > 0 && PARTICLES.includes(word)) {
      return word;
    }
    // Capitalize first letter (handles accents correctly)
    return word.charAt(0).toUpperCase() + word.slice(1);
  });

  return capitalized.join(" ");
}

/**
 * Validates if a string is a "Full Name" (at least two words).
 */
export function isValidFullName(name: string): boolean {
  if (!name) return false;
  const normalized = normalizeName(name);
  const words = normalized.split(" ");
  return words.length >= 2;
}
