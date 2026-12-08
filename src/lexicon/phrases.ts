/**
 * Phrase lists used by the rules. All lists are compiled for this project from
 * common plain-language advice; matching is case-insensitive on whole words.
 */

/** Idioms and figurative expressions that non-native readers often misread. */
export const IDIOMS: readonly string[] = [
  "a blessing in disguise",
  "a double-edged sword",
  "a drop in the bucket",
  "a no-brainer",
  "a perfect storm",
  "a piece of cake",
  "a silver bullet",
  "all bets are off",
  "at the end of the day",
  "back to square one",
  "back to the drawing board",
  "ballpark figure",
  "beat around the bush",
  "behind the scenes",
  "best of both worlds",
  "bite the bullet",
  "boil the ocean",
  "boils down to",
  "boil down to",
  "bottom line",
  "by and large",
  "call it a day",
  "circle back",
  "cut corners",
  "cutting corners",
  "deep dive",
  "double down",
  "drill down",
  "drop the ball",
  "eat your own dog food",
  "food for thought",
  "game changer",
  "game-changer",
  "get the ball rolling",
  "hit the ground running",
  "in a nutshell",
  "in the weeds",
  "jump the gun",
  "keep an eye on",
  "kick the can down the road",
  "learning curve",
  "low-hanging fruit",
  "move the needle",
  "moving parts",
  "nuts and bolts",
  "off the shelf",
  "off-the-shelf",
  "on the fly",
  "on the same page",
  "out of the box",
  "out-of-the-box",
  "par for the course",
  "pick up the slack",
  "rule of thumb",
  "silver bullet",
  "the elephant in the room",
  "the lion's share",
  "the tip of the iceberg",
  "think outside the box",
  "touch base",
  "under the hood",
  "up in the air",
];

/** Unnecessarily formal or complex words with a plainer alternative. */
export const PLAIN_ALTERNATIVES: Readonly<Record<string, string>> = {
  accordingly: "so",
  additional: "more / extra",
  aforementioned: "this / that",
  approximately: "about",
  ascertain: "find out",
  assistance: "help",
  commence: "start",
  consequently: "so",
  demonstrate: "show",
  endeavor: "try",
  endeavour: "try",
  facilitate: "help / make easier",
  heretofore: "until now",
  henceforth: "from now on",
  methodology: "method",
  necessitate: "need / require",
  notwithstanding: "despite / even though",
  numerous: "many",
  optimal: "best",
  paramount: "most important",
  subsequently: "later / then",
  sufficient: "enough",
  terminate: "end / stop",
  utilization: "use",
  utilize: "use",
  whereby: "by which",
  leverage: "use",
  leveraging: "using",
};

/** Multi-word phrases with a shorter alternative. */
export const PLAIN_PHRASES: Readonly<Record<string, string>> = {
  "a large number of": "many",
  "at this point in time": "now",
  "due to the fact that": "because",
  "for the purpose of": "to / for",
  "in order to": "to",
  "in the event that": "if",
  "is able to": "can",
  "prior to": "before",
  "subsequent to": "after",
  "the majority of": "most",
  "with regard to": "about",
  "with respect to": "about",
};

/** Vague buzzwords that sound impressive but carry little concrete meaning. */
export const VAGUE_WORDS: ReadonlySet<string> = new Set([
  "best-in-class",
  "cutting-edge",
  "empower",
  "empowering",
  "holistic",
  "landscape",
  "multifaceted",
  "next-generation",
  "paradigm",
  "seamless",
  "seamlessly",
  "synergies",
  "synergy",
  "tapestry",
  "transformative",
  "world-class",
]);

/** Phrases that add words but no information. */
export const FILLER_PHRASES: readonly string[] = [
  "as a matter of fact",
  "as we all know",
  "as you may know",
  "at the end of the day",
  "it goes without saying",
  "it is important to note that",
  "it is important to remember that",
  "it is worth mentioning that",
  "it is worth noting that",
  "it should be noted that",
  "needless to say",
  "in today's fast-paced",
  "in today's digital",
  "in today's world",
  "plays a crucial role",
  "plays a vital role",
  "delve into",
];

/** Words that present a point as obvious, which often hides a missing explanation. */
export const OBVIOUSNESS_MARKERS: readonly string[] = [
  "obviously",
  "clearly,",
  "simply because",
  "it is obvious that",
  "it is clear that",
  "it is easy to see",
  "trivially",
  "of course",
  "as everyone knows",
  "it follows that",
];

/** Markers that start a restatement of the previous sentence. */
export const RESTATEMENT_MARKERS: readonly string[] = [
  "in other words",
  "that is to say",
  "to put it another way",
  "put simply",
  "simply put",
  "to put it simply",
  "this means that",
  "to rephrase",
  "again,",
];

/** Sentence openers that claim a consequence of what was said before. */
export const CAUSAL_OPENERS: readonly string[] = [
  "therefore",
  "thus",
  "hence",
  "consequently",
  "as a result",
  "this is why",
  "that is why",
  "that's why",
  "for this reason",
  "so,",
  "because of this",
];

/** Signals that the text gives an example or an analogy. */
export const EXAMPLE_MARKERS: readonly string[] = [
  "for example",
  "for instance",
  "e.g.",
  "such as",
  "imagine",
  "suppose",
  "think of",
  "picture",
  "is like",
  "are like",
  "just like",
  "similar to",
  "for a",
  "say you",
  "let's say",
];

/** Words and signs that start a new clause; used to estimate sentence complexity. */
export const CLAUSE_WORDS: ReadonlySet<string> = new Set([
  "because",
  "although",
  "though",
  "while",
  "whereas",
  "unless",
  "since",
  "if",
  "when",
  "whenever",
  "where",
  "which",
  "who",
  "whom",
  "whose",
  "until",
  "whether",
  "provided",
  "otherwise",
]);

/** Function words ignored when comparing sentences. */
export const STOPWORDS: ReadonlySet<string> = new Set(
  `a about above after again against all also am an and any are as at be because been before being below
  between both but by can could did do does doing down during each few for from further had has have having
  he her here hers herself him himself his how i if in into is it its itself just me more most my myself no
  nor not now of off on once only or other our ours ourselves out over own same she should so some such than
  that the their theirs them themselves then there these they this those through to too under until up very
  was we were what when where which while who whom why will with would you your yours yourself yourselves
  one ones can't don't it's isn't aren't won't let us also may might must shall get gets got make makes made
  use used uses using way ways thing things lot much many often usually always never really even still yet
  however therefore thus hence other another every each`
    .split(/\s+/)
    .filter(Boolean),
);
