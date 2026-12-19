"""What each Manhattan building is and what fills its ground floor, for build_city.py.

The footprints only know a height and a construction year.  This joins three more inventories to them (see
tools/fetch_street_data.sh):

  PLUTO              every tax lot's building class, floor count, year built, retail and residential floor area
  storefront registry every registered ground-floor storefront on a lot, and whether it stands vacant
  OpenStreetMap      the shops, restaurants, bars, banks and so on, each at its own position, with its kind

and turns them into what the facade shader draws:

  per building  a class letter, the real number of floors, the year, and feature bits the data implies:
                fire escapes on walk-ups, tenements and lofts built before the war; a water tank on anything
                of six storeys or more from before the tanks went out of fashion; window air conditioners in
                older apartments; loft windows; stoops on row houses
  per frontage  the faces of the building that look onto a street, divided into spans: a storefront of the
                kind actually there (a deli, a laundromat, a pizza counter, a vacant shop with its shutter
                down), the residential lobby or the stoop, an office lobby, or plain base wall

Sign lettering is a generic word for the kind of shop (DELI, PIZZA, LAUNDROMAT): never a business name.
"""
import json
import math
import os

# ---------------------------------------------------------------- shop kinds and the words on their signs
CATS = ['none', 'retail', 'deli', 'market', 'restaurant', 'cafe', 'bar', 'quick', 'bakery', 'pharmacy', 'bank',
        'laundry', 'salon', 'fashion', 'liquor', 'hardware', 'florist', 'books', 'tech', 'home', 'jewelry',
        'optician', 'gym', 'hotel', 'theatre', 'gallery', 'medical', 'vacant', 'lobby', 'office', 'stoop',
        'worship', 'service', 'garage']
C = {n: i for i, n in enumerate(CATS)}

WORDS = ['']          # 0: a sign with a name on it we do not know (drawn as abstract lettering)
_W = {}


def w(*words):
    out = []
    for s in words:
        if s not in _W:
            _W[s] = len(WORDS)
            WORDS.append(s)
        out.append(_W[s])
    return out


CUISINE = {
    'pizza': ('quick', w('PIZZA', 'SLICE')), 'burger': ('quick', w('BURGERS')), 'chicken': ('quick', w('CHICKEN')),
    'sandwich': ('quick', w('SANDWICHES', 'HEROS')), 'donut': ('quick', w('DONUTS')), 'bagel': ('bakery', w('BAGELS')),
    'coffee_shop': ('cafe', w('COFFEE', 'CAFE', 'ESPRESSO')), 'juice': ('quick', w('JUICE')),
    'bubble_tea': ('cafe', w('BUBBLE TEA', 'TEA')), 'ice_cream': ('quick', w('ICE CREAM')),
    'frozen_yogurt': ('quick', w('FROZEN YOGURT')), 'salad': ('quick', w('SALADS')), 'wings': ('quick', w('WINGS')),
    'chinese': ('restaurant', w('NOODLES', 'DUMPLINGS', 'WOK')), 'japanese': ('restaurant', w('SUSHI', 'RAMEN', 'IZAKAYA')),
    'sushi': ('restaurant', w('SUSHI')), 'ramen': ('restaurant', w('RAMEN')), 'mexican': ('restaurant', w('TAQUERIA', 'TACOS')),
    'tex-mex': ('restaurant', w('TACOS')), 'italian': ('restaurant', w('TRATTORIA', 'PASTA', 'RISTORANTE')),
    'american': ('restaurant', w('KITCHEN', 'GRILL')), 'diner': ('restaurant', w('DINER')),
    'breakfast': ('restaurant', w('DINER', 'BRUNCH')), 'thai': ('restaurant', w('THAI')),
    'indian': ('restaurant', w('CURRY', 'TANDOOR')), 'korean': ('restaurant', w('KOREAN BBQ')),
    'french': ('restaurant', w('BISTRO', 'BRASSERIE')), 'mediterranean': ('restaurant', w('MEZZE')),
    'greek': ('restaurant', w('TAVERNA')), 'middle_eastern': ('restaurant', w('FALAFEL', 'MEZZE')),
    'turkish': ('restaurant', w('KEBAB')), 'vietnamese': ('restaurant', w('PHO')), 'seafood': ('restaurant', w('OYSTERS', 'SEAFOOD')),
    'steak_house': ('restaurant', w('STEAKHOUSE')), 'spanish': ('restaurant', w('TAPAS')),
    'latin_american': ('restaurant', w('COCINA')), 'dominican': ('restaurant', w('COCINA')), 'caribbean': ('restaurant', w('JERK')),
    'colombian': ('restaurant', w('COCINA')), 'peruvian': ('restaurant', w('CEVICHE')), 'cuban': ('restaurant', w('CUBANO')),
    'barbecue': ('restaurant', w('BBQ')), 'asian': ('restaurant', w('NOODLES')), 'irish': ('bar', w('PUB')),
    'pub': ('bar', w('PUB')), 'dessert': ('bakery', w('DESSERTS')), 'pastry': ('bakery', w('PASTRY')),
    'vegan': ('restaurant', w('VEGAN')), 'halal': ('quick', w('HALAL')), 'dumpling': ('quick', w('DUMPLINGS')),
}
SHOP = {
    'convenience': ('deli', w('DELI', 'GROCERY', 'DELI & GROCERY')), 'deli': ('deli', w('DELI')),
    'supermarket': ('market', w('MARKET', 'SUPERMARKET')), 'greengrocer': ('market', w('FRUIT & VEG')),
    'butcher': ('market', w('MEATS', 'BUTCHER')), 'seafood': ('market', w('FISH')), 'cheese': ('market', w('CHEESE')),
    'department_store': ('fashion', w('')), 'clothes': ('fashion', w('BOUTIQUE', 'CLOTHING', '')),
    'shoes': ('fashion', w('SHOES')), 'second_hand': ('fashion', w('VINTAGE', 'THRIFT')), 'bag': ('fashion', w('BAGS')),
    'fashion_accessories': ('fashion', w('ACCESSORIES')), 'boutique': ('fashion', w('BOUTIQUE')),
    'sports': ('fashion', w('SPORTS')), 'tailor': ('service', w('TAILOR')), 'shoe_repair': ('service', w('SHOE REPAIR')),
    'hairdresser': ('salon', w('SALON', 'BARBER', 'HAIR')), 'barber': ('salon', w('BARBER')),
    'beauty': ('salon', w('NAILS', 'BEAUTY', 'SPA')), 'massage': ('salon', w('SPA')), 'cosmetics': ('salon', w('BEAUTY')),
    'perfumery': ('salon', w('PERFUME')), 'tattoo': ('salon', w('TATTOO')),
    'alcohol': ('liquor', w('WINE & LIQUOR', 'LIQUORS')), 'wine': ('liquor', w('WINES')),
    'laundry': ('laundry', w('LAUNDROMAT', 'LAUNDRY')), 'dry_cleaning': ('laundry', w('CLEANERS')),
    'bakery': ('bakery', w('BAKERY')), 'pastry': ('bakery', w('PASTRY')), 'confectionery': ('bakery', w('CANDY')),
    'chocolate': ('bakery', w('CHOCOLATE')),
    'jewelry': ('jewelry', w('JEWELRY', 'GOLD')), 'watches': ('jewelry', w('WATCHES')),
    'mobile_phone': ('tech', w('PHONES', 'WIRELESS')), 'electronics': ('tech', w('ELECTRONICS')),
    'computer': ('tech', w('COMPUTERS')), 'camera': ('tech', w('CAMERAS')),
    'gift': ('retail', w('GIFTS', 'SOUVENIRS')), 'variety_store': ('retail', w('99 CENTS', 'DISCOUNT', 'VARIETY')),
    'tobacco': ('retail', w('NEWS', 'VARIETY')), 'cannabis': ('retail', w('')), 'newsagent': ('books', w('NEWS')),
    'kiosk': ('books', w('NEWS')), 'toys': ('books', w('TOYS')), 'books': ('books', w('BOOKS')),
    'stationery': ('books', w('STATIONERY')), 'music': ('books', w('RECORDS')), 'art': ('gallery', w('ART')),
    'frame': ('gallery', w('FRAMING')), 'craft': ('books', w('ART SUPPLIES')), 'games': ('books', w('GAMES')),
    'optician': ('optician', w('OPTICAL', 'EYEWEAR')), 'chemist': ('pharmacy', w('PHARMACY')),
    'furniture': ('home', w('FURNITURE')), 'houseware': ('home', w('HOUSEWARES')), 'lighting': ('home', w('LIGHTING')),
    'bed': ('home', w('MATTRESS')), 'antiques': ('home', w('ANTIQUES')), 'interior_decoration': ('home', w('INTERIORS')),
    'carpet': ('home', w('RUGS')), 'fabric': ('home', w('FABRICS')),
    'hardware': ('hardware', w('HARDWARE')), 'doityourself': ('hardware', w('HARDWARE')),
    'locksmith': ('hardware', w('LOCKSMITH')), 'paint': ('hardware', w('PAINT')), 'trade': ('hardware', w('SUPPLY')),
    'florist': ('florist', w('FLOWERS', 'FLORIST')), 'garden_centre': ('florist', w('GARDEN')),
    'pet': ('retail', w('PETS')), 'pet_grooming': ('retail', w('PET GROOMING')), 'bicycle': ('retail', w('BIKES')),
    'copyshop': ('service', w('COPY & PRINT')), 'travel_agency': ('service', w('TRAVEL')),
    'funeral_directors': ('service', w('')), 'storage_rental': ('garage', w('STORAGE')),
    'car_repair': ('garage', w('AUTO REPAIR')), 'tyres': ('garage', w('TIRES')), 'car': ('garage', w('AUTO')),
    'nutrition_supplements': ('pharmacy', w('VITAMINS')), 'medical_supply': ('pharmacy', w('MEDICAL SUPPLY')),
    'vacant': ('vacant', w('FOR LEASE', 'FOR RENT')),
}
AMENITY = {
    'restaurant': ('restaurant', w('RESTAURANT', 'KITCHEN')), 'fast_food': ('quick', w('TAKE OUT', 'EXPRESS')),
    'cafe': ('cafe', w('CAFE', 'COFFEE')), 'bar': ('bar', w('BAR', 'TAVERN', 'LOUNGE')), 'pub': ('bar', w('PUB', 'TAVERN')),
    'nightclub': ('bar', w('CLUB')), 'ice_cream': ('quick', w('ICE CREAM', 'GELATO')),
    'pharmacy': ('pharmacy', w('PHARMACY', 'DRUGS')), 'bank': ('bank', w('BANK', 'SAVINGS BANK')),
    'bureau_de_change': ('bank', w('EXCHANGE')), 'dentist': ('medical', w('DENTIST')),
    'clinic': ('medical', w('MEDICAL', 'URGENT CARE')), 'doctors': ('medical', w('MEDICAL')),
    'veterinary': ('medical', w('ANIMAL HOSPITAL')), 'cinema': ('theatre', w('CINEMA')),
    'theatre': ('theatre', w('THEATER')), 'post_office': ('service', w('POST OFFICE')),
    'library': ('service', w('LIBRARY')), 'place_of_worship': ('worship', w('')),
    'marketplace': ('market', w('MARKET')), 'car_rental': ('garage', w('CAR RENTAL')), 'fuel': ('garage', w('GAS')),
}
OTHER = {
    ('tourism', 'hotel'): ('hotel', w('HOTEL')), ('tourism', 'hostel'): ('hotel', w('HOSTEL')),
    ('tourism', 'gallery'): ('gallery', w('GALLERY')), ('tourism', 'museum'): ('gallery', w('MUSEUM')),
    ('leisure', 'fitness_centre'): ('gym', w('GYM', 'FITNESS')), ('leisure', 'sports_centre'): ('gym', w('FITNESS')),
    ('leisure', 'dance'): ('gym', w('DANCE')),
}
VACANT = w('FOR LEASE', 'FOR RENT', 'COMING SOON')
BIG = {C['market'], C['fashion'], C['bank'], C['hotel'], C['theatre'], C['gym'], C['home'], C['garage'], C['worship']}


def poi_kind(t):
    """(category, list of words) for an OSM tag dict, or None for things that are not a storefront."""
    if t.get('disused:shop') or t.get('shop') == 'vacant':
        return C['vacant'], VACANT
    if t.get('amenity') in ('restaurant', 'fast_food', 'cafe') and t.get('cuisine'):
        for cu in t['cuisine'].split(';'):
            k = CUISINE.get(cu.strip())
            if k:
                cat = k[0]
                if t['amenity'] == 'restaurant' and cat == 'quick' and cu.strip() not in ('pizza', 'burger', 'chicken'):
                    cat = 'restaurant'
                return C[cat], k[1]
    if 'shop' in t:
        k = SHOP.get(t['shop'])
        return (C[k[0]], k[1]) if k else (C['retail'], [0])
    if 'amenity' in t:
        k = AMENITY.get(t['amenity'])
        return (C[k[0]], k[1]) if k else None
    for key in ('tourism', 'leisure'):
        k = OTHER.get((key, t.get(key)))
        if k:
            return C[k[0]], k[1]
    if 'craft' in t:
        return C['service'], [0]
    return None


def h32(*v):
    x = 2166136261
    for a in v:
        for b in str(a).encode():
            x = ((x ^ b) * 16777619) & 0xFFFFFFFF
    return x


# ---------------------------------------------------------------- feature bits written per building
F_ESCAPE, F_TANK, F_AC, F_LOFT, F_ROW, F_OFFICE, F_HIST, F_RES = 1, 2, 4, 8, 16, 32, 64, 128


def num(v, d=0.0):
    try:
        return float(v)
    except (TypeError, ValueError):
        return d


class Grid:
    def __init__(self, cell):
        self.cell = cell
        self.m = {}

    def add(self, x0, z0, x1, z1, item):
        c = self.cell
        for i in range(int(math.floor(x0 / c)), int(math.floor(x1 / c)) + 1):
            for j in range(int(math.floor(z0 / c)), int(math.floor(z1 / c)) + 1):
                self.m.setdefault((i, j), []).append(item)

    def near(self, x, z, r=0.0):
        c = self.cell
        seen = set()
        for i in range(int(math.floor((x - r) / c)), int(math.floor((x + r) / c)) + 1):
            for j in range(int(math.floor((z - r) / c)), int(math.floor((z + r) / c)) + 1):
                for it in self.m.get((i, j), ()):
                    if id(it) not in seen:
                        seen.add(id(it))
                        yield it


def seg_dist(px, pz, ax, az, bx, bz):
    dx, dz = bx - ax, bz - az
    L2 = dx * dx + dz * dz
    t = 0.0 if L2 < 1e-9 else max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / L2))
    qx, qz = ax + dx * t, az + dz * t
    return math.hypot(px - qx, pz - qz), t


def inside(x, z, p):
    c = False
    n = len(p)
    j = n - 1
    for i in range(n):
        xi, zi = p[i]
        xj, zj = p[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi + 1e-12) + xi:
            c = not c
        j = i
    return c


class Lots:
    def __init__(self, raw, proj, blds, segs):
        """`blds`: the builder's buildings ({'poly', 'h', 'year', 'bbl', ...}); `segs`: street centrelines as
        (points [(x, z)...], width m, rw_type)."""
        self.proj = proj
        self.blds = blds
        P = os.path.join
        self.pluto = {}
        for r in json.load(open(P(raw, 'pluto.json'))):
            try:
                self.pluto[int(float(r['bbl']))] = r
            except (KeyError, ValueError, TypeError):
                pass
        self.reg = {}
        for r in json.load(open(P(raw, 'storefronts.json'))):
            try:
                k = int(float(r.get('bbl') or r.get('borough_block_lot')))
            except (TypeError, ValueError):
                continue
            v = (r.get('vacant_on_12_31') or r.get('vacant_6_30_or_date_sold') or 'NO').upper() == 'YES'
            a = self.reg.setdefault(k, [0, 0])
            a[0] += 1
            a[1] += 1 if v else 0
        # the streets' roadways, for telling which faces of a building look onto one
        self.road = Grid(24.0)
        for pts, wd, rw in segs:
            for i in range(len(pts) - 1):
                (ax, az), (bx, bz) = pts[i], pts[i + 1]
                it = (ax, az, bx, bz, wd / 2)
                self.road.add(min(ax, bx) - wd, min(az, bz) - wd, max(ax, bx) + wd, max(az, bz) + wd, it)
        self.bgrid = Grid(32.0)
        for b in blds:
            xs = [p[0] for p in b['poly']]
            zs = [p[1] for p in b['poly']]
            b['box'] = (min(xs), min(zs), max(xs), max(zs))
            self.bgrid.add(min(xs), min(zs), max(xs), max(zs), b)
        self.pois = []
        osm = json.load(open(P(raw, 'osm_street.json')))
        for e in osm['elements']:
            t = e.get('tags', {})
            k = poi_kind(t)
            if not k:
                continue
            lat = e.get('lat', (e.get('center') or {}).get('lat'))
            lon = e.get('lon', (e.get('center') or {}).get('lon'))
            if lat is None:
                continue
            x, z = proj(lon, lat)
            words = k[1]
            self.pois.append({'x': x, 'z': z, 'cat': k[0], 'word': words[h32(e['id']) % len(words)],
                              'var': h32('v', e['id']) & 255, 'id': e['id']})
        self.stats = {'pluto': 0, 'reg': 0, 'poi': 0, 'est': 0, 'spans': 0, 'frontage_m': 0.0}

    # ------------------------------------------------------------ per building
    def info(self, b):
        """(class letter 1..26 or 0, floors, year byte, feature bits) for a building, and keeps the lot on it."""
        r = self.pluto.get(b.get('bbl') or 0)
        b['lot'] = r
        if not r:
            return 0, 0, 0, 0
        self.stats['pluto'] += 1
        cls = (r.get('bldgclass') or '  ')
        L, D = cls[0], (cls[1] if len(cls) > 1 else '0')
        floors = int(round(num(r.get('numfloors'))))
        year = int(num(r.get('yearbuilt')))
        if not year:
            year = b['year'] or 0
        units = num(r.get('unitsres'))
        f = 0
        old = 0 < year < 1940
        # fire escapes: the iron on the front of the walk-ups, tenements, lofts and older stores-with-flats
        if old and 3 <= floors <= 9 and (L in 'CSL' or (L == 'D' and year < 1930) or (L == 'K' and floors >= 3)
                                         or (L in 'EF' and floors >= 3)):
            f |= F_ESCAPE
        # the city's water pressure reaches about six storeys: above that, a tank on the roof
        if floors >= 6 and (year == 0 or year < 1990) and L not in 'AB':
            f |= F_TANK
        if L in 'ABCDRSH' and (year == 0 or year < 1995) and units > 0:
            f |= F_AC
        if L == 'L' or (L in 'EF' and floors >= 3):
            f |= F_LOFT
        if (L in 'AB' or cls in ('C0', 'C3', 'C5', 'S1', 'S2')) and floors <= 5 and 0 < year < 1930:
            f |= F_ROW
        if L == 'O':
            f |= F_OFFICE
        if r.get('histdist') or r.get('landmark'):
            f |= F_HIST
        if units > 0:
            f |= F_RES
        b['cls'] = cls
        return (ord(L) - 64) if 'A' <= L <= 'Z' else 0, max(0, min(255, floors)), max(0, min(255, year - 1800)) if year else 0, f

    # ------------------------------------------------------------ which faces front a street
    def _on_road(self, x, z):
        for ax, az, bx, bz, hw in self.road.near(x, z):
            d, _ = seg_dist(x, z, ax, az, bx, bz)
            if d < hw:
                return True
        return False

    def _in_other(self, x, z, me):
        for b in self.bgrid.near(x, z):
            if b is me:
                continue
            x0, z0, x1, z1 = b['box']
            if x0 <= x <= x1 and z0 <= z <= z1 and inside(x, z, b['poly']):
                return True
        return False

    def frontage(self, ring, b):
        """Indices of the edges of a ground-floor ring whose outside meets a roadway within a pavement's width."""
        out = []
        n = len(ring)
        for i in range(n):
            (ax, az), (bx, bz) = ring[i], ring[(i + 1) % n]
            ex, ez = bx - ax, bz - az
            L = math.hypot(ex, ez)
            if L < 2.4:
                continue
            nx, nz = ez / L, -ex / L
            hits = 0
            for t in (0.2, 0.5, 0.8):
                px, pz = ax + ex * t, az + ez * t
                for d in (1.5, 4.0, 7.0, 10.0, 13.0):
                    qx, qz = px + nx * d, pz + nz * d
                    if self._in_other(qx, qz, b):
                        break
                    if self._on_road(qx, qz):
                        hits += 1
                        break
            if hits >= 2:
                out.append(i)
        return out

    # ------------------------------------------------------------ the ground floor of every building
    def layout(self, b, grounds):
        """Find a building's street faces.  `grounds`: its ground-floor prisms as (key, ring)."""
        edges = []
        for key, ring in grounds:
            for i in self.frontage(ring, b):
                (ax, az), (bx, bz) = ring[i], ring[(i + 1) % len(ring)]
                edges.append({'key': key, 'i': i, 'a': (ax, az), 'b': (bx, bz), 'L': math.hypot(bx - ax, bz - az),
                              'items': []})
        b['_edges'] = edges
        b['F'] = sum(e['L'] for e in edges)
        self.stats['frontage_m'] += b['F']

    def assign_pois(self):
        """Hang every shop on the nearest street face of the building it is in (or right in front of)."""
        eg = Grid(24.0)
        for b in self.blds:
            for e in b.get('_edges', ()):
                (ax, az), (bx, bz) = e['a'], e['b']
                eg.add(min(ax, bx) - 14, min(az, bz) - 14, max(ax, bx) + 14, max(az, bz) + 14, (b, e))
        for p in self.pois:
            best = None
            home = None
            for b in self.bgrid.near(p['x'], p['z']):
                x0, z0, x1, z1 = b['box']
                if x0 <= p['x'] <= x1 and z0 <= p['z'] <= z1 and inside(p['x'], p['z'], b['poly']):
                    home = b
                    break
            for b, e in eg.near(p['x'], p['z']):
                if home is not None and b is not home and home.get('_edges'):
                    continue
                d, t = seg_dist(p['x'], p['z'], *e['a'], *e['b'])
                lim = 45.0 if b is home else 14.0
                if d < lim and (best is None or d < best[0]):
                    best = (d, e, t)
            if best:
                best[1]['items'].append({'u': best[2] * best[1]['L'], 'cat': p['cat'], 'word': p['word'],
                                         'var': p['var'], 'poi': True})
                self.stats['poi'] += 1

    def spans(self, b):
        """Lay out each street face of a building: real shops where they are, the registry's other storefronts
        (vacant ones shuttered) in the gaps, the lobby or stoop, and plain wall where nothing is."""
        edges = b.get('_edges') or []
        if not edges:
            return {}
        lot = b.get('lot') or {}
        cls = b.get('cls') or '  '
        L = cls[0]
        bbl = b.get('bbl') or 0
        F = sum(e['L'] for e in edges)
        npoi = sum(len(e['items']) for e in edges)
        # the registry counts a lot's storefronts; a lot with several buildings shares them by frontage
        reg = self.reg.get(bbl)
        share = F / max(F, b.get('lotF') or F)
        n_reg = int(round(reg[0] * share)) if reg else 0
        n_vac = int(round(reg[1] * share)) if reg else 0
        retail = num(lot.get('retailarea')) > 0 or L == 'K' or cls in ('C7', 'D7', 'S4', 'S5', 'S9', 'R9', 'RK')
        est = 0
        if not reg and npoi == 0 and retail:
            est = max(1, min(6, int(round(F / 9.0))))
            self.stats['est'] += est
        if reg:
            self.stats['reg'] += n_reg
        extra = max(0, max(n_reg, est) - npoi)
        unknown = [{'cat': C['vacant'], 'word': VACANT[h32(bbl, k) % len(VACANT)], 'var': h32(bbl, 'v', k) & 255}
                   if k < min(n_vac, extra) else {'cat': C['retail'], 'word': 0, 'var': h32(bbl, 'r', k) & 255}
                   for k in range(extra)]
        shops = npoi + len(unknown) > 0
        # the way in for the people who live or work upstairs
        door = None
        units = num(lot.get('unitsres'))
        if L == 'O' or (L in 'KR' and num(lot.get('officearea')) > 2000 and units == 0):
            door = C['office']
        elif L == 'H':
            door = C['hotel']
        elif units > 0 or L in 'ABCDRS':
            stoopy = (L in 'AB' or cls in ('C0', 'C3', 'C5')) and num(lot.get('numfloors')) <= 5 and not shops
            door = C['stoop'] if stoopy else C['lobby']
        elif not shops and L in 'WMIPNJY':
            door = C['lobby']
        main = max(edges, key=lambda e: e['L'])
        if door is not None:
            # on a corner building the door is at the inner end of the longer face; mid-block, in the middle
            corner = len(edges) > 1
            u = main['L'] * (0.82 if corner else 0.5)
            if corner:
                # the inner end is the one farther from the other street faces
                ax, az = main['a']
                da = min(min(math.hypot(ax - o['a'][0], az - o['a'][1]), math.hypot(ax - o['b'][0], az - o['b'][1]))
                         for o in edges if o is not main)
                bx, bz = main['b']
                db = min(min(math.hypot(bx - o['a'][0], bz - o['a'][1]), math.hypot(bx - o['b'][0], bz - o['b'][1]))
                         for o in edges if o is not main)
                u = main['L'] * (0.82 if da < db else 0.18)
            word = 0
            main['items'].append({'u': u, 'cat': door, 'word': word, 'var': h32(bbl, 'd') & 255, 'door': True})
        # spread the unplaced storefronts along the faces: each face takes a share by its free length, then they
        # fall evenly into the stretches between the shops whose positions are known
        free = {id(e): max(0.0, e['L'] - 6.0 * len(e['items'])) for e in edges}
        room = {id(e): max(0, int(e['L'] / 3.2) - len(e['items'])) for e in edges}
        count = {id(e): 0 for e in edges}
        for _ in unknown:
            e = max(edges, key=lambda e: (free[id(e)] / (count[id(e)] + 1)) if count[id(e)] < room[id(e)] else -1)
            if count[id(e)] >= room[id(e)]:
                break
            count[id(e)] += 1
        queue = list(unknown)
        for e in edges:
            m = count[id(e)]
            if not m:
                continue
            fixed = sorted(x['u'] for x in e['items'])
            cuts = [0.0] + fixed + [e['L']]
            gaps = [(cuts[k], cuts[k + 1], k == 0 or k == len(cuts) - 2) for k in range(len(cuts) - 1)]
            weight = [(g1 - g0) * (2.0 if end and fixed else 1.0) for g0, g1, end in gaps]
            tot = sum(weight) or 1.0
            alloc = [int(m * wg / tot) for wg in weight]
            for k in sorted(range(len(gaps)), key=lambda k: -(m * weight[k] / tot - alloc[k]))[:m - sum(alloc)]:
                alloc[k] += 1
            for (g0, g1, end), n in zip(gaps, alloc):
                for k in range(n):
                    if not queue:
                        break
                    it = dict(queue.pop(0))
                    if not fixed:
                        it['u'] = g0 + (k + 0.5) * (g1 - g0) / n
                    elif end:
                        it['u'] = (g1 - (k + 0.5) * (g1 - g0) / (n + 0.5)) if g0 == 0.0 else (g0 + (k + 1) * (g1 - g0) / (n + 0.5))
                    else:
                        it['u'] = g0 + (k + 1) * (g1 - g0) / (n + 1)
                    e['items'].append(it)
        out = {}
        for e in edges:
            items = sorted(e['items'], key=lambda x: x['u'])
            if not items:
                if shops or door is not None:
                    out.setdefault(e['key'], [])
                continue
            # too many for the face: keep the doors and the real shops
            cap = max(1, int(e['L'] / 3.0))
            if len(items) > cap:
                items = sorted(items, key=lambda x: (not x.get('door'), not x.get('poi')))[:cap]
                items.sort(key=lambda x: x['u'])
            # an even rhythm where the positions are only guesses, the real positions where we know them
            cuts = [0.25]
            for k in range(len(items) - 1):
                cuts.append((items[k]['u'] + items[k + 1]['u']) / 2)
            cuts.append(e['L'] - 0.25)
            for k, it in enumerate(items):
                u0, u1 = cuts[k], cuts[k + 1]
                if it.get('door'):
                    c = min(max(it['u'], u0 + 1.3), u1 - 1.3)
                    wd = 2.6 if it['cat'] != C['office'] else min(9.0, max(4.0, (u1 - u0) * 0.6))
                    u0, u1 = max(u0, c - wd / 2), min(u1, c + wd / 2)
                else:
                    cap_w = 32.0 if it['cat'] in BIG else 12.0
                    if u1 - u0 > cap_w:
                        c = min(max(it['u'], u0 + cap_w / 2), u1 - cap_w / 2)
                        u0, u1 = c - cap_w / 2, c + cap_w / 2
                if u1 - u0 < 1.6:
                    continue
                out.setdefault(e['key'], []).append((e['i'], it['cat'], it['word'], it['var'], u0, u1))
                self.stats['spans'] += 1
        return out
