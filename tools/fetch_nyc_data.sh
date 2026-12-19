#!/usr/bin/env bash
# Downloads the raw NYC Open Data sets used by build_city.py into ./raw (not committed).
# Sources (all NYC Open Data, public domain / open license):
#   Building Footprints  5zhs-2jue  (Office of Technology and Innovation)
#   Centerline (streets) inkn-q76z  (Office of Technology and Innovation)
#   Borough Boundaries   gthc-hcne  (Department of City Planning)
#   Parks Properties     enfh-gkve  (Department of Parks and Recreation)
set -euo pipefail
OUT="${1:-raw}"; mkdir -p "$OUT"; cd "$OUT"
B=https://data.cityofnewyork.us/resource
for off in 0 12000 24000 36000 48000; do
  curl -sS -m 600 -G "$B/5zhs-2jue.json" \
    --data-urlencode '$select=the_geom,bin,name,height_roof,ground_elevation,construction_year,feature_code,base_bbl,mappluto_bbl' \
    --data-urlencode '$where=bin >= 1000000 AND bin < 2000000' \
    --data-urlencode '$order=objectid' --data-urlencode '$limit=12000' \
    --data-urlencode "\$offset=$off" -o "bld_$off.json"
done
curl -sS -m 600 -G "$B/inkn-q76z.json" \
  --data-urlencode '$select=the_geom,stname_label,trafdir,rw_type,streetwidth,number_travel_lanes,from_level_code,to_level_code,status' \
  --data-urlencode "\$where=boroughcode='1'" --data-urlencode '$limit=20000' -o streets.json
curl -sS -m 600 -G "$B/gthc-hcne.geojson" -o boro.geojson
curl -sS -m 600 -G "$B/enfh-gkve.geojson" --data-urlencode "\$where=borough='M'" \
  --data-urlencode '$select=multipolygon,signname,typecategory,acres' --data-urlencode '$limit=5000' -o parks.geojson

# neighbourhoods and subway stations for tools/build_places.py
curl -sS -m 600 -G "$B/9nt8-h7nd.geojson" --data-urlencode "\$where=boroname='Manhattan'" --data-urlencode '$limit=200' -o nta.geojson
curl -sS -m 600 -G "https://data.ny.gov/resource/39hk-dx4f.json" --data-urlencode "\$where=borough='M'" --data-urlencode '$limit=500' -o stations_raw.json
