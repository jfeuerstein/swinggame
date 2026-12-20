// Who the orders are for.  Every order carries a short note from its customer (by the kind of package), and now and
// then the customer is one of a district's regulars: two a district, each with a four-beat story told one order at
// a time across shifts (what Halcyon is doing to their block, and, once the district is freed, what changed).  The
// fourth beat waits until the district is free.  How far each regular has got is kept in save.data.regulars.
// No imports, so the unit test loads it in plain node.

export const NOTES = {
  parcel: ['Leave it with the doorman.', 'Buzzer’s broken: knock twice.', 'Not fragile. Precious, though.'],
  hot: ['Extra napkins, please.', 'Hot, please. I’ve had cold from the drones all week.'],
  fragile: ['Grandma’s vase. No pressure.', 'Glass. Please. Please.'],
  coffee: ['Six oat lattes for the eleven o’clock.', 'The meeting starts when the coffee does.'],
  express: ['Sign here, sign there, sign yesterday.', 'The court office shuts at five.'],
  balloons: ['It’s a surprise party, so be quiet about it.', 'Forty balloons for a fortieth.'],
  bulky: ['It’s a bookcase. Some assembly required.', 'Mind the stairs. There are a lot of stairs.'],
  tickets: ['Curtain’s at eight. It’s ten to.', 'Front row, if they get here before the overture.'],
  canvas: ['Still wet. Do not, under any circumstances, spin.', 'The artist is watching from the window.'],
  pizza: ['Keep it moving, keep it hot.', 'Extra basil. Extra speed.'],
  bid: ['Sealed. It never touches the street.', 'Board meeting in twenty. No pressure.'],
  bouquet: ['Anniversary. A big one. Fly low.', 'For the window box upstairs.'],
  cat: ['His name is Mr Biscuits. He is not a fan of flying.', 'Gentle landings. He bites.'],
};

export const REGULARS = {
  dolores: {
    district: 'midtown',
    name: 'Dolores Vance',
    where: '31st floor',
    beats: [
      'Halcyon’s drone left my script on the wrong balcony. Again. Let’s see what you can do.',
      'On time and in one piece. Forty years I called cues: you’d have made a good cue.',
      'They’ve doubled the priority fee on this block. I’m told you’re the only one not charging it.',
      'The marquees are lit in their own colours again. Opening night’s on me, courier.',
    ],
  },
  benny: {
    district: 'midtown',
    name: 'Benny',
    where: 'the deli counter',
    beats: [
      'Halcyon says my rye is non-standard cargo. You don’t mind rye, do ya?',
      'Customer upstairs says you beat the drone. Customer upstairs is never happy.',
      'Got a drone hovering at the window all day. Scares off the pigeons. I liked the pigeons.',
      'No more drone at the window. Pigeons are back. Sandwich is free, don’t argue.',
    ],
  },
  mara: {
    district: 'chelsea',
    name: 'Mara Lind',
    where: 'the gallery',
    beats: [
      'This print is worth more than the drone that dropped the last one. Please don’t drop it.',
      'You flew it like it was yours. Halcyon flies everything like it’s insured.',
      'They want galleries on a scheduled window. Art doesn’t keep windows.',
      'The walls out there print in colour again. Come to the opening. Bring the line.',
    ],
  },
  theo: {
    district: 'chelsea',
    name: 'Theo',
    where: 'the rail-line garden',
    beats: [
      'Seeds, not cargo. They’re alive. The drones don’t get that part.',
      'Half the beds came up. The half you carried.',
      'A drone parked on my bench to recharge. My bench.',
      'Bench is mine again. Sit a while next time you’re passing over.',
    ],
  },
  rocco: {
    district: 'downtown',
    name: 'Rocco',
    where: 'the slice counter',
    beats: [
      'Pizza goes out hot or it doesn’t go out. The drone keeps sending it out cold.',
      'Hot at the door. You know how many years I waited for hot at the door?',
      'Halcyon wants a cut of every delivery on this street. I make pizza, not cuts.',
      'The street’s ours again. You eat here free. Forever. Don’t make it weird.',
    ],
  },
  juno: {
    district: 'downtown',
    name: 'Juno Reyes',
    where: 'the zine shop',
    beats: [
      'Photocopied, stapled, still warm from the toner. Get it there before it’s unauthorised content.',
      'The shop sold out. Halcyon’s feed buried it. You didn’t.',
      'They’re scanning flyers off the lampposts now. Scanning! Flyers!',
      'Every lamppost on the block is papered. Issue twelve has you on the cover.',
    ],
  },
  ashby: {
    district: 'fidi',
    name: 'Mr Ashby',
    where: 'junior clerk',
    beats: [
      'Sealed. Don’t let it touch the street: the partners will know. They always know.',
      'The partners said nothing. Down here, that is the highest praise there is.',
      'Halcyon audits our couriers now. Your file says unexplained velocity.',
      'The tickers run in ink again. I’ve been promoted to slightly less junior clerk.',
    ],
  },
  gloria: {
    district: 'fidi',
    name: 'Gloria',
    where: 'the shoeshine stand',
    beats: [
      'Forty years on this corner. The drones don’t tip and they don’t talk.',
      'You talk. You’re late, but you talk. Not late today, mind.',
      'They put a landing pad where my stand was. I moved. I don’t like moving.',
      'Pad’s gone. Stand’s back. First shine’s free: look at those shoes.',
    ],
  },
  adeyemi: {
    district: 'uptown',
    name: 'Mrs Adeyemi',
    where: 'the blue door',
    beats: [
      'Flowers for my sister. Halcyon flew the last ones so high they arrived as stems.',
      'Petals and all! She cried. Good crying.',
      'They fly the drones over the park at dawn now. The birds have gone quiet.',
      'The birds are back over the park. My sister says come for tea.',
    ],
  },
  kofi: {
    district: 'uptown',
    name: 'Kofi',
    where: 'the dog walker',
    beats: [
      'Six dogs, one leash budget. I need the spare harness across the park before noon.',
      'It got there before the dogs noticed. That’s a record.',
      'Drones dropping pet-safe leaflets on the lawn. The dogs ate the leaflets.',
      'No more leaflets. The dogs miss them a little. I don’t.',
    ],
  },
  bev: {
    district: 'harlem',
    name: 'Aunt Bev',
    where: 'the third-floor walk-up',
    beats: [
      'This cat is going to the vet. This cat does not want to go to the vet. Go gentle.',
      'Not a scratch on either of you. The cat’s still mad, but that’s the cat.',
      'Halcyon’s new policy says no cats. Halcyon can explain that to the cat.',
      'The Heights belong to the Heights again. The cat’s forgiven you. Not me, the cat.',
    ],
  },
  wills: {
    district: 'harlem',
    name: 'Wills',
    where: 'the record shop',
    beats: [
      'Original pressing. If it warps, I warp. The drones fly it like a frisbee.',
      'Flat as the day it was pressed. You’ve got hands.',
      'They want to digitise my inventory. My inventory is vinyl.',
      'Block party Saturday. You’re on the list. You’re the whole list.',
    ],
  },
};

/** A customer's note for an order of `type`. */
export function noteFor(type, rnd) {
  const list = NOTES[type] || NOTES.parcel;
  return list[Math.floor(rnd() * list.length) % list.length];
}

/**
 * Maybe a regular for an order in `district`: a district's regulars with beats still to tell (the last one only once
 * `freed`), about one order in four.  `got` is save.data.regulars (id -> beats told); `busy` lists regulars who
 * already have an order out.  Returns { id, name, where, beat, line, last } or null.
 */
export function pickRegular(district, got, freed, rnd, busy = [], chance = 0.25) {
  if (rnd() >= chance) return null;
  const open = Object.entries(REGULARS).filter(([id, r]) => {
    const n = got[id] || 0;
    return r.district === district && !busy.includes(id) && n < r.beats.length && (n < r.beats.length - 1 || freed);
  });
  if (!open.length) return null;
  const [id, r] = open[Math.floor(rnd() * open.length) % open.length];
  const beat = got[id] || 0;
  return { id, name: r.name, where: r.where, beat, line: r.beats[beat], last: beat === r.beats.length - 1 };
}
