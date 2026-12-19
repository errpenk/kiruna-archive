export type KeywordTone = 'pos' | 'neg';

export const phraseNote = 'Illustrative wording. Counts refer to the original words.';

// Editorial examples only. VADER scores whole texts, so it cannot tell us
// how the author felt about a specific place, person or subject.
const examples = new Map<string, [string, string]>([
  ['kiruna', ['Beloved Kiruna', 'Kiruna at risk']],
  ['sweden', ['Sweden’s pride', 'Sweden’s loss']],
  ['swedish', ['Swedish charm', 'Swedish woes']],
  ['town', ['Thriving town', 'Fractured town']],
  ['city', ['Urban renewal', 'Urban upheaval']],
  ['church', ['Treasured church', 'Church at risk']],
  ['move', ['Fresh start', 'Displacement']],
  ['moved', ['Resettled', 'Uprooted']],
  ['moving', ['Starting anew', 'Leaving home']],
  ['relocation', ['New beginnings', 'Dislocation']],
  ['mine', ['Mining wealth', 'Mining risks']],
  ['mining', ['Development', 'Exploitation']],
  ['iron', ['Iron wealth', 'Iron depletion']],
  ['expansion', ['Growth', 'Encroachment']],
  ['ground', ['Firm ground', 'Unstable ground']],
  ['project', ['Opportunity', 'Burden']],
  ['money', ['Prosperity', 'Expense']],
  ['people', ['Community', 'Human hardship']],
  ['house', ['Welcoming home', 'Home at risk']],
  ['building', ['Landmark', 'Eyesore']],
  ['wooden', ['Fine timber', 'Worn timber']],
  ['winter', ['Winter magic', 'Bitter cold']],
  ['north', ['Northern beauty', 'Harsh north']],
  ['northern', ['Arctic charm', 'Arctic chill']],
  ['europe', ['Europe’s gem', 'Europe’s loss']],
  ['world', ['Global appeal', 'Global concern']],
  ['entire', ['United', 'All at risk']],
  ['good', ['Excellent', 'Inadequate']],
  ['great', ['Superb', 'Dismal']],
  ['best', ['Finest', 'Worst']],
  ['pretty', ['Lovely', 'Unappealing']],
  ['beautiful', ['Stunning', 'Unsightly']],
  ['thank', ['Appreciate', 'Resent']],
  ['thanks', ['Gratitude', 'Resentment']],
  ['want', ['Aspire', 'Lack']],
  ['waste', ['Savings', 'Squander']],
  ['change', ['Progress', 'Disruption']],
  ['old', ['Historic', 'Outdated']]
]);

export function keywordPhrase(word: string, tone: KeywordTone): string {
  return examples.get(word.toLowerCase())?.[tone === 'pos' ? 0 : 1] ?? word;
}
