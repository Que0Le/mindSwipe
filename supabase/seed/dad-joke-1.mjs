#!/usr/bin/env node
// Public set "dad-joke-#1": 300 well-known dad jokes, posted by "superdadbod".
//
// Each joke is a REVEAL card (answer_type 'reveal', migration 0032): the
// setup is the question text, the punchline is the part's solution. There is
// nothing to answer and nothing to grade: the learner taps to reveal the
// punchline, then reacts (groan · lol · heard it).
//
//   node supabase/seed/dad-joke-1.mjs > dad-joke-1.sql
//
// prints SQL that is ADDITIVE and IDEMPOTENT: it does NOT touch School 1,
// tech-bro-#1 or anything else. It makes sure the public tenant (1) exists,
// (re)creates the one "superdadbod" account, deletes any earlier superdadbod
// content, saves the set through the app's own save_set(), and publishes it
// (visibility 'public', migration 0031) so it shows up in Explore. Re-run any
// time to replace the set with this file's version.
//
//   node supabase/seed/dad-joke-1.mjs | ssh dev1-u26 'docker exec -i supabase-db psql -U postgres -d postgres'

const TENANT = 1; // Public Network (frontend/src/auth.ts)
const POSTER = "superdadbod";
const UID = "DADB0D00-0000-0000-0000-000000000001".toLowerCase();
const EMAIL = "superdadbod@public.demo";
const PASSWORD = "demo1234";
const TITLE = "dad-joke-#1";
const TAGS = ["dad jokes", "puns", "humor", "groan"];

// [setup, punchline]. The setup is the card's text; the punchline is revealed on a tap.
const JOKES = [
  ["Why don't skeletons fight each other?", "They don't have the guts."],
  ["I'm reading a book about anti-gravity.", "It's impossible to put down."],
  ["Did you hear about the restaurant on the moon?", "Great food, no atmosphere."],
  ["What do you call a fake noodle?", "An impasta."],
  ["How do you organize a space party?", "You planet."],
  ["Why did the scarecrow win an award?", "Because he was outstanding in his field."],
  ["I used to hate facial hair, but then it grew on me.", "Now I can't shave it off my mind."],
  ["What do you call cheese that isn't yours?", "Nacho cheese."],
  ["Why can't you hear a pterodactyl go to the bathroom?", "Because the 'P' is silent."],
  ["I'm afraid for the calendar.", "Its days are numbered."],
  ["What do you call a fish with no eyes?", "A fsh."],
  ["Why did the bicycle fall over?", "It was two-tired."],
  ["What do you call a pile of cats?", "A meow-ntain."],
  ["How does a penguin build its house?", "Igloos it together."],
  ["Why don't eggs tell jokes?", "They'd crack each other up."],
  ["What's brown and sticky?", "A stick."],
  ["I only know 25 letters of the alphabet.", "I don't know y."],
  ["What did the ocean say to the beach?", "Nothing, it just waved."],
  ["Why do melons have weddings?", "Because they cantaloupe."],
  ["How do you make a tissue dance?", "You put a little boogie in it."],
  ["Why did the coffee file a police report?", "It got mugged."],
  ["What do you call a bear with no teeth?", "A gummy bear."],
  ["How do you make holy water?", "You boil the hell out of it."],
  ["Why did the math book look sad?", "It had too many problems."],
  ["What do you call a dinosaur that crashes his car?", "Tyrannosaurus wrecks."],
  ["I don't trust stairs.", "They're always up to something."],
  ["What do you call a belt made of watches?", "A waist of time."],
  ["Why can't your nose be 12 inches long?", "Because then it would be a foot."],
  ["What did one wall say to the other wall?", "I'll meet you at the corner."],
  ["Why did the golfer bring two pairs of pants?", "In case he got a hole in one."],
  ["How do you catch a squirrel?", "Climb a tree and act like a nut."],
  ["What do you call a cow with no legs?", "Ground beef."],
  ["Why don't scientists trust atoms?", "Because they make up everything."],
  ["What's orange and sounds like a parrot?", "A carrot."],
  ["Why did the tomato turn red?", "Because it saw the salad dressing."],
  ["What do you call a sleeping bull?", "A bulldozer."],
  ["Why can't a leopard hide?", "Because he's always spotted."],
  ["What do you call a man with no body and no nose?", "Nobody knows."],
  ["Why did the cookie go to the doctor?", "Because it felt crummy."],
  ["How do you fix a broken pizza?", "With tomato paste."],
  ["What do you call a boomerang that won't come back?", "A stick."],
  ["Why was the broom late?", "It over-swept."],
  ["What's a vampire's favorite fruit?", "A blood orange."],
  ["Why did the stadium get hot after the game?", "All the fans left."],
  ["What do you call an alligator in a vest?", "An investigator."],
  ["Why don't oysters donate to charity?", "Because they're shellfish."],
  ["What do you call a factory that makes okay products?", "A satisfactory."],
  ["How do trees get on the internet?", "They log in."],
  ["What's the best time to go to the dentist?", "Tooth-hurty."],
  ["Why did the picture go to jail?", "Because it was framed."],
  ["What did the grape do when it got stepped on?", "It let out a little wine."],
  ["Why do bees have sticky hair?", "Because they use honeycombs."],
  ["What do you call a dog that can do magic?", "A labracadabrador."],
  ["Why did the banana go to the doctor?", "It wasn't peeling well."],
  ["What do you call two monkeys that share an Amazon account?", "Prime mates."],
  ["Why did the gym close down?", "It just didn't work out."],
  ["What did the buffalo say to his son when he left?", "Bison."],
  ["What do you call a nervous javelin thrower?", "Shakespeare."],
  ["Why did the frog take the bus to work?", "His car got toad."],
  ["What do you call a fish wearing a bowtie?", "Sofishticated."],
  ["Why did the cookie cry?", "Because its mother was a wafer so long."],
  ["What's a skeleton's least favorite room?", "The living room."],
  ["Why don't programmers like nature?", "It has too many bugs."],
  ["What do you call a pony with a cough?", "A little horse."],
  ["How do you organize a hootenanny?", "You just wing it."],
  ["What did the janitor say when he jumped out of the closet?", "Supplies!"],
  ["Why did the computer go to the doctor?", "It had a virus."],
  ["What do you get when you cross a snowman and a vampire?", "Frostbite."],
  ["Why was the math teacher suspicious of the number four?", "Because it was 2 squared."],
  ["What do you call a train carrying bubblegum?", "A chew-chew train."],
  ["Why did the orange stop halfway up the hill?", "It ran out of juice."],
  ["What's a pirate's favorite letter?", "You'd think it's R, but it's the C."],
  ["Why did the chicken join a band?", "Because it had the drumsticks."],
  ["How does the moon cut his hair?", "Eclipse it."],
  ["Why did the student eat his homework?", "The teacher said it was a piece of cake."],
  ["What did the drummer name his twin daughters?", "Anna One, Anna Two."],
  ["Why can't you give Elsa a balloon?", "Because she will let it go."],
  ["What do you call a cow during an earthquake?", "A milkshake."],
  ["Why did the clock get in trouble at school?", "It tocked too much."],
  ["What's a computer's favorite snack?", "Microchips."],
  ["Why did the tomato blush?", "Because it saw the salad getting dressed."],
  ["What do you call a lazy kangaroo?", "A pouch potato."],
  ["Why was the baby strawberry crying?", "Because its parents were in a jam."],
  ["What did one plate say to the other plate?", "Dinner's on me."],
  ["Why did the house go to the doctor?", "It had window pains."],
  ["What do you call a snowman with a six-pack?", "An abdominal snowman."],
  ["Why don't ghosts like rain?", "It dampens their spirits."],
  ["What do you call a deer with no eyes?", "No idea."],
  ["What do you call a deer with no eyes and no legs?", "Still no idea."],
  ["Why did the invisible man turn down the job?", "He couldn't see himself doing it."],
  ["What's a tornado's favorite game?", "Twister."],
  ["Why did the music teacher need a ladder?", "To reach the high notes."],
  ["What do you call a fly without wings?", "A walk."],
  ["Why do cows wear bells?", "Because their horns don't work."],
  ["What do you call a sad coffee?", "A depresso."],
  ["Why did the yogurt go to the art show?", "Because it was cultured."],
  ["What do you call a pig that does karate?", "A pork chop."],
  ["Why did the bee get married?", "Because it found its honey."],
  ["What's a scarecrow's favorite fruit?", "Straw-berries."],
  ["Why did the photographer break up with the wall?", "It had too many flashes of anger."],
  ["What do you call an elephant that doesn't matter?", "An irrelephant."],
  ["Why did the lifeguard refuse to save the hippie?", "He was too far out, man."],
  ["What's a cat's favorite color?", "Purrple."],
  ["Why did the nurse need a red pen?", "In case she had to draw blood."],
  ["Why did the mushroom get invited to all the parties?", "Because he's a fungi."],
  ["What's a ghost's favorite dessert?", "I scream."],
  ["Why did the baker go to therapy?", "He kneaded it."],
  ["Why did the can crusher quit his job?", "It was soda-pressing."],
  ["What do you call a bagel that can fly?", "A plain bagel."],
  ["Why did the cheese refuse to leave the fridge?", "It was feeling a little bleu."],
  ["What's the difference between a hippo and a Zippo?", "One is really heavy, the other is a little lighter."],
  ["Why don't melons get married in secret?", "Because they cantaloupe."],
  ["What did the left eye say to the right eye?", "Between us, something smells."],
  ["Why did the kid cross the playground?", "To get to the other slide."],
  ["What do you call a cow that plays an instrument?", "A moo-sician."],
  ["Why did the belt get arrested?", "For holding up a pair of pants."],
  ["What do you call a fake stone in Ireland?", "A sham-rock."],
  ["Why did the computer keep sneezing?", "It had a virus going around."],
  ["What's a snake's favorite subject?", "Hiss-tory."],
  ["Why did the painting go to prison?", "It was framed, I tell you."],
  ["What do you call a droid that takes the long way around?", "R2 detour."],
  ["Why can't a bicycle stand on its own?", "It's two tired."],
  ["Why did the golf ball go to the hospital?", "It got a hole in one... too many."],
  ["What's a dog's favorite instrument?", "A trombone — he plays it with a bow-wow."],
  ["Why did the egg hide?", "It was a little chicken."],
  ["What do you call a sheep with no legs?", "A cloud."],
  ["Why was the broom running late?", "It overslept."],
  ["What's a vampire's favorite ship?", "A blood vessel."],
  ["Why did the ketchup blush?", "It saw the hamburger dressing."],
  ["What do you call an old snowman?", "Water."],
  ["Why did the teddy bear say no to dessert?", "Because it was stuffed."],
  ["What do you call a magician who loses his magic?", "Ian."],
  ["Why did the orange go to the gym?", "To get a little more juice."],
  ["What do you call a well-dressed lion?", "The mane attraction."],
  ["Why did the computer go to art school?", "To learn to draw its windows."],
  ["What's a frog's favorite drink?", "Croak-a-cola."],
  ["Why did the calendar join a gym?", "It wanted more dates."],
  ["What do you call a shoe made of a banana?", "A slipper."],
  ["Why did the grapefruit stop in the middle of the road?", "It ran out of juice."],
  ["What's the laziest part of a car?", "The wheels — they're always tired."],
  ["Why did the cabbage win the race?", "It was ahead."],
  ["What do you call a pencil with two erasers?", "Pointless."],
  ["Why did the chef get arrested?", "For beating the eggs."],
  ["What do you call a bee that can't make up its mind?", "A maybe."],
  ["Why did the lamp go to school?", "To get a little brighter."],
  ["What do you call a dog that meditates?", "Aware wolf."],
  ["Why did the tree go to the dentist?", "To get a root canal."],
  ["What's a ghost's favorite fruit?", "Boo-berries."],
  ["Why did the music note get detention?", "It wouldn't rest."],
  ["What do you call a cold dog?", "A chili dog."],
  ["Why did the soda go to school?", "To get a little fizz-ical education."],
  ["What do you call an ant who fights crime?", "A vigilANTe."],
  ["Why did the pancake feel flat?", "It had no plans to rise."],
  ["What do you call a cow with two legs?", "Lean beef."],
  ["Why did the carpenter break his teeth?", "He bit off more than he could chew."],
  ["What's a bee's favorite haircut?", "A buzz cut."],
  ["Why did the window go to the doctor?", "It had a pane in its side."],
  ["What do you call a dinosaur with an extensive vocabulary?", "A thesaurus."],
  ["Why did the bread go to therapy?", "It had a lot on its plate."],
  ["What do you call a train that sneezes?", "Achoo-choo train."],
  ["Why did the clock go to the principal's office?", "For tocking back."],
  ["What's a cloud's favorite drink?", "Thunder-ade."],
  ["Why did the apple stop in the middle of the road?", "It ran out of juice."],
  ["What do you call a rabbit with fleas?", "Bugs Bunny."],
  ["Why was the picture always calm?", "It had a lot of composure."],
  ["What do you call a cow that gives no milk?", "A milk dud."],
  ["Why did the scarecrow become a motivational speaker?", "He was outstanding in his field."],
  ["What's a shark's favorite sandwich?", "Peanut butter and jellyfish."],
  ["Why did the onion win an award?", "It made the whole room cry with emotion."],
  ["What do you call a bear caught in the rain?", "A drizzly bear."],
  ["Why did the computer get glasses?", "To improve its web-sight."],
  ["What do you call a cat that likes to bowl?", "An alley cat."],
  ["Why did the balloon go near the needle?", "It wanted to make a pop."],
  ["What's a plumber's least favorite vegetable?", "A leek."],
  ["Why did the broom get promoted?", "It swept the competition."],
  ["What do you call a dog on the beach in summer?", "A hot dog."],
  ["Why did the lemon go to the party alone?", "It couldn't find a date, so it went sour."],
  ["What do you call a line of rabbits hopping backwards?", "A receding hare-line."],
  ["Why did the stamp break up with the envelope?", "It felt stuck."],
  ["What do you call a boomerang made of paper?", "A note that comes back to haunt you."],
  ["Why did the bed go to the doctor?", "It had a spring problem."],
  ["What's a cow's favorite day?", "Moo-day."],
  ["Why did the sponge win the lottery?", "It was absorbent of good luck."],
  ["What do you call a pig that tells jokes?", "A ham."],
  ["Why did the toaster go to school?", "To get a little bread-ucation."],
  ["What's a mountain's favorite kind of candy?", "A summit of chocolate."],
  ["Why did the sock go to the party?", "It wanted to find its sole mate."],
  ["What do you call a fish that wears a crown?", "King salmon."],
  ["Why did the mailbox feel important?", "It had a lot of letters."],
  ["What do you call a dinosaur that is sleeping?", "A dino-snore."],
  ["Why did the tea get a ticket?", "It was steeping where it shouldn't."],
  ["What do you call a shoe with no laces?", "A loafer."],
  ["Why did the cereal win the race?", "It was a cereal champion."],
  ["What's a cat's favorite dessert?", "A mice cream cone."],
  ["Why did the door go to school?", "To learn how to be a-door-able."],
  ["What do you call a bull that tells jokes?", "Laughing stock."],
  ["Why did the light bulb fail its test?", "It wasn't very bright."],
  ["What do you call a dancing lawn tool?", "A rake and shake."],
  ["Why did the muffin go to the doctor?", "It was feeling crumby."],
  ["What's a snowman's favorite breakfast?", "Frosted flakes."],
  ["Why did the pen stop writing?", "It ran out of ideas."],
  ["What do you call a goat that paints?", "Vincent van Goat."],
  ["Why did the volcano break up with the mountain?", "It needed space to let off steam."],
  ["What do you call a happy mushroom?", "A fun guy."],
  ["Why did the ladder get a timeout?", "It was always stepping up."],
  ["What's a dog's favorite city?", "New Yorkie."],
  ["Why did the cucumber call 911?", "It was in a pickle."],
  ["What do you call a bear with no ears?", "A 'b'."],
  ["Why did the roof go to the party?", "It was on top of things."],
  ["What's a chicken's favorite vegetable?", "Eggplant."],
  ["Why did the piano go to jail?", "Because it had too many keys to the city."],
  ["What do you call a knight who is afraid to fight?", "Sir Render."],
  ["Why did the basketball player sit on the sideline and draw?", "He learned how to draw fouls."],
  ["What do you call a cow spying on another cow?", "A steak out."],
  ["Why did the tree get in trouble?", "It was being knotty."],
  ["What's a spider's favorite website?", "Anything with a good web design."],
  ["Why did the hamburger go to the gym?", "To get better buns."],
  ["What do you call a fish that needs help with its vocals?", "Auto-tuna."],
  ["Why did the moon skip dinner?", "It was already full."],
  ["What do you call a cow that just gave birth?", "De-calf-inated."],
  ["Why did the gardener plant light bulbs?", "He wanted a power plant."],
  ["What's a cat's favorite magazine?", "Good Mousekeeping."],
  ["Why did the bread win an award?", "It was on a roll."],
  ["What do you call an owl that does magic?", "Hoodini."],
  ["Why did the pencil go to the doctor?", "It had a sharp pain."],
  ["What do you call a happy cowboy?", "A jolly rancher."],
  ["Why did the computer squeak?", "Someone stepped on its mouse."],
  ["What's a rabbit's favorite dance style?", "Hip hop."],
  ["Why did the fisherman bring string to the bank?", "To tie up a loan."],
  ["What do you call a cow that can't moo?", "A quiet cow... I mean an a-moo-sing one."],
  ["Why did the salt and pepper go to counseling?", "They had a lot of seasoning to work through."],
  ["What do you call a dinosaur that is a loud sleeper?", "A Bronto-snorus."],
  ["Why did the tennis player bring a bucket?", "To hold his serves."],
  ["What's a vampire's favorite holiday?", "Fangsgiving."],
  ["Why did the dog sit in the shade?", "It didn't want to be a hot dog."],
  ["What do you call a cheese that is sad?", "Blue cheese."],
  ["Why did the sun go to school?", "To get a little brighter."],
  ["What do you call a pile of kittens?", "A meowntain of cuteness."],
  ["Why did the clock go on a diet?", "It had too much time on its hands."],
  ["What's a boat's favorite kind of music?", "Rock and row."],
  ["Why did the chef quit?", "He couldn't make enough dough."],
  ["What do you call a train full of toffee?", "A chew-chew train again."],
  ["Why did the shirt go to the doctor?", "It felt a button loose."],
  ["What's a cow's favorite subject?", "Cow-culus."],
  ["Why did the balloon call a therapist?", "It felt like it was about to pop."],
  ["What do you call a fancy fish?", "So-fish-ticated."],
  ["Why did the bread refuse to fight?", "It didn't want to get toasted."],
  ["What's a bird's favorite type of math?", "Owl-gebra."],
  ["Why did the river never finish its homework?", "It kept getting side-tracked."],
  ["What do you call a nosy pepper?", "Jalapeño business."],
  ["Why did the lamp break up with the switch?", "The relationship had its ups and downs."],
  ["What do you call a sad cup of coffee?", "A mournin' brew."],
  ["Why did the carpenter go to the bank?", "To get his money's wood... I mean worth."],
  ["What's a cat's least favorite tree?", "A dog-wood."],
  ["Why did the ghost go to the bar?", "For the boos."],
  ["What do you call an apple that plays the trumpet?", "A tooti fruity."],
  ["Why did the jogger go to the library?", "To keep up with the latest running."],
  ["What's a shoe's favorite kind of tea?", "Shoe-barb... I mean rhubarb."],
  ["Why did the computer get cold?", "It left its Windows open."],
  ["What do you call a happy jalapeño?", "A relish-ing moment."],
  ["Why did the broom get an award?", "It was sweeping the nation."],
  ["What's a snowman's favorite drink?", "Iced tea, of course."],
  ["Why did the tire go to school?", "To become well-rounded."],
  ["What do you call a dog that can tell time?", "A watchdog."],
  ["Why did the sandwich go to the therapist?", "It was feeling crumby and pressed."],
  ["What's a potato's favorite instrument?", "A mash-up of the piano."],
  ["Why did the cloud feel moody?", "It was under the weather."],
  ["What do you call a fish that fixes pianos?", "A piano tuna."],
  ["Why did the wall never get stressed?", "It always kept its composure."],
  ["What's a monster's favorite dessert?", "I-scream."],
  ["Why did the orange roll down the hill?", "It wanted to be well-rounded."],
  ["What do you call an angry pea?", "A grumpea."],
  ["Why did the chicken cross the playground?", "To get to the other slide."],
  ["What do you call a sheep that can karate chop?", "A lamb chop."],
  ["Why did the moon stay home?", "It was going through a phase."],
  ["What's a dog's favorite breakfast?", "Pooched eggs."],
  ["Why did the toast apologize?", "It felt like it had buttered someone the wrong way."],
  ["What do you call a cow at the North Pole?", "Lost."],
  ["Why did the computer go to the beach?", "To surf the web."],
  ["What's a plant's favorite soda?", "Root beer."],
  ["Why did the banker switch careers?", "He lost interest."],
  ["What do you call a cat that works at a hospital?", "A first-aid kit."],
  ["Why did the paper go to the gym?", "To get ripped."],
  ["What's a lemon's favorite drink?", "Lemon-ade, naturally."],
  ["Why did the thermometer go to school?", "To get a few more degrees."],
  ["What do you call a cow that tells stories?", "A bull-etin board."],
  ["Why did the bee stay in the hive?", "It was too buzzy to leave."],
  ["What's a cloud's least favorite day?", "A thunder-struck Monday."],
  ["Why did the baker stop making donuts?", "He got tired of the hole thing."],
  ["What do you call a dog that can do arithmetic?", "A cal-cu-lab-tor."],
  ["Why did the cabbage get a promotion?", "It had a good head on its shoulders."],
  ["What's a vampire's favorite dance?", "The Monster Mash."],
  ["Why did the shoe go to the party?", "It heard there would be a good sole crowd."],
  ["What do you call a spud that gives orders?", "A dictator... a dictate-tater."],
  ["Why did the window feel special?", "It had a great outlook on life."],
  ["What's a fish's favorite instrument?", "The bass."],
  ["Why did the egg go to the comedy club?", "To crack everyone up."],
  ["What do you call a line of men waiting for a haircut?", "A barber-queue."],
  ["Why did the math teacher plant seeds?", "To grow some square roots."],
  ["What's a snowman's favorite cereal?", "Frosted flakes, again and again."],
];

// --- content helpers ---------------------------------------------------------
// Each joke becomes a one-part reveal card.
const SET = JOKES.map(([setup, punchline]) => ({ text: setup, punchline }));

// --- SQL emission ------------------------------------------------------------
const out = [];
const sql = (s) => out.push(s);
const lit = (s) => (s == null ? "null" : `'${String(s).replace(/'/g, "''")}'`);
// "$" goes in as $ (jsonb decodes it), so maths like $j$ cannot end the quote.
const json = (v) => `$j$${JSON.stringify(v).replaceAll("$", "\\u0024")}$j$::jsonb`;
const asUser = (uid) =>
  sql(`select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true) \\g /dev/null`);

function partPayload(item) {
  // a reveal card: no key, no points; the punchline waits on the server
  return { prompt: "", answer_type: "reveal", points: 0, solution: item.punchline, choices: [], key: {} };
}

const payload = {
  tenant_id: TENANT,
  title: TITLE,
  subject: "Dad jokes",
  folder: "Dad jokes",
  description: "Three hundred groan-worthy dad jokes. Read the setup, tap to reveal the punchline, then groan. Not a quiz — just the eye-rolls.",
  tags: TAGS,
  questions: SET.map((item) => ({ text: item.text, topic: "Dad jokes", parts: [partPayload(item)] })),
};

sql(`-- Public set "${TITLE}" by ${POSTER}, generated by supabase/seed/dad-joke-1.mjs.
-- Additive and idempotent: safe to run on a database that already has other data.
\\set ON_ERROR_STOP on
begin;
set local client_min_messages = warning;
\\o /dev/null

-- The public tenant must exist (school1.mjs creates it; make sure here too).
insert into public.tenant (id, kind, name, slug) overriding system value
    values (${TENANT}, 'public', 'Public Network', 'public')
    on conflict (id) do nothing;
insert into public.tenant_config (tenant_id, plan, flags) values
    (${TENANT}, 'free', '{"ads": true, "advanced": false, "authoring": true, "provider_analytics": true, "monitoring_dashboard": false}')
    on conflict (tenant_id) do nothing;

-- Fresh start for superdadbod: removing the account cascades to its sets and
-- questions (owner_id ... on delete cascade) and its membership.
delete from auth.users where id = ${lit(UID)};

-- The superdadbod creator account (email + password), an author in the public
-- tenant so can_author() lets save_set() write.
insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data, is_anonymous,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
) values (
    '00000000-0000-0000-0000-000000000000', ${lit(UID)}, 'authenticated', 'authenticated', ${lit(EMAIL)},
    extensions.crypt('${PASSWORD}', extensions.gen_salt('bf', 6)), now(), now(), now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    '{}'::jsonb, false, '', '', '', '', '', '', '', ''
);
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
values (${lit(UID)}, ${lit(UID)}, jsonb_build_object('sub', ${lit(UID)}, 'email', ${lit(EMAIL)}, 'email_verified', true), 'email', now(), now());
insert into public.membership (user_id, tenant_id, role, display_name)
    values (${lit(UID)}, ${TENANT}, 'author', ${lit(POSTER)});
`);

sql("-- save the set as superdadbod, through the app's own save_set(), and publish it (Explore)");
asUser(UID);
sql(`select public.save_set(${json(payload)}) as set_id \\gset`);
sql(`update public.question_set set visibility = 'public', published_at = now() where id = :set_id;`);

sql(`
\\o
select 'dad-joke-#1: ' || (select count(*) from public.question q
                           join public.membership m on m.user_id = q.owner_id
                           where m.display_name = ${lit(POSTER)}) || ' jokes loaded as ' || ${lit(POSTER)} as loaded;
commit;`);

process.stdout.write(out.join("\n") + "\n");
process.stderr.write(`dad-joke-#1: ${SET.length} jokes, poster "${POSTER}", tenant ${TENANT}\n`);
