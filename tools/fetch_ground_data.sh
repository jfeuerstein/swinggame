#!/usr/bin/env bash
# Downloads what tools/build_ground.py lays out between the buildings, into ./raw/ground (not committed).
#
# NYC Open Data (public domain), the NYC Planimetric Database and the 2015 Street Tree Census:
#   pjs3-c3z5 hydrography            lakes, ponds, the reservoir, streams
#   y6ja-fw4f open space (parks)     courts, ball fields, pools, tracks, rinks, greenstreets
#   b7j8-z8a7 open space (other)     recreational and vacant areas
#   ue2e-9jm2 public plazas          7cgt-uhhz parking lots     ees7-4ufv medians
#   6hbv-tek4 hydro structures       piers, jetties, sea walls  p9cw-7gsv boardwalks
#   r9cu-9r7b transport structures   bridges, tunnels, viaducts
#   x748-37q7 cooling towers         uvpi-gqnh street trees
# OpenStreetMap (ODbL, (c) OpenStreetMap contributors), through an Overpass mirror:
#   park paths and steps, woods, rock outcrops, playgrounds, gardens, dog runs, lawns, fountains
set -euo pipefail
OUT="${1:-raw/ground}"; mkdir -p "$OUT"; cd "$OUT"
B=https://data.cityofnewyork.us/resource
BOX='within_box(the_geom, 40.882, -74.025, 40.698, -73.905)'
get() {   # id, file, extra where
  local w="$BOX"; [ -n "${3:-}" ] && w="$w AND $3"
  curl -sS -m 900 --retry 3 -G "$B/$1.geojson" --data-urlencode "\$where=$w" --data-urlencode '$limit=60000' -o "$2"
  echo "$2 $(wc -c < "$2") bytes"
}
get pjs3-c3z5 hydro.geojson
get y6ja-fw4f parkfeat.geojson "feat_code != '4980'"
get b7j8-z8a7 openother.geojson
get ue2e-9jm2 plazas.geojson
get 7cgt-uhhz parking.geojson
get ees7-4ufv medians.geojson
get 6hbv-tek4 hydrostruct.geojson
get p9cw-7gsv boardwalk.geojson
get r9cu-9r7b transport.geojson
get x748-37q7 cooling.geojson
curl -sS -m 900 --retry 3 -G "$B/uvpi-gqnh.json" --data-urlencode "\$select=tree_id,tree_dbh,spc_common,latitude,longitude,curb_loc,status" \
  --data-urlencode "\$where=boroname='Manhattan' AND status='Alive'" --data-urlencode '$limit=100000' -o trees.json
echo "trees.json $(wc -c < trees.json) bytes"

OVP="${OVERPASS:-https://maps.mail.ru/osm/tools/overpass/api/interpreter}"
Q='[out:json][timeout:300];
(
  way["highway"~"^(footway|path|pedestrian|steps|cycleway|bridleway|track)$"](40.698,-74.025,40.882,-73.905);
  way["natural"~"^(wood|bare_rock|scrub|water|wetland|beach)$"](40.698,-74.025,40.882,-73.905);
  relation["natural"~"^(wood|water)$"](40.698,-74.025,40.882,-73.905);
  way["landuse"~"^(forest|grass|meadow|flowerbed)$"](40.698,-74.025,40.882,-73.905);
  way["leisure"~"^(playground|garden|dog_park|pitch|track|nature_reserve)$"](40.698,-74.025,40.882,-73.905);
  node["natural"~"^(rock|stone)$"](40.698,-74.025,40.882,-73.905);
  node["amenity"="fountain"](40.698,-74.025,40.882,-73.905);
  way["amenity"="fountain"](40.698,-74.025,40.882,-73.905);
  way["man_made"~"^(pier|breakwater)$"](40.698,-74.025,40.882,-73.905);
  way["railway"~"^(rail|light_rail)$"]["tunnel"!="yes"](40.698,-74.025,40.882,-73.905);
);
out geom;'
curl -sS -m 900 --retry 2 -G "$OVP" --data-urlencode "data=$Q" -o osm.json
echo "osm.json $(wc -c < osm.json) bytes"
