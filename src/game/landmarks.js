// Postcard collection: real Manhattan landmarks at their real coordinates.
// Swing close to one to "tag" it.  Completing a set grants a permanent perk.
export const SETS = {
  downtown: { name: 'Lower Manhattan', perk: '+8% tips', apply: (s, m) => { m.coinMult *= 1.08; } },
  village: { name: 'Village & Lower East Side', perk: '+6% sprint & wall-run speed', apply: (s) => { s.runSpeed *= 1.06; s.climbSpeed *= 1.06; } },
  chelsea: { name: 'Chelsea & Flatiron', perk: '+8% tether reach', apply: (s) => { s.tether *= 1.08; } },
  midtown: { name: 'Midtown', perk: '+10% Flow gain', apply: (s, m) => { m.flowGain *= 1.1; } },
  uptown: { name: 'Uptown', perk: '+15 max integrity', apply: (s) => { s.maxHp += 15; } },
  harlem: { name: 'Harlem & The Heights', perk: '+6% time on calls', apply: (s, m) => { m.timeMult *= 1.06; } },
  bridges: { name: 'The Bridges', perk: '+6% swing speed', apply: (s) => { s.swingSpeed *= 1.06; } },
};

const L = (id, name, lat, lon, set, fact) => ({ id, name, lat, lon, set, fact });
export const LANDMARKS = [
  L('owtc', 'One World Trade Center', 40.7130, -74.0132, 'downtown', 'Its spire tops out at a symbolic 1,776 feet — the tallest building in the Western Hemisphere.'),
  L('oculus', 'Oculus', 40.7114, -74.0113, 'downtown', 'Santiago Calatrava designed the transit hub to evoke a bird being released from a child\'s hands.'),
  L('woolworth', 'Woolworth Building', 40.7123, -74.0081, 'downtown', 'Nicknamed the "Cathedral of Commerce", it was the world\'s tallest building from 1913 to 1930.'),
  L('nyse', 'New York Stock Exchange', 40.7069, -74.0112, 'downtown', 'Traders have met on this stretch of Wall Street since the Buttonwood Agreement of 1792.'),
  L('fedhall', 'Federal Hall', 40.7073, -74.0102, 'downtown', 'George Washington took the first presidential oath of office on this site in 1789.'),
  L('trinity', 'Trinity Church', 40.7081, -74.0121, 'downtown', 'Its 281-foot spire made it the tallest building in the United States until 1869.'),
  L('40wall', '40 Wall Street', 40.7070, -74.0097, 'downtown', 'Briefly the world\'s tallest in 1930 — until the Chrysler Building raised a secret spire.'),
  L('70pine', '70 Pine Street', 40.7066, -74.0077, 'downtown', 'An Art Deco tower of 1932 whose lobby once held double-decker elevators.'),
  L('gehry', '8 Spruce Street', 40.7109, -74.0056, 'downtown', 'Frank Gehry wrapped this tower in 10,500 rippling stainless-steel panels.'),
  L('cityhall', 'City Hall', 40.7128, -74.0060, 'downtown', 'Finished in 1812, it is the oldest city hall in the country still used for its original purpose.'),
  L('municipal', 'Manhattan Municipal Building', 40.7130, -74.0038, 'downtown', 'One of the largest government office buildings in the world, crowned by the gilded statue Civic Fame.'),
  L('clinton', 'Castle Clinton', 40.7035, -74.0168, 'downtown', 'Before Ellis Island opened, more than 8 million immigrants were processed in this old fort.'),
  L('ferry', 'Staten Island Ferry Terminal', 40.7013, -74.0131, 'downtown', 'The ferry has been free to ride since 1997 and carries some 70,000 people a day.'),
  L('seaport', 'South Street Seaport', 40.7061, -74.0030, 'downtown', 'In the 1800s this was the busiest port in America, a "street of ships" on the East River.'),
  L('jenga', '56 Leonard Street', 40.7177, -74.0064, 'downtown', 'Locals call it the Jenga Building for its stack of cantilevered glass boxes.'),
  L('brookfield', 'Brookfield Place', 40.7130, -74.0156, 'downtown', 'Its glass Winter Garden shelters sixteen forty-foot palm trees.'),

  L('wsq', 'Washington Square Arch', 40.7311, -73.9971, 'village', 'Built in marble in 1892 to mark the centennial of Washington\'s inauguration.'),
  L('jefferson', 'Jefferson Market Library', 40.7347, -73.9991, 'village', 'A Victorian Gothic courthouse from 1877, saved from demolition and reborn as a library.'),
  L('cooper', 'Cooper Union', 40.7293, -73.9906, 'village', 'Abraham Lincoln\'s 1860 address in its Great Hall helped carry him to the presidency.'),
  L('newmuseum', 'New Museum', 40.7223, -73.9929, 'village', 'Seven off-kilter boxes stacked above the Bowery, wrapped in aluminium mesh.'),
  L('coned', 'Con Edison Building', 40.7340, -73.9883, 'village', 'Its lantern-topped clock tower is a memorial to utility workers lost in World War I.'),
  L('stuytown', 'Stuyvesant Town', 40.7317, -73.9778, 'village', 'A post-war "town within a city": 110 red-brick buildings around a central oval.'),
  L('whitney', 'Whitney Museum', 40.7396, -74.0089, 'village', 'Renzo Piano\'s museum anchors the southern end of the High Line.'),
  L('extell', 'One Manhattan Square', 40.7108, -73.9914, 'village', 'An 800-foot glass tower beside the Manhattan Bridge on the Lower East Side.'),

  L('flatiron', 'Flatiron Building', 40.7411, -73.9897, 'chelsea', 'Completed in 1902, its wedge fills the triangle where Broadway crosses Fifth Avenue.'),
  L('esb', 'Empire State Building', 40.7484, -73.9857, 'chelsea', 'Built in just 410 days, it was the world\'s tallest building from 1931 to 1970.'),
  L('metlifetower', 'MetLife Tower', 40.7413, -73.9874, 'chelsea', 'Modelled on the Campanile of St Mark\'s in Venice, and the world\'s tallest building in 1909.'),
  L('nylife', 'New York Life Building', 40.7429, -73.9857, 'chelsea', 'Cass Gilbert capped it with a pyramid of 25,000 gold-leaf tiles.'),
  L('chelseahotel', 'Hotel Chelsea', 40.7443, -73.9969, 'chelsea', 'Home at various times to Dylan Thomas, Patti Smith, Leonard Cohen and Arthur C. Clarke.'),
  L('market', 'Chelsea Market', 40.7424, -74.0062, 'chelsea', 'The Oreo cookie was invented here, when the building was a Nabisco factory.'),
  L('msg', 'Madison Square Garden', 40.7505, -73.9934, 'chelsea', 'The current Garden, opened in 1968, sits directly on top of Penn Station.'),
  L('macys', "Macy's Herald Square", 40.7508, -73.9889, 'chelsea', 'One of the largest department stores in the world, with some of its original wooden escalators.'),
  L('vessel', 'The Vessel', 40.7538, -74.0022, 'chelsea', 'A honeycomb of 154 interconnected flights of stairs at the heart of Hudson Yards.'),
  L('30hy', '30 Hudson Yards', 40.7539, -74.0009, 'chelsea', 'Its triangular sky deck, Edge, juts out 1,100 feet above the West Side.'),
  L('javits', 'Javits Center', 40.7578, -74.0026, 'chelsea', 'Its green roof is a seven-acre habitat for birds, bats and honeybees.'),

  L('chrysler', 'Chrysler Building', 40.7516, -73.9754, 'midtown', 'Its steel crown and eagles echo the hubcaps and hood ornaments of 1929 Chrysler cars.'),
  L('gct', 'Grand Central Terminal', 40.7527, -73.9772, 'midtown', 'With 44 platforms it has more than any other railway station in the world.'),
  L('vanderbilt', 'One Vanderbilt', 40.7530, -73.9787, 'midtown', 'A 1,401-foot neighbour to Grand Central, opened in 2020.'),
  L('metlife', 'MetLife Building', 40.7534, -73.9768, 'midtown', 'Opened in 1963 as the Pan Am Building, once with a helipad on its roof.'),
  L('nypl', 'New York Public Library', 40.7532, -73.9822, 'midtown', 'The marble lions out front are named Patience and Fortitude.'),
  L('boa', 'Bank of America Tower', 40.7556, -73.9845, 'midtown', 'One Bryant Park\'s spire reaches 1,200 feet above Sixth Avenue.'),
  L('timessq', 'One Times Square', 40.7564, -73.9865, 'midtown', 'The New Year\'s Eve ball has dropped from this building since 1907.'),
  L('nyt', 'New York Times Building', 40.7562, -73.9901, 'midtown', 'Renzo Piano veiled it in 186,000 ceramic rods that change colour with the sky.'),
  L('30rock', 'Rockefeller Center', 40.7589, -73.9794, 'midtown', '30 Rock rises 850 feet over the plaza where the famous Christmas tree goes up each winter.'),
  L('radiocity', 'Radio City Music Hall', 40.7599, -73.9799, 'midtown', 'The largest indoor theatre in the world when it opened in 1932.'),
  L('stpats', "St. Patrick's Cathedral", 40.7585, -73.9760, 'midtown', 'Its twin neo-Gothic spires rise 330 feet above Fifth Avenue.'),
  L('moma', 'Museum of Modern Art', 40.7614, -73.9776, 'midtown', 'Home of Van Gogh\'s The Starry Night since 1941.'),
  L('seagram', 'Seagram Building', 40.7584, -73.9722, 'midtown', 'Mies van der Rohe\'s 1958 bronze tower set the template for the glass office block.'),
  L('citi', 'Citigroup Center', 40.7585, -73.9703, 'midtown', 'It stands on four giant stilts and its roof is sliced at a 45-degree angle.'),
  L('432', '432 Park Avenue', 40.7617, -73.9719, 'midtown', 'A 1,396-foot pencil tower on a footprint just 93 feet square.'),
  L('un', 'United Nations Secretariat', 40.7489, -73.9680, 'midtown', 'The 39-storey glass slab stands on international territory beside the East River.'),
  L('carnegie', 'Carnegie Hall', 40.7651, -73.9799, 'midtown', 'Tchaikovsky conducted on its opening night in 1891.'),
  L('steinway', '111 West 57th Street', 40.7647, -73.9776, 'midtown', 'The most slender skyscraper in the world, with a width-to-height ratio of about 1:24.'),
  L('cpt', 'Central Park Tower', 40.7662, -73.9809, 'midtown', 'At 1,550 feet it is the tallest residential building in the world.'),
  L('hearst', 'Hearst Tower', 40.7667, -73.9837, 'midtown', 'A diamond-latticed tower growing out of a hollowed 1928 Art Deco base.'),
  L('plaza', 'The Plaza Hotel', 40.7645, -73.9745, 'midtown', 'The château-style hotel has watched over the corner of Central Park since 1907.'),

  L('lincoln', 'Lincoln Center', 40.7725, -73.9835, 'uptown', 'Home of the Metropolitan Opera, the New York Philharmonic and the New York City Ballet.'),
  L('dakota', 'The Dakota', 40.7765, -73.9762, 'uptown', 'When it opened in 1884 it stood so far uptown it might as well have been in Dakota Territory.'),
  L('amnh', 'American Museum of Natural History', 40.7813, -73.9740, 'uptown', 'Its collections hold more than 30 million specimens and artefacts.'),
  L('bethesda', 'Bethesda Terrace', 40.7740, -73.9708, 'uptown', 'Angel of the Waters, atop the fountain, was the first major public artwork by a woman in New York.'),
  L('belvedere', 'Belvedere Castle', 40.7794, -73.9691, 'uptown', 'Central Park\'s miniature castle doubles as the city\'s official weather station.'),
  L('met', 'Metropolitan Museum of Art', 40.7794, -73.9632, 'uptown', 'The largest art museum in the Americas, stretching a quarter mile along Fifth Avenue.'),
  L('guggenheim', 'Guggenheim Museum', 40.7830, -73.9590, 'uptown', 'Frank Lloyd Wright\'s spiral ramp opened in 1959, six months after his death.'),
  L('tram', 'Roosevelt Island Tramway', 40.7613, -73.9643, 'uptown', 'The first commuter aerial tramway in North America, running since 1976.'),
  L('gracie', 'Gracie Mansion', 40.7761, -73.9431, 'uptown', 'Built in 1799, it has been the official residence of the mayor since 1942.'),

  L('stjohn', 'Cathedral of St. John the Divine', 40.8038, -73.9619, 'harlem', 'Begun in 1892 and still unfinished — one of the largest cathedrals in the world.'),
  L('columbia', 'Low Library, Columbia University', 40.8083, -73.9619, 'harlem', 'Its granite dome is the centrepiece of the Morningside Heights campus laid out in the 1890s.'),
  L('riverside', 'Riverside Church', 40.8118, -73.9631, 'harlem', 'Its tower holds a 74-bell carillon, including one of the largest tuned bells ever cast.'),
  L('grant', "Grant's Tomb", 40.8134, -73.9631, 'harlem', 'The largest mausoleum in North America. (And yes — Grant and his wife Julia are in it.)'),
  L('apollo', 'Apollo Theater', 40.8100, -73.9500, 'harlem', 'Amateur Night at the Apollo launched Ella Fitzgerald, James Brown and the Jackson 5.'),
  L('ccny', 'Shepard Hall, City College', 40.8195, -73.9500, 'harlem', 'A Gothic landmark built from Manhattan schist dug out during subway construction.'),
  L('lighthouse', 'Little Red Lighthouse', 40.8502, -73.9469, 'harlem', 'A beloved children\'s-book hero that sits beneath the George Washington Bridge.'),
  L('cloisters', 'The Cloisters', 40.8649, -73.9317, 'harlem', 'A museum of medieval art assembled from parts of real French and Spanish monasteries.'),
  L('dyckman', 'Dyckman Farmhouse', 40.8674, -73.9228, 'harlem', 'Built around 1785, it is the last Dutch colonial farmhouse left in Manhattan.'),

  // the bridges themselves: `bridge` pins the postcard to the Manhattan tower of the modelled bridge
  { ...L('brooklynbr', 'Brooklyn Bridge', 40.7074, -73.9989, 'bridges', 'When it opened in 1883 its granite towers were the tallest things in New York after Trinity Church\'s spire.'), bridge: 'brooklyn' },
  { ...L('manhattanbr', 'Manhattan Bridge', 40.7090, -73.9921, 'bridges', 'Opened in 1909: the first suspension bridge designed with modern deflection theory, the model for those that followed.'), bridge: 'manhattan' },
  { ...L('williamsburgbr', 'Williamsburg Bridge', 40.7146, -73.9752, 'bridges', 'The longest suspension span on Earth from 1903 until 1924, and the first big one with steel towers.'), bridge: 'williamsburg' },
  { ...L('queensborobr', 'Queensboro Bridge', 40.7586, -73.9588, 'bridges', 'A double-decked cantilever of 1909 that steps across Roosevelt Island: no cables, all truss.'), bridge: 'queensboro' },
  { ...L('gwbr', 'George Washington Bridge', 40.8502, -73.9475, 'bridges', 'Its 1931 main span nearly doubled the record. The steel towers were meant to be clad in granite; the money ran out, and the bare lattice stayed.'), bridge: 'gw' },
];
export const LANDMARK_BY_ID = Object.fromEntries(LANDMARKS.map((l) => [l.id, l]));

/** Resolve world positions once the city is loaded. */
export function placeLandmarks(world) {
  for (const l of LANDMARKS) {
    const p = world.project(l.lat, l.lon);
    let top = world.city.maxHeightNear(p.x, p.z, 28);
    // prefer the roof directly at the point if there is one
    const here = world.city.heightAt(p.x, p.z);
    if (here > top * 0.6) top = Math.max(here, top);
    l.x = p.x; l.z = p.z; l.top = top;
    const t = l.bridge && world.bridges && world.bridges.towers.find((q) => q.bridge === l.bridge);
    if (t) { l.x = t.x; l.z = t.z; l.top = t.y; }
  }
  return LANDMARKS;
}
