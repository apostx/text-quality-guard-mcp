/**
 * Everyday words that language learners meet early (topics of A1-A2 courses:
 * home, food, body, clothes, family, weather, travel, shopping, everyday technology).
 *
 * Corpus frequency underestimates how well readers know these concrete words,
 * so they are treated as common regardless of their Zipf value.
 * Compiled for this project; base forms only (inflections are handled by the lexicon).
 */
const WORDS = `
apple banana bread butter cake candy carrot cheese chicken chips chocolate coffee cookie corn cream cucumber
dessert dinner egg fish flour fruit garlic grape honey jam juice lemon lettuce lunch meat melon milk noodle
nut oil onion orange pasta pea peach pear pepper pie pizza plum pork potato rice salad salt sandwich sauce
sausage snack soup steak strawberry sugar tea toast tomato vegetable water yogurt breakfast meal menu recipe
bake boil cook fry grill roast slice stir taste
bowl cup fork glass knife mug pan plate pot spoon kettle oven fridge freezer microwave sink stove dishwasher
bath bathroom bed bedroom blanket brush chair comb couch cupboard curtain desk door drawer floor garage
garden hall key kitchen lamp mirror pillow roof room shampoo shelf shower soap sofa stairs table toilet
toothbrush toothpaste towel wall wardrobe window yard balcony basement
belt boot cap coat dress glove hat jacket jeans pajamas pants pocket scarf shirt shoe shorts skirt sock
sweater swimsuit tie trousers umbrella wallet watch
ankle arm back beard blood body bone brain cheek chest chin ear elbow eye eyebrow face finger foot hair
hand head heart heel hip knee leg lip lung mouth nail neck nose shoulder skin stomach thumb toe tongue
tooth teeth throat wrist
ache cold cough doctor fever flu headache hospital ill medicine nurse pain pill sick sore tired toothache
aunt baby boy brother child cousin dad daughter family father friend girl grandfather grandmother
grandparent husband kid mother mum mom neighbor neighbour parent sister son uncle wife
autumn cloud cloudy cold fog foggy hot ice rain rainy snow snowy spring storm summer sun sunny warm weather
wind windy winter temperature
bird cat chicken cow dog duck fish fox frog goat horse insect lion monkey mouse pet pig rabbit sheep snake
tiger
airport bicycle bike boat bridge bus car station street taxi ticket traffic train tram plane road
map hotel beach holiday vacation suitcase passport museum park
bank cash coin price shop store supermarket market money receipt bill pay
blue brown green grey gray orange pink purple red white yellow black
email internet phone mobile computer laptop keyboard screen password website app message online video
photo camera printer charger battery download upload click
book class homework lesson notebook pen pencil eraser ruler school student teacher test exam
job office work boss meeting team
clean dry wash rub brush wipe tidy
`;

export const EVERYDAY_WORDS: ReadonlySet<string> = new Set(WORDS.split(/\s+/).filter(Boolean));
