#!/usr/bin/env bash
# Downloads the street-level inventories used by tools/build_street.py into ./raw_street (not committed):
# what every Manhattan lot is (PLUTO), where its storefronts are, and the real positions of the things on
# its pavements.  Run tools/fetch_nyc_data.sh first (building footprints carry the lot numbers PLUTO joins on).
#
# Sources
#   NYC Open Data (data.cityofnewyork.us, NYC Open Data terms of use)
#     64uk-42ks  PLUTO: building class, floors, year built, retail and residential floor area per tax lot (DCP)
#     92iy-9c3n  storefront registry: every registered ground-floor storefront and whether it stands vacant (DOF)
#     5bgh-vtsn  fire hydrants (DEP)
#     t4f2-8md7  bus stop shelters (DOT)
#     w9zq-xm8b  newsstands (DCWP)
#     s4kf-3yrf  public Wi-Fi kiosks (OTI)
#     8znf-7b2c  litter baskets (DSNY)
#     693u-uax6  parking meters (DOT)
#     esmy-s8q5  street seating (DOT)
#     592z-n7dk  bicycle parking (DOT)
#     fpeh-f7ci  outdoor dining: sidewalk and roadway setups (DOT)
#     rbx6-tga4  DOB NOW work permits: active sidewalk sheds (DOB)
#   data.ny.gov (open data, New York State)
#     i9wp-a4ja  subway entrances and exits (MTA)
#     2ucp-7wg5  bus stops by route (MTA)
#   bike-share station positions and dock counts: the public GBFS feed
#   OpenStreetMap (ODbL, (c) OpenStreetMap contributors): shops and amenities by kind, traffic signals,
#     post boxes
set -euo pipefail
OUT="${1:-raw_street}"; mkdir -p "$OUT"; cd "$OUT"
B=https://data.cityofnewyork.us/resource
NY=https://data.ny.gov/resource
BOX='40.882,-74.025,40.698,-73.905'     # Socrata within_box: north-west then south-east corner
OBOX='40.698,-74.025,40.882,-73.905'    # Overpass: south, west, north, east
get() { # url file select where [limit]
  curl -sS -m 900 --retry 3 -G "$1" --data-urlencode "\$select=$3" --data-urlencode "\$where=$4" \
    --data-urlencode "\$limit=${5:-50000}" -o "$2"
  echo "$2 $(wc -c < "$2") bytes"
}
get "$B/64uk-42ks.json" pluto.json 'bbl,bldgclass,landuse,numfloors,yearbuilt,yearalter1,retailarea,comarea,officearea,resarea,unitsres,unitstotal,lotarea,bldgarea,histdist,landmark,latitude,longitude' "borough='MN'"
get "$B/92iy-9c3n.json" storefronts.json '*' "borough='MANHATTAN' AND reporting_year='2025'"
get "$B/5bgh-vtsn.json" hydrants.json 'unitid,latitude,longitude' "boro='1'"
get "$B/t4f2-8md7.json" shelters.json 'shelter_id,corner,on_street,cross_stre,latitude,longitude' "boro_code='1'"
get "$B/w9zq-xm8b.json" newsstands.json 'news_stand_,street_on,latitude,longitude' "boro_code='1'"
get "$B/s4kf-3yrf.json" kiosks.json 'link_site_id,ixn_corner,latitude,longitude' "boro='Manhattan' AND link_installation_status='Live'"
get "$B/8znf-7b2c.json" baskets.json 'basketid,baskettype,latitude,longitude' "within_box(point,$BOX)"
get "$B/693u-uax6.json" meters.json 'meter_number,side_of_street,on_street,lat,long' "borough='Manhattan' AND status='Active'"
get "$B/esmy-s8q5.json" seating.json 'siteid,side_of_st,on_street,latitude,longitude' "borocode='1'"
get "$B/592z-n7dk.json" bikeparking.json 'site_id,racktype,program,side_of_st,latitude,longitude' "borocode='1'"
get "$B/fpeh-f7ci.json" dining.json 'license_type,bin,bbl,latitude,longitude' "license_status='Issued' AND within_box(location,$BOX)"
get "$B/rbx6-tga4.json" sheds.json 'bin,house_no,street_name,latitude,longitude,issued_date,expired_date' \
  "work_type='Sidewalk Shed' AND borough='Manhattan' AND expired_date > '$(date -u +%Y-%m-%d)'"
get "$NY/i9wp-a4ja.json" entrances.json 'stop_name,complex_id,entrance_type,entry_allowed,daytime_routes,entrance_latitude,entrance_longitude' "borough='M'"
get "$NY/2ucp-7wg5.json" busstops.json 'route_id,stop_id,stop_name,stop_sequence,direction_id,latitude,longitude' \
  "in_effect='true' AND within_box(georeference,$BOX)"
curl -sS -m 300 --retry 3 https://gbfs.citibikenyc.com/gbfs/en/station_information.json -o bikeshare.json
echo "bikeshare.json $(wc -c < bikeshare.json) bytes"

OVP="${OVERPASS:-https://maps.mail.ru/osm/tools/overpass/api/interpreter}"
Q="[out:json][timeout:600];
(
  nwr[\"shop\"]($OBOX);
  nwr[\"amenity\"~\"^(restaurant|cafe|bar|pub|fast_food|pharmacy|bank|ice_cream|nightclub|dentist|clinic|doctors|cinema|theatre|bureau_de_change|post_office|library|place_of_worship|veterinary|marketplace|car_rental|fuel)$\"]($OBOX);
  nwr[\"craft\"]($OBOX);
  nwr[\"tourism\"~\"^(hotel|hostel|gallery|museum)$\"]($OBOX);
  nwr[\"leisure\"~\"^(fitness_centre|sports_centre|dance)$\"]($OBOX);
  node[\"highway\"=\"traffic_signals\"]($OBOX);
  node[\"amenity\"=\"post_box\"]($OBOX);
);
out center tags;"
for try in 1 2 3 4; do
  curl -sS -m 900 -G "$OVP" --data-urlencode "data=$Q" -o osm_street.json || true
  python3 -I -c 'import json,sys; json.load(open(sys.argv[1]))' osm_street.json 2>/dev/null && break
  echo "overpass busy, retrying ($try)"; sleep $((try * 30))
done
echo "osm_street.json $(wc -c < osm_street.json) bytes"
