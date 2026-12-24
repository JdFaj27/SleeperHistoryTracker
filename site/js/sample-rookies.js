// A made-up rookie class for trying the Draft Center. None of these players exist. The names
// are deliberately not people's names, so nobody can mistake them for real prospects.
const WORDS = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliett', 'Kilo', 'Lima', 'Mike', 'November', 'Oscar', 'Papa'];
const CLASS = { RB: [100, 84, 71, 58, 47, 38, 31, 25, 20, 16, 12, 9], WR: [96, 90, 80, 74, 66, 61, 52, 44, 41, 34, 28, 23, 18, 14, 10, 7], QB: [[55, 98], [43, 88], [30, 70], [17, 48], [8, 26], [4, 12]], TE: [[63, 58], [36, 32], [22, 19], [11, 9], [5, 4]] };
export const SAMPLE = Object.entries(CLASS).flatMap(([pos, l]) => l.map((v, i) => ({ id: `practice-${pos}-${i + 1}`.toLowerCase(), name: `${pos} ${WORDS[i]}`, pos, oneQb: Array.isArray(v) ? v[0] : v, twoQb: Array.isArray(v) ? v[1] : v })));
export const SAMPLE_READING = { source: 'sample', asOf: null, values: Object.fromEntries(SAMPLE.map((p) => [p.id, { oneQb: p.oneQb, twoQb: p.twoQb }])) };
