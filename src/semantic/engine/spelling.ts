import subjectNames from '../../i18n/messages/subjects.zh-CN.json' with { type: 'json' }

/**
 * Conservative English spelling correction against the words of the subject list.
 * A word is only rewritten when one subject word is clearly the closest. Valid
 * words, names, codes and ties are left alone, since a wrong rewrite costs more
 * than a missed one.
 */

const MAX_TEXT = 120
const MAX_WORDS = 12
const MAX_WORD = 24

const HEX = /^#?(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

const split = (text: string) => text.trim().split(/\s+/)

const COLORS = new Set(
  split(`red orange yellow gold golden green cyan teal blue purple violet pink brown white black grey gray silver
  crimson scarlet turquoise magenta beige maroon navy indigo lavender azure`),
)

const STOP_WORDS = new Set(split('a an and are as at by for find from i in is it like looking me my of on or please show some that the this to want with'))

/** Everyday names for a subject that no edit distance would reach. */
const ALIASES = new Map([
  ['spud', 'potato'],
  ['tater', 'potato'],
  ['doggo', 'dog'],
  ['birb', 'bird'],
  ['snek', 'snake'],
  ['aubergine', 'eggplant'],
  ['brinjal', 'eggplant'],
  ['courgette', 'zucchini'],
  ['aeroplane', 'airplane'],
])

/**
 * Valid words that need not occur in a subject. They are never rewritten, and a
 * typo that is as close to one of them as to a subject word counts as a tie.
 * Inflected forms are derived. Three-letter words are never corrected at all.
 */
const COMMON = split(`
  able about above abstract accent across action active actor actual adult adventure after again against aged agent ahead alarm alert alike alive alley allow almost alone
  along aloud already also alter always amazing ancient angel anger angle angry animal animated anime ankle annoy another answer anyone apart appear area arena argue armed
  around arrive artist aside asleep attack attic aunt author autumn avenue awake award aware away awesome awful awkward
  back bacon badge bake balance bald band bank bare bark base basic batch bath battle beach beard beast beat beautiful beauty became because become been before began begin
  behind being believe bell below bench bend beneath berry beside best better between beyond bike bird birth birthday bite bitter blade blame bland blank blast blaze bleak bleed
  blend bless blind blink block blond blonde bloom blossom blow blown blunt blur blurry blush board boast body boil bold bone book boost border bored born boss both bother
  bottle bottom bought bounce bound bowl boxer brain brake branch brand brave bread break breath breeze brew brick bride bridge brief bright bring broad broke broken brother
  brought brush bubble build built bulk bull bullet bump bunch bunny burn burnt burst bush business busy butter button buyer
  cabin cable cage cake call calm came camera camp canal cannot canon canvas cape care careful cargo carry cart cartoon carve carved case cash cast catch cause cave ceiling
  center centre century chain chair chalk champion chance change channel chaos chapter character charge charm chart chase chat cheap cheat check cheek cheer cheese chess chibi
  chief child children chill chin choice choose chop chorus chosen chunk church circle circus city civil claim clan clash class classic claw clay clean clear clever click cliff climb
  cling cloak clock close closed closet cloth clothes clothing cloud cloudy clown club clue coach coal coast coat code coil coin cold collar collect color colorful colour column
  combat combine comb come comet comfort comic common company complex computer concept cook cooked cool copper copy core corn corner correct cost costume cotton couch cough could
  count counter country couple courage course court cousin cover cozy crack craft crane crash crawl crazy cream create creature creep creepy crest crew crime crisp crook crop cross
  crouch crowd crown cruel cruise crumb crush crust cube cult cure curl curly curse cursed curtain curve custom cute cyber cycle
  daily dairy damage damp dance danger dangerous dare dark darkness dash data date daughter dawn dead deadly deal dear death debris decade decay decide deck decor decorate deep deer
  defeat defend defense delicate delicious demon dense deny depth desert design desk detail devil dice died diet different difficult digital dine dinner dire direct dirt dirty dish
  distant dive divide divine dizzy dock doctor does doll done door double doubt dough down dozen draft drag drain drama draw drawn dread dream dress dried drift drill drink drip
  drive driver drop drown druid drum drunk duck duel dull dungeon during dusk dust dusty duty dwarf dying
  each eager early earn earth ease east eastern easy edge editor effect eight either elbow elder electric elegant element eleven else ember empire empty enchant ending enemy energy
  engine enjoy enough enter entire entry epic equal equip error escape estate even evening event ever every evil exact example except excite exist exit exotic expert explode explore
  extra eyes
  fable face facade fact fade faded fail faint fair fairy faith fake fall fallen false fame family famous fancy fantasy farm farmer fashion fast fate father fault favor favorite fear
  feast feather feed feel feet fell felt female fence fever field fierce fiery fifth fifty fight fighter figure file fill film final fine finger finish fire firm first fish fist five
  fix flag flair flake flame flank flap flare flash flat flavor flaw flesh flew flight flip float flock flood floor flour flow flower fluffy fluid flute focus foggy fold folk
  follow food fool foot force forest forever forge forget fork form formal fort forth forty forward fossil foul found four fox frame frank free freeze freezing fresh fried friend friendly
  fright fringe front frost frosty frown frozen fruit fuel full funny furious furry fusion future fuzzy
  gain galaxy gallery game gamer garden gate gather gear gem general genre gentle ghost giant gift girl give given glad glance glare glass gleam glide glitch glitter globe gloom gloomy
  glory gloss glossy glove glow glue goal goat goblin goes golem gone good goose gothic grab grace grade grain grand grant graph grasp grass grate grave gravel gravy grease great greed
  greet grew grief grim grin grind grip groan groom gross ground group grove grow growl grown guard guess guest guide guild guilt gust
  hair hairy half hall halloween hand handle handsome handy hang happen happy harbor hard hardly harm harsh harvest haste hatch hate haunt haunted have hawk haze head heal health healthy
  heap hear heart heat heaven heavy heel height held hell hello help hence herb herd here hero heroic hidden hide high hill hint history hold hole holiday hollow holy home honest honey
  honor hood hook hope horn horror horse host hotel hour house hover howl huge hull human humble humor hundred hung hungry hunt hunter hurry hurt
  icon idea ideal idle image imagine impact important inch indoor infant inside insect intense into invite iron island issue item itself ivory
  jacket jail jazz jeans jelly jewel join joint joke jolly journal journey judge juice juicy jump jungle junior just justice
  keen keep kept kettle keyboard kick kill kind kingdom kiss kitchen kite kitten knee kneel knew knife knight knit knob knock knot know known
  label labor lace lack lady laid lake lamb lamp land lane language large laser last late later laugh launch laundry lawn layer lazy lead leader leaf lean leap learn least leather leave led
  left legend lemon lend length less lesson letter level lever library life lift light lighter lightning lime limit line linen link lion liquid list listen little live lively liver load loaf
  local lock lodge lone lonely long look loop loose lord lose loss lost loud lounge love lovely lover lower loyal luck lucky lunar lunch lung lurk lush luxury
  machine made magic magical magnet maid mail main major make male mall mane many maple marble march mark market marry marsh mask mass massive master match mate material matter mature maybe
  mayor maze meadow meal mean meant measure meat mechanic medal medic medical medieval medium meet melt melted member memory mend menu mercy mere merge merry mess message metal meter
  middle might mild mile military milk mill mind mine miner mineral mini miniature minor mint minute miracle mirror misc miss mist misty mix mixed mobile mode model modern moist mold
  moment money monk monster month mood moon moral more morning moss most mother motion motor mount mountain mouse mouth move movie much muddy mural muscle museum music musical must mute
  mystery mystic mystical myth
  nail naked name narrow nasty nation native natural nature naval near nearly neat neck need needle neon nerve nest never news next nice night nine ninth noble nobody noise noisy none noon
  normal north nose note nothing notice novel number nurse
  oath object ocean odd offer office often older once only onto open opera orbit order ordinary organ other ought ounce outdoor outer outfit outline outside oval oven over owner
  pace pack page paid pain paint painted pair palace pale palm panel panic pants paper parade parent park part party pass past pasta paste pasture patch path patient pattern pause pave peace
  peach peak pearl peasant pedal peel peer pencil people pepper perch perfect perhaps period person pest petal phase phone photo piano pick picture piece pile pillar pillow pilot pinch pint
  pipe pitch pixel pixelated pizza place plague plain plan plane planet plant plastic plate play player pleasant please pleat plenty plot pluck plug plum plump plus poach pocket poem
  poet point pointy poison poke polar pole police polish polite pond pony pool poor porch port portion portrait pose position post poster pouch pound pour powder power powerful praise pray
  present press pressure pretty price prick pride priest prime prince princess print prison private prize problem profile project promise proof prop proper protect proud prove public puff
  pull pulse pump punch punk pupil puppet puppy pure purpose purse push puzzle
  quake quality queen queer quest question quick quiet quill quilt quite quote
  race racer rack radar radiant rage raid rail rain rainy raise rake ranch random range ranger rank rapid rare rash rather raven ready real realistic really reach react read rear reason
  rebel recipe record refuse regal region relax relic rely remain remote remove render rent repair repeat reply report rescue rest retro return reveal reward ribbon rich ride rider ridge
  rifle right rigid rise risk rival river roach road roar roast robe robin rocky rogue role roll roman romantic roof room roost root rose rotten rough round route royal ruby rude rugged
  ruin ruined rule ruler rumor runner rural rush rust rusty
  sacred sadly safe safety sail sailor saint salad sale salt salty same sample sand sandy sane sang sauce savage save scale scar scare scared scarf scary scatter scene scent school science
  score scout scrap scratch scream screen screw script scroll seal search season seat second secret section seed seek seem seen self sell send senior sense sent serious serpent serve service
  seven several severe shack shade shadow shady shake shall shallow shame shape share shark sharp shave shed sheep sheer sheet shelf shell shelter shift shine shiny ship shirt shock shoe
  shoot shop shore short should shoulder shout shovel shown shrine shrink shut siege sight sign signal silent silk silly similar simple since sing singer single sink sister site
  sitting size skate sketch skill skin skirt slab slang slap slate slave sleek sleep sleepy sleeve slept slice slide slight slim sling slip slope slot slow small smart smash smell smelt smile
  smith smoke smoky smooth snack snap sneak sniff snow snowy soak soap soar social sock soda soft soil solar sold soldier sole solid solo solve someone song soon sore sorrow sorry sort soul
  sound soup sour source south space spade spare spark sparkle speak spear special speech speed spell spend spent spice spicy spider spike spiky spill spin spine spiral spirit spite splash
  split spoil spoke spooky spoon sport spot spray spread spring sprite square squash stab stable stack staff stage stain stair stake stale stalk stall stamp stand star stare start starve
  state static station statue stay stead steady steak steal steam steel steep steer stem step stern stick sticky stiff still sting stir stock stole stone stony stood stool stop store storm
  stormy story stout stove straight strange strap straw stray stream street stretch strict stride strike string strip stripe striped strong stuck student studio study stuff stump stun stupid
  style subtle such sudden suffer sugar suit summer sunny sunrise sunset super supply support sure surf surface surprise sushi swamp swan swarm sway swear sweat sweater sweep sweet swell
  swept swift swim swing switch swirl symbol system
  table tail tailor take taken tale talent talk tall tame tank tape target task taste tasty taught team tear tease teen teeth tell temple tempo tend tender tense term terrain terror test
  text texture than thank their them theme then there these they thick thief thin thing think third thirst thorn those though thought thread threat three threw throat throne through throw
  throwing thumb thunder thus tidal tide tidy tight tile timber time timid tint tiny tire tired tissue title toast today toddler together toilet token told tomb tone tongue took tool tooth
  torch torn total touch tough tour tourist toward tower town toxic trace track trade trail train trait trap trash travel tray tread treasury treat tree trek trend trial tribe tribal trick
  tried trim trio trip troll troop trouble trout truck true trunk trust truth tube tunnel turn twelve twenty twice twig twin twist type
  ugly ultra uncle under undead underwater unicorn uniform unique unit unity universe until upon upper upset urban urge used user usual
  vague valid valley value vampire vapor various vast vault vector vehicle veil vein velvet venom verse version very vessel vest video view villa village villager vine vintage viral virus
  visit visor vital vivid voice void volcano vote voyage
  wade wage wagon waist wait waiter wake walk wall wand wander war ward warm warmth warn warp warrior wash waste watch water wave wavy weak wealth weapon wear weary weather weave wedding weed
  week weigh weight weird welcome well went were west western whale what wheat wheel when where whether which while whip whirl whisper whistle whole whom whose wicked wide width wife wild will
  wind window windy wine wing winner winter wipe wire wise wish witch within without wizard woke woman women wonder wood wooden woods wool word work worker world worm worn worry worse
  worst worth would wound woven wrap wrath wreck wrist write wrong wrote
  yard yarn yawn year yell yield young your youth zero zone
  batman berlin bowser brazil canada celeste chile china david daniel diablo disney doom egypt elden emma europe felix fortnite france ganon genshin germany goku greece hades harry hogwarts
  india italy james japan john joker kirby korea laura lego link london luigi luke marco maria marie mario martin marvel mary merlin mexico michael minecraft naruto nintendo oscar pacman
  paris paul peter pikachu pokemon quest robert roblox rome russia sans sarah simon skyrim smaug sonic spain starcraft stardew steve terraria tetris texas thomas tokyo totoro undertale
  warcraft witcher yoshi zelda
  aqua aquamarine bisque chartreuse coral fuchsia khaki linen moccasin ochre olive orchid salmon sepia sienna tan thistle umber wheat
  abacus abyss access accident account achieve acid acute adapt adjust admire adopt adore advance advice affair afford afraid agony album alcohol allergy alliance alloy ally alpha alpine
  amber ambient ambush amount ample anatomy anchor annual antique anxious apex appeal appetite apply approach apron aquarium aquatic arcade arcane arch archive arctic armory aroma array
  arrest arrival arrogant artisan ash ashen ashes asphalt aspect assault asset assist assorted assume astral athlete atomic attach attempt attend attract audience audio aura aurora authentic auto avatar
  average avoid axis axle azure baggy bakery ballad ballet bamboo bandit banish banquet barely barge baron barren barrier basin basis bathe baton bazaar beacon beaded beam beaten begun beloved
  benefit beta betray beware bizarre blacken blister bloat blob blot bluff boiled bonfire bonus boot booth botanical boulder boundary bouquet boutique brace braid bramble brass bravery breach breed
  brilliant brink brisk bristle brittle bronze brood brook broth browse bruise brute bucket buckle budget buffalo bug bundle bunker burden bureau burger burrow butcher buzz bypass
  cactus cafe calcium calendar campus candle candy canine canopy canyon capable capital capsule captain captive capture caravan carbon carcass cardboard carnival carnivore carpet carriage
  casino casket casual catalog cattle caution cavalry cavern cavity celebrate celestial cell cellar cement cemetery census ceramic cereal ceremony certain chalice challenge chamber champ chant chapel charcoal
  chariot charred chasm cheerful chef chemical chemistry cherish cherry chestnut chew chilly chime chimney chisel chocolate choir chrome chronic chrysalis chubby chunky cinder cinema cipher circuit circular citadel
  citizen citrus clamp clasp clergy clerk clinic clip clone clothed clover clump clumsy cluster clutch coarse cobalt cobble cobra cockpit cocktail cocoa cocoon coffin cognitive collapse collection
  colony colossal colt comical command commerce commit compact companion compare compass compete complete compose compost compound conceal concert concrete condition conduct confetti confuse conjure connect conquer
  conscious consider console constant construct consume contact contain content contest context continent contour contract contrast control convert convoy cookie coral cord corona coronation corpse corridor corrode corrupt
  cosmic cosmos cosy council countess courier courtyard coward crabby cradle cramp crane crate crater craven creak crescent crevice cricket crimp cripple crisis critter crocus crochet crooked crude crumble crunch crunchy crusade crusader
  crypt cryptic crystal cuddle cuddly cuisine culture cunning curious currency current cursor cushion custody cutlery cylinder cynical
  dagger dainty dandy dangle dappled dazzle dazzling deadline debt decent decline decrepit deluxe demonic dense dentist depart depend deposit derelict descend descent desire desolate despair dessert destiny destroy detach detect
  develop device devour diagonal diagram dial dialogue diamond digest dilapidated dim dimension dingy dinosaur diploma disaster disc disco discover disguise disk display distance distort district disturb ditch divinity dog dolphin dome domestic
  dominant donate dormant dose dotted double downtown doze drape drastic dreamy drench dresser drone droplet dual dumb dump duplicate durable duration dye dynamic dynasty
  eagle earring eclipse ecology economy edible elastic elephant elevate elf elite elsewhere elven embark emblem embrace embroider emerald emerge emergency emit emotion emperor empress enamel encase enchanted encounter endless
  endure enforce engage engrave enlarge enormous enrage ensemble entrance envelope envy eternal ethereal evolve examine exceed excellent excess exchange excited exhaust exhibit expand expedition expensive experience experiment export expose
  express extend extinct extract extreme eyeball fabric facility factory falcon fallout fang fantastic fasten fatal fatigue feature federal feline feral ferry fertile festival festive fiber fiction fiend figurine filament filter filthy
  finale firework flannel flavour flea fleet flick flicker flimsy fling flint flora floral florist fluent fluorescent flutter foam foil foliage football footpath footprint forbid forbidden foreign forensic formation formula fortress fortune foster foundation
  fountain fraction fracture fragile fragment fragrant freak freight frenzy fresco frigid frill frisbee frontier frosted frosting froth fungal fungi fungus funky funnel furnace furniture fusion gadget gait gallant gallop gamble garage garbage gargoyle garlic
  garment garnet garnish gaunt gauze gaze gazebo generic generous genius geometric germ gesture geyser ghastly ghoul giggle gigantic gild gilded ginger glacial glacier glamour glaze glimmer glimpse glisten glyph gnarled gnaw goblet goddess gourmet
  govern gown grace graceful gradient gradual graffiti granite granule graphic gravity greasy greedy grimace grime grimy gritty grizzly grocery grotesque grotto gruesome guard guardian gutter gym habitat haircut halo halt hammer hamster handful
  handmade harness harpoon harvest hazard hazel headless hearth hearty heater hectic hedge hefty heirloom heist helm helmet herbal heritage hermit hexagon hexagonal hibernate hideous highland highway hiking hinge historic hive hoard hobby hockey hoist homemade
  honorable horizon horned hospital hostile household hue humid hurdle hurricane husk husky hut hybrid hydrate hygiene hypnotic iceberg iconic idol igneous ignite iguana illegal illness illusion immense immortal immune impale imperial implement import imposing impossible
  incense include increase independent index indicate individual indoors industrial industry infamous infantry infect infernal inferno infinite infinity inflate ingot ingredient inhabit initial injure inner innocent insane inscribe insert inspect inspire instant instruct instrument insulate
  intact integral intelligent interior internal intricate introduce invade invent inventory invisible isometric italic itchy jagged jealous jester jingle jockey joyful jumbo junction junk jury juvenile karate karma kernel kidney kinetic king kiosk knead knuckle
  laboratory ladder ladle lagoon lance landing landmark landscape lantern lash latch lateral laurel lava lavish leafy leak leash ledge legacy legendary legion legs leisure leopard lethal liberty lichen limb limestone limp linger litter loam loan lobby lobster local
  locker locket lofty logic logo lottery lotus lounge lullaby lumber luminous lump lurking lustrous luxurious lyric machinery maiden mainland majestic malice mallet mammal mammoth mandala mango manor mansion mantle manual manuscript margin marina marine marinated marsh marshal martial
  mascot massage mastery mausoleum maximum meager measure mechanical mechanism medicine mediterranean melancholy melody melon menace mental mentor merchant mercury mermaid mesh metallic meteor method metro microscopic midnight midway migrate minimal minimum ministry minstrel mischief misery missile mission
  mitten mixture moat modest module molecule molten monarch monastery monitor monochrome monolith monstrous monument moody mooring mortal mortar mosaic mosque mossy motif mourn mummy municipal murky muscular mushy mutant mutate muted mutual mysterious mythic mythical mythology
  narrative nautical navigate navy necessary nectar needy negative neglect neighbor neighborhood nervous nestle network neutral newborn nightfall nightmare nimble noodle nostalgia nostalgic notch nuclear nugget nutrition nylon oasis oblong obscure observe obsidian obstacle obtain occult occupy octagon offering official
  offset oily omelet ominous opaque opponent oppose optic optical option opulent oracle orchard orchestra ordeal organic organism origin original ornament ornamental ornate orphan otherworldly outback outcast outlaw outpost outskirts outstanding overgrown overhead overlook oxygen oyster
  package paddle paddock padlock pagoda paladin palate palette pamphlet pancake panorama pantry parachute parade paradise parallel paralyze parasite parcel parchment pardon parlor parrot particle partner passage passenger passion passive pastel pastry patrol patron pattern pavement pavilion peaceful pebble peculiar pedestal
  penalty pendant penguin peninsula perfume peril perish permanent persist personal petite petrified phantom pharaoh pharmacy phoenix photograph phrase physical pickle picnic piercing pier pigeon pigment pilgrim pillage pinnacle pioneer pious piracy pirate piston pivot placid plank planetary plasma plaster plateau platform
  platter plaza pledge pliers plunge plush polar pollen pollute polygon ponder popular porcelain portable portal positive possess possible potent potential pottery poultry poverty practical practice prairie precious precise predator prehistoric premium prepare preserve preset prestige prevent previous primal primary primitive
  prism pristine procedure proceed process produce product profession professor profit progress prohibit project prologue prominent prompt propel property prophecy prophet proportion prosper protein prototype provide province provoke prowl prune psychic psychedelic pulley pumpkin punish pupil purchase purge purify pursue
  pyramid quaint quarry quarter quartz quasar quench quirky quiver rabbit racket radial radiate radio radius raft ragged ramp rampage rampart rarity ration rattle ravage ravine razor realm rebuild receipt receive recent recipient recite reckless recover recruit rectangle rectangular reduce reef refined reflect
  reflective refresh refuge refugee regular reign relate relative release relief religion religious reluctant remedy remember remnant renaissance replica reptile republic request require research reserve residence resident resin resist resolve resource respect respond restaurant restore result retire retreat retrieve reusable revenge
  reverse review revive revolt revolution rhythm riddle rigged ringing riot ripe ripple ritual roam robot robotic robust rocket rodent romance rooster rotate rotor rowdy rubber rubble rucksack ruffle rumble runes runic rustic rustle ruthless saber sabotage sacrifice saddle safari saga sage samurai sanctuary sandal sandwich
  sandstone sapling sapphire satchel satin satellite saturate saturated scaffold scaly scorch scorched scorpion scraggly scribble scrub scruffy sculpt sculpture seafood seaside seasonal seating section secure sediment segment select selfish semi senate sensor sentinel sentry separate sequence serene serenity sermon session
  setting settle settler sever sewer shabby shackle shaft shaggy shaman shard shatter shears shed sheriff shield shimmer shingle shipwreck shiver shooter shopkeeper shoreline shortcut shred shrub shrug shudder shuffle shutter shuttle sickle sickly sideways signature silhouette silicon silver simmer simulate sinister siren situation
  sizzle sketchy skewer skinny skull skyline skyscraper slaughter sled sledge sleet slender slick slime slimy slipper slit sloppy sloth sludge slug slumber sly smear smirk smock smog smolder smug snail snake snare snarl sneaky sneeze snore snout snug soaked society sofa soften solemn solitary solitude solution sonar sonnet
  soothe sorcerer sorcery source souvenir sovereign spacecraft spacious sparse spawn species specific specimen speck spectacle spectacular spectral spectrum sphere spherical spinach spindle spiny splendid splendor splinter spool spore spotted spout sprawl sprinkle sprout spruce squad squid squeeze squire stadium stagnant stallion stamina standard
  stapler starboard starlight startle starlit stash stationary status steamy stealth stealthy steed steeple stellar stench stencil stereo sterile steward stew stimulus stitch stomach stomp stoop storage straight strait strand strategy streak strength stricken string stroke stroll structure struggle stub stubborn sturdy sublime submarine
  submerge submerged substance suburb subway succeed success suction suggest suitcase sulk sullen summit summon sundae sundown sunken sunlight sunlit superb superior surgeon surgery surplus surreal surrender surround survey survival survive suspend suspicious sustain swallow swarm sweep swivel swollen swoop sword swordplay syllable symmetrical
  symmetry sympathy symphony symptom syringe syrup tackle tactic tactical talisman tango tangle tangled tapestry tarnish tarnished tarot tattered tattoo tavern teacup teacher teapot technical technique technology tedious telegraph telephone television temperature temporary temptation tendril tentacle terrace terrible territory textile thatch
  thatched theatre theatrical theory therapy thicket thorny thorough thrash thrive thrust thunderstorm thyme ticket tickle tilt timeless tincture tinker tinsel titan titanic toffee toilet tomato topaz topic torment tornado torso tortoise torture totem toxin tractor tradition traditional traffic tragedy tragic trailer traitor tranquil transfer
  transform transit translate translucent transmit transparent transport traverse treacherous treason treasure treaty trek tremble trench triangle triangular tribute trident trigger triple triumph trophy tropic tropical truce truffle trumpet tuft tundra turbine turbo turbulent turf turmoil turret turtle tusk tutor twilight twinkle twisted tyrant
  unusual uphill upright upside urchin urgent urn utensil utility utopia vacant vacation vacuum vagrant valiant valuable valve vanish vanity vapour variety varnish vegan vegetable vegetation vengeance venture venue verdant verdict vermin versus vertical veteran vibrant vicious victim victor victory vigilant vigor viking vine violence violent virtual virtue
  viscous visible vision visual vivacious vocal volatile volcanic volley volume voluptuous vortex vulture walnut warden wardrobe warfare warlock wasp waterfall waterfront watery weathered wedge wheelhouse whimsical whisker wicker wield wiggle wilderness wildlife wildfire wilted windmill windshield wisdom wither withered wizardry wobbly wrapper wreath
  wrench wrestle wrinkle wrinkled wyvern yacht yearn yeast yogurt yonder youthful zealous zenith zigzag zodiac zombie zoom
  aluminium aeon aether archaeology calibre centre cheque chequered daemon doughnut draught faerie fibre gypsy kerb licence liquorice litre lustre meagre metre mitre mould mouldy moustache nitre plough practise programme pyjamas sabre
  saltpetre sceptre sombre spectre storey sulphur tyre waggon whiskey whisky woollen yoghurt`)

/** Nouns in -o that take -es. Others take a plain -s. */
const O_PLURALS = new Set(['echo', 'hero', 'potato', 'tomato', 'torpedo'])

interface Entry {
  /** how many subjects use the word; 0 for a word that no subject uses */
  count: number
  lemma: string
  /** spelling with common sound-alikes merged */
  sound: string
  /** set of letters, one bit each */
  letters: number
}

interface Lexicon {
  entries: Map<string, Entry>
  pairs: Set<string>
}

const bases = (word: string) => [word.replace(/ies$/, 'y'), word.replace(/es$/, ''), word.replace(/s$/, '')].filter((base) => base !== word && base.length > 2)

function plural(word: string) {
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`
  // A hard -ch takes a plain -s: monarchs, stomachs, mechs.
  if (/(?:(?:mon|tri|olig)ar|ma|me|te|lo)ch$/.test(word)) return `${word}s`
  return O_PLURALS.has(word) || /(?:s|x|z|ch|sh)$/.test(word) ? `${word}es` : `${word}s`
}

const sound = (word: string) => word.replace(/ph/g, 'f').replace(/ck/g, 'k')

function letterSet(word: string) {
  let bits = 0
  for (let i = 0; i < word.length; i++) bits |= 1 << (word.charCodeAt(i) - 97)
  return bits
}

function size(bits: number) {
  let n = 0
  for (let rest = bits; rest; rest &= rest - 1) n++
  return n
}

let lexicon: Lexicon | undefined

/** Built on the first unfamiliar query, not while the page loads. */
function loadLexicon(): Lexicon {
  if (lexicon) return lexicon
  const counts = new Map<string, number>()
  const pairs = new Set<string>()
  for (const subject of Object.keys(subjectNames)) {
    const words = subject
      .toLowerCase()
      .replace(/'s\b/g, '')
      .split(/[^a-z]+/)
      .filter(Boolean)
    for (const word of new Set(words)) counts.set(word, (counts.get(word) ?? 0) + 1)
    for (let i = 1; i < words.length; i++) pairs.add(`${words[i - 1]} ${words[i]}`)
  }
  for (const color of COLORS) counts.set(color, Math.max(2, counts.get(color) ?? 0))

  const entries = new Map<string, Entry>()
  const add = (word: string, count: number, lemma: string) => entries.set(word, { count, lemma, sound: sound(word), letters: letterSet(word) })
  for (const [word, count] of counts) {
    const lemma = bases(word).find((base) => counts.has(base)) ?? word
    add(word, lemma === word ? count : count + counts.get(lemma)!, lemma)
  }
  for (const [word, count] of counts) {
    const many = plural(word)
    if (word.length > 2 && !word.endsWith('s') && !COLORS.has(word) && !entries.has(many)) add(many, count, word)
  }
  for (const word of COMMON) if (!entries.has(word)) add(word, 0, word)
  lexicon = { entries, pairs }
  return lexicon
}

const SUFFIXES: [string, number][] = [
  ['ing', 3],
  ['ed', 3],
  ['er', 4],
  ['ers', 4],
  ['est', 4],
  ['y', 4],
  ['ly', 4],
  ['ish', 4],
  ['less', 4],
  ['ful', 4],
  ['ness', 4],
  ['like', 3],
  ['ous', 4],
  ['al', 4],
  ['ic', 4],
  ['ive', 4],
  ['able', 4],
  ['ment', 4],
  ['ity', 4],
  ['ship', 4],
  ['hood', 4],
  ['ism', 4],
  ['ist', 4],
  ['ian', 4],
  ['ward', 4],
  ['wards', 4],
  ['some', 4],
  ['ize', 4],
  ['ized', 4],
  ['ation', 4],
]

const PREFIX = /^(?:un|re|over|under|out|fore|mis|dis|non|semi|super|ultra|mega|anti|inter|sub)(?=[a-z]{4})/

function isDerived(word: string, { entries }: Lexicon) {
  if (entries.has(word) || STOP_WORDS.has(word) || bases(word).some((base) => entries.has(base))) return true
  // crazier, craziest, crazily, craziness
  const root = word.match(/^(.{3,})i(?:er|est|ly|ness)$/)?.[1]
  if (root && (entries.has(`${root}y`) || (root.length > 3 && entries.has(root)))) return true
  if (/[st]ion$/.test(word) && (entries.has(word.slice(0, -3)) || entries.has(`${word.slice(0, -3)}e`))) return true
  return SUFFIXES.some(([suffix, shortest]) => {
    if (!word.endsWith(suffix)) return false
    const stem = word.slice(0, -suffix.length)
    if (stem.length < 3) return false
    if ((stem.length >= shortest && entries.has(stem)) || entries.has(`${stem}e`)) return true
    return stem.length > 3 && stem.at(-1) === stem.at(-2) && entries.has(stem.slice(0, -1))
  })
}

/** Regular British spellings in their American form: armour, jewellery, crystallised, catalogue. */
const american = (word: string) =>
  word
    .replace(/([aeiou][a-z]*[^aeiou])our(?=(?:s|ed|er|ers|ing|y|ful|less|able)?$)/, '$1or')
    .replace(/llery$/, 'lry')
    .replace(/ll(?=(?:ed|er|ers|ing)$)/, 'l')
    .replace(/is(?=(?:e|ed|es|er|ing)$)/, 'iz')
    .replace(/ogue(?=s?$)/, 'og')

/** Whether a word is valid as it stands, also when only its parts or its American form are listed. */
function isKnown(word: string, lexicon: Lexicon) {
  if (isDerived(word, lexicon)) return true
  const local = american(word)
  if (local !== word && isDerived(local, lexicon)) return true
  const rest = word.replace(PREFIX, '')
  return rest !== word && isDerived(rest, lexicon)
}

/** Closed compounds of two longer words, such as "stonework". Shorter parts turn up in typos by chance. */
function isCompound(word: string, { entries }: Lexicon) {
  for (let i = 4; i <= word.length - 4; i++) if (entries.has(word.slice(0, i)) && entries.has(word.slice(i))) return true
  return false
}

// ---- weighted edit distance -----------------------------------------------------

const SWAP = 0.6
const DOUBLED = 0.5
const GAP = 0.9
const LIKELY = 0.9
const UNLIKELY = 1.2
/** People rarely miss the first letter, so an edit there needs more evidence. */
const FIRST = 0.5
const FIRST_SWAP = 0.3

/** Letters that are easily exchanged: neighbours on the keyboard, vowels and sound-alikes. */
const LIKELY_PAIRS = (() => {
  const pairs = new Set<string>()
  const add = (a: string, b: string) => pairs.add(a + b).add(b + a)
  const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
  rows.forEach((row, r) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i + 1]) add(row[i], row[i + 1])
      for (const below of [rows[r + 1]?.[i], rows[r + 1]?.[i - 1]]) if (below) add(row[i], below)
    }
  })
  for (const a of 'aeiou') for (const b of 'aeiou') if (a < b) add(a, b)
  for (const [a, b] of ['iy', 'ck', 'cs', 'sz']) add(a, b)
  return pairs
})()

const gap = (word: string, i: number) => (i > 0 && word[i] === word[i - 1] ? DOUBLED : GAP + (i ? 0 : FIRST))

/** Cost of turning one spelling into the other, or Infinity as soon as it must exceed the limit. */
function editCost(typed: string, word: string, limit: number): number {
  if (Math.abs(typed.length - word.length) * DOUBLED > limit) return Infinity
  let before: number[] = []
  let above = [0]
  for (let j = 1; j <= word.length; j++) above[j] = above[j - 1] + gap(word, j - 1)
  let lowest = 0
  for (let i = 1; i <= typed.length; i++) {
    const a = typed[i - 1]
    const skip = gap(typed, i - 1)
    const row = [above[0] + skip]
    let low = row[0]
    for (let j = 1; j <= word.length; j++) {
      const b = word[j - 1]
      const change = a === b ? 0 : (LIKELY_PAIRS.has(a + b) ? LIKELY : UNLIKELY) + (i === 1 && j === 1 ? FIRST : 0)
      let cost = Math.min(above[j - 1] + change, above[j] + skip, row[j - 1] + gap(word, j - 1))
      if (i > 1 && j > 1 && a !== b && a === word[j - 2] && typed[i - 2] === b) {
        cost = Math.min(cost, before[j - 2] + SWAP + (i === 2 && j === 2 ? FIRST_SWAP : 0))
      }
      row[j] = cost
      low = Math.min(low, cost)
    }
    // A swap reaches back two rows, so both have to be out of range.
    if (low > limit && lowest > limit) return Infinity
    lowest = low
    before = above
    above = row
  }
  return above[word.length] <= limit ? above[word.length] : Infinity
}

interface Candidate {
  word: string
  cost: number
  lemma: string
  count: number
}

/** All letters present but out of order is much stronger evidence than the number of swaps suggests. */
const SCRAMBLED = 0.6
const LOST_INITIAL = 1.2

const sorted = (word: string) => [...word].sort().join('')

/** Every word within reach of a typo, best first. */
function candidates(typed: string, { entries }: Lexicon): Candidate[] {
  const reach = typed.length < 5 ? 0.95 : typed.length < 7 ? 1.7 : typed.length < 9 ? 2.3 : 2.85
  const spoken = sound(typed)
  const letters = letterSet(typed)
  const order = sorted(typed)
  const found: Candidate[] = []
  for (const [word, entry] of entries) {
    if (word.length < 3 || Math.abs(word.length - typed.length) > 3) continue
    let cost = Infinity
    // Each letter that only one side has costs at least one full edit, which rules out most words cheaply.
    if (GAP * Math.max(size(letters & ~entry.letters), size(entry.letters & ~letters)) <= reach) {
      if (letters === entry.letters && word.length === typed.length && word[0] === typed[0] && sorted(word) === order) {
        cost = Math.max(SWAP, editCost(typed, word, reach / SCRAMBLED) * SCRAMBLED)
      } else {
        cost = editCost(typed, word, reach)
        if (typed.length > 5 && word.length === typed.length + 1 && word.endsWith(typed)) cost = Math.min(cost, LOST_INITIAL)
      }
    }
    if (spoken !== typed || entry.sound !== word) cost = Math.min(cost, Math.max(DOUBLED, editCost(spoken, entry.sound, reach)))
    if (cost <= reach) found.push({ word, cost, lemma: entry.lemma, count: entry.count })
  }
  return found.sort((a, b) => a.cost - b.cost || a.word.length - b.word.length)
}

const sameStart = (typed: string, word: string) => typed[0] === word[0] || (typed[0] === word[1] && typed[1] === word[0])

/** How far a typo may be from a word. Longer words carry more evidence; a different initial carries less. */
function tolerance(typed: string, word: string) {
  if (typed.length < 5) return 0.6
  const longest = Math.max(typed.length, word.length)
  if (longest < 7) return 0.95
  if (sameStart(typed, word)) return longest < 9 ? 1.45 : 1.85
  return longest < 9 ? 1.25 : 1.45
}

/** The clearly closest word, or undefined when nothing is close or several are. */
function closest(typed: string, ranked: Candidate[]): string | undefined {
  // A word that a single subject uses is weak evidence for a short, vague typo.
  const found = typed.length < 6 ? ranked.filter(({ count, cost }) => count !== 1 || cost <= SWAP) : ranked
  const best = found[0]
  if (!best) return undefined
  const alone = (margin: number) => found.every(({ lemma, cost }) => lemma === best.lemma || cost > best.cost + margin)
  if (best.cost <= tolerance(typed, best.word)) return alone(typed.length < 5 || best.cost > 1 ? 0.35 : 0.25) ? best.word : undefined
  // Two or three slips in a long word are fine as long as nothing else comes near.
  const stretch = typed.length > 8 && best.word.length > 9 ? 2.4 : typed.length > 6 && best.word.length > 7 ? 1.85 : 0
  return best.cost <= stretch && sameStart(typed, best.word) && alone(0.45) ? best.word : undefined
}

/** The candidate that forms a known phrase with a neighbour, when only one word does so this closely. */
function fitting(typed: string, ranked: Candidate[], before: string[], after: string[], { pairs }: Lexicon): string | undefined {
  const extra = typed.length < 5 ? 0.35 : 0.3
  const fits = ranked.filter(
    ({ word, cost, count }) =>
      count > 0 &&
      cost <= tolerance(typed, word) + extra &&
      sameStart(typed, word) &&
      (before.some((other) => pairs.has(`${other} ${word}`)) || after.some((other) => pairs.has(`${word} ${other}`))),
  )
  const best = fits[0]
  return best && fits.every(({ lemma, cost }) => lemma === best.lemma || cost > best.cost + 0.25) ? best.word : undefined
}

/** `potatos` and `witchs`: the noun is certain and only its plural is misspelled. */
function regularPlural(word: string, { entries }: Lexicon): string | undefined {
  if (!word.endsWith('s') || word.endsWith('ss') || entries.has(word)) return undefined
  const noun = word.slice(0, -1)
  const many = plural(noun)
  return many !== word && !noun.endsWith('s') && entries.get(noun)?.count ? many : undefined
}

/** `dragooon`: no English word repeats a letter three times. */
function withoutRuns(word: string, { entries }: Lexicon): string {
  const twice = word.replace(/([a-z])\1{2,}/g, '$1$1')
  if (twice === word || entries.has(twice)) return twice
  const once = word.replace(/([a-z])\1{2,}/g, '$1')
  return entries.has(once) ? once : twice
}

// ---- spacing --------------------------------------------------------------------

/** `treasurechest` as `treasure chest`, when exactly one split is a phrase of the subject list. */
function separate(word: string, { pairs }: Lexicon): string | undefined {
  const found: string[] = []
  for (let i = 3; i <= word.length - 3; i++) {
    const head = word.slice(0, i)
    const tail = word.slice(i)
    if ([tail, ...bases(tail)].some((form) => pairs.has(`${head} ${form}`))) found.push(`${head} ${tail}`)
  }
  return found.length === 1 ? found[0] : undefined
}

/** `mush room` as `mushroom`, unless the two words also make sense apart. */
function join(a: string, b: string, lexicon: Lexicon): string | undefined {
  const whole = a + b
  if (!lexicon.entries.get(whole)?.count || lexicon.pairs.has(`${a} ${b}`)) return undefined
  if (isKnown(a, lexicon) && isKnown(b, lexicon)) {
    if (a.length < 3 || b.length < 3 || STOP_WORDS.has(a) || STOP_WORDS.has(b) || COLORS.has(a)) return undefined
    return whole
  }
  return whole.length > 5 ? whole : undefined
}

function alias(word: string, { entries }: Lexicon): string | undefined {
  if (entries.get(word)?.count) return undefined
  const single = ALIASES.get(word)
  if (single) return entries.get(single)?.count ? single : undefined
  const many = word.endsWith('s') ? ALIASES.get(word.slice(0, -1)) : undefined
  return many && entries.get(many)?.count ? plural(many) : undefined
}

// ---- queries --------------------------------------------------------------------

function correct(text: string): string | undefined {
  // Other scripts, accents, addresses and identifiers are not English prose.
  if (!text || text.length > MAX_TEXT || HEX.test(text) || /[^\x20-\x7e]|[@\\/_<>{}=]|[a-z][A-Z]|\w\.\w/.test(text)) return undefined
  const words = [...text.matchAll(/[a-z0-9]+/gi)].map((match) => ({
    raw: match[0],
    word: match[0].toLowerCase(),
    start: match.index,
    end: match.index + match[0].length,
  }))
  if (!words.length || words.length > MAX_WORDS) return undefined

  const lexicon = loadLexicon()
  const shouting = text === text.toUpperCase()
  const capital = (i: number) => !shouting && /^[A-Z]/.test(words[i]?.raw ?? '')
  // A capital starts a sentence, or a name when it is elsewhere or followed by another one.
  const fixed = (i: number) =>
    /\d/.test(words[i].raw) || words[i].word.length > MAX_WORD || (capital(i) && (i > 0 || capital(1))) || text[words[i].start - 1] === "'"

  let output = ''
  let end = 0
  let changed = false
  let understood = 0
  let unknown = 0
  let previous: string | undefined
  const write = (first: number, last: number, value: string) => {
    output += text.slice(end, words[first].start) + value
    end = words[last].end
    previous = value.split(' ').at(-1)
  }

  const ranks = new Map<string, Candidate[]>()
  const rank = (word: string) => {
    let found = ranks.get(word)
    if (!found) {
      found = candidates(word, lexicon)
      ranks.set(word, found)
    }
    return found
  }
  /** What a neighbour may stand for; it can be misspelled as well. */
  const readings = (word: string | undefined): string[] => {
    if (!word || STOP_WORDS.has(word) || /[^a-z]/.test(word) || word.length > MAX_WORD) return []
    if (word.length < 4 || isKnown(word, lexicon)) return [word, ...bases(word), plural(word)]
    return rank(word)
      .filter((other) => other.count > 0 && other.cost <= tolerance(word, other.word))
      .map((other) => other.word)
  }

  for (let i = 0; i < words.length; i++) {
    const { raw, word } = words[i]
    if (fixed(i)) {
      write(i, i, raw)
      continue
    }
    const following = words[i + 1]
    if (following && !fixed(i + 1) && /^(?:\s+|-)$/.test(text.slice(words[i].end, following.start))) {
      const joined = join(word, following.word, lexicon)
      if (joined) {
        write(i, i + 1, joined)
        changed = true
        understood++
        i++
        continue
      }
    }
    let replacement = alias(word, lexicon) ?? regularPlural(word, lexicon)
    if (!replacement && word.length > 3 && !isKnown(word, lexicon)) {
      const plain = withoutRuns(word, lexicon)
      replacement = plain !== word && isKnown(plain, lexicon) ? plain : separate(plain, lexicon)
      if (!replacement && isCompound(word, lexicon)) {
        understood++
        write(i, i, raw)
        continue
      }
      if (!replacement) {
        const ranked = rank(plain)
        replacement = closest(plain, ranked) ?? fitting(plain, ranked, readings(previous), following && !fixed(i + 1) ? readings(following.word) : [], lexicon)
      }
      if (!replacement) unknown++
      // Close to an everyday word that no subject uses: understood, but not ours to rewrite.
      else if (lexicon.entries.get(replacement)?.count === 0) replacement = undefined
    } else if (word.length > 2 && !STOP_WORDS.has(word)) {
      understood++
    }
    if (replacement) {
      changed = true
      understood++
    }
    write(i, i, replacement ?? raw)
  }
  // Mostly unfamiliar text is more likely another language than a series of typos.
  if (!changed || (unknown && unknown >= understood)) return undefined
  return output + text.slice(end)
}

let last: { text: string; result: string | undefined } | undefined

/** The corrected query, or undefined when there is nothing that clearly needs correcting. */
export function correctEnglish(text: string): string | undefined {
  const source = text.trim()
  if (last?.text !== source) last = { text: source, result: correct(source) }
  return last.result
}
