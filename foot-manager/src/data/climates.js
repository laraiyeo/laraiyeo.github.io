/**
 * climates.js — the weather where football is played.
 *
 * STATIONS: one line per local climate:
 *   key | lat | lon | clock (hours from UTC, "d" = summer time) |
 *   afternoon high in Jan, Apr, Jul, Oct (°C) |
 *   days with rain or snow in Jan, Apr, Jul, Oct |
 *   drop: how much colder a 9 PM kick-off is than the afternoon |
 *   fog (1 = now and then on a cool day, 4 = a foggy place) |
 *   wind (1 = normal, 3 = a windy place)
 * The months in between are interpolated (utils/climate.js). Values are the
 * long-term averages, rounded.
 *
 * PLACES: country → { def: its usual climate, at: { station: "town|town" } }.
 * The towns are the ones club names carry, real or look-alike (fictional.js
 * names every club after its town), without accents and in lower case.
 */
const STATION_SRC = `
london|51.5|-0.1|0d|8,15,24,16|11,9,8,11|5|1|1
manchester|53.5|-2.3|0d|7,13,20,14|14,11,13,15|4|1|1.2
newcastle|55|-1.6|0d|7,11,19,13|12,9,11,12|4|1.2|1.6
midlands|52.5|-1.9|0d|7,13,22,14|12,10,10,12|5|1.4|1
eastanglia|52.6|1.3|0d|7,13,22,15|11,8,9,11|5|1.4|1.4
severn|51.4|-3|0d|8,13,21,15|16,11,11,16|4|1|1.4
devon|50.4|-4.1|0d|9,13,20,15|16,11,10,15|3|1.2|1.8
solent|50.8|-0.8|0d|8,14,22,16|12,8,7,12|4|1|1.7
glasgow|55.9|-4.2|0d|6,12,19,13|18,12,14,17|4|1|1.5
edinburgh|56|-3|0d|7,11,19,13|12,9,11,12|4|1.5|1.7
aberdeen|57.1|-2.1|0d|6,10,18,12|13,10,12,14|4|1.4|2
inverness|57.5|-4.2|0d|6,11,18,12|13,9,11,14|4|1|1.5
cardiff|51.5|-3.2|0d|8,13,21,15|16,11,11,16|4|1|1.4
dublin|53.3|-6.3|0d|8,12,19,14|13,10,11,12|4|1|1.6
galway|53.3|-9|0d|8,12,18,14|20,14,17,20|3|1|2.2
belfast|54.7|-7|0d|7,12,18,13|17,13,15,17|4|1|1.6
madrid|40.4|-3.7|1d|10,18,33,20|6,7,1,8|7|1|0.7
castile|42|-4|1d|8,15,29,18|8,9,3,9|9|2.4|0.9
barcelona|41.4|2.1|1d|14,18,28,22|4,6,3,7|5|0.4|0.9
bilbao|43.3|-2.7|1d|13,16,25,21|13,13,8,13|5|0.5|1
galicia|42.8|-8.6|1d|13,16,23,19|15,13,5,15|4|1|1.7
valencia|39.5|-0.4|1d|16,20,30,24|4,5,1,5|6|0.4|1
murcia|37.9|-1|1d|17,22,32,25|4,4,0.5,4|7|0.3|1
seville|37.4|-6|1d|16,23,36,26|7,6,0.3,6|8|0.8|0.7
malaga|36.7|-4.4|1d|17,21,31,24|6,5,0.3,5|6|0.3|1.2
cadiz|36.3|-5.8|1d|16,20,28,23|7,6,0.3,6|4|0.6|2.6
granada|37.2|-3.6|1d|12,19,34,23|7,7,1,7|11|0.6|0.7
almeria|36.8|-2.5|1d|17,20,30,24|3,3,0.3,4|5|0.3|1.8
zaragoza|41.7|-0.9|1d|10,20,32,21|5,7,3,6|7|2|2.2
majorca|39.6|2.7|1d|15,19,31,24|7,6,1,8|7|0.4|1
canaries|28.1|-15.4|0d|21,22,26,26|3,2,0.3,4|3|0.1|1.8
andorra|42.5|1.5|1d|7,12,26,16|6,10,9,9|9|0.6|0.7
lisbon|38.7|-9.1|0d|15,20,28,23|11,9,1,10|6|0.7|1.3
porto|41.2|-8.6|0d|14,18,25,21|13,13,4,14|6|1|1.3
algarve|37|-7.9|0d|16,20,29,24|8,6,0.3,7|7|0.3|1.1
azores|37.7|-25.7|-1d|17,18,25,22|15,11,6,14|2|0.6|2.3
madeira|32.7|-17|0d|20,20,25,25|9,6,1,9|3|0.2|1.6
paris|48.9|2.4|1d|7,16,26,16|10,9,8,10|6|1.4|0.9
lille|50.6|3|1d|6,14,23,15|13,10,10,13|5|1.6|1.4
normandy|49.4|0.2|1d|8,13,22,16|13,10,8,14|4|1.4|1.6
brittany|48.2|-3.5|1d|9,13,21,15|15,11,8,15|4|1.2|1.9
nantes|47.3|-1.2|1d|9,16,25,17|12,9,7,12|6|1.3|1.2
lorraine|48.7|6.5|1d|5,15,25,15|12,10,11,11|7|2|0.7
burgundy|47|4.5|1d|6,15,26,16|11,10,9,11|7|2.2|0.7
lyon|45.7|4.9|1d|6,17,28,17|9,9,7,10|7|1.6|1
auvergne|45.4|3.4|1d|7,14,26,17|7,10,8,8|9|1|0.9
alps|45.9|6.1|1d|4,14,27,16|11,11,11,11|8|1.2|0.6
toulouse|43.6|1.5|1d|10,17,28,20|9,10,5,8|7|1|1.3
pau|43.3|-0.4|1d|11,16,26,20|11,13,8,11|7|0.8|0.7
marseille|43.3|5.4|1d|12,18,30,21|5,6,1,6|6|0.2|2.3
nice|43.7|7.3|1d|13,17,27,21|6,7,2,7|4|0.1|0.7
corsica|42.4|9.2|1d|14,18,29,23|7,7,1,8|6|0.2|1.5
hamburg|53.6|10|1d|4,13,23,13|13,9,12,12|5|2|1.4
baltic|54.2|11.2|1d|3,11,22,13|12,8,10,11|4|2|1.9
berlin|52.5|13.4|1d|3,14,25,14|10,8,9,9|6|1.4|1
saxony|51.1|13.2|1d|3,14,25,14|10,9,10,9|6|1.3|1
rhineruhr|51.4|7|1d|6,15,24,15|13,11,11,12|5|1.4|1
westphalia|51.9|8.4|1d|5,14,24,14|13,11,11,12|6|1.7|1
frankfurt|50|8.6|1d|4,16,26,15|10,8,9,9|6|1.6|0.7
stuttgart|48.7|9.2|1d|4,15,25,15|9,10,11,9|7|1.4|0.6
freiburg|48|7.8|1d|6,16,27,17|9,11,11,10|7|1.2|0.6
munich|48.1|11.6|1d|3,14,25,14|10,11,14,10|8|1.6|0.7
franconia|49.5|11|1d|3,14,25,14|10,9,11,9|8|2|0.6
milan|45.5|9.2|1d|6,18,30,18|6,9,6,8|7|4.2|0.4
turin|45.1|7.7|1d|7,17,29,18|5,9,6,7|8|2.8|0.4
venice|45.4|12|1d|7,17,29,18|6,9,7,7|6|3.8|0.6
bolzano|46.4|11.4|1d|6,20,30,18|4,9,11,7|10|0.7|0.6
trieste|45.7|13.7|1d|8,17,29,19|7,9,6,8|4|0.6|3
bologna|44.5|11.2|1d|7,19,32,20|6,9,5,8|8|3.4|0.4
genoa|44.4|8.9|1d|12,17,27,21|7,8,3,8|4|0.2|1.4
florence|43.8|11.2|1d|11,19,32,22|9,9,3,9|9|1|0.6
rome|41.9|12.5|1d|12,19,31,23|7,8,2,8|8|0.7|0.8
naples|40.8|14.3|1d|13,19,31,23|10,9,2,9|7|0.4|0.9
adriatic|42.6|14|1d|10,17,29,20|7,7,4,7|7|1|1
apulia|41|17|1d|12,18,30,22|7,6,2,6|7|0.7|1.3
calabria|38.9|16.6|1d|13,18,30,23|10,7,1,9|6|0.3|1.5
sicily|37.8|14.3|1d|15,19,31,25|9,6,0.6,8|6|0.2|1.1
cagliari|39.2|9.1|1d|14,19,31,24|7,7,0.6,7|6|0.4|2
amsterdam|52.2|5|1d|6,13,22,15|13,9,11,13|4|1.8|1.8
eastnl|52|6.3|1d|5,14,23,15|12,9,11,12|6|2.2|1.2
frisia|53.1|6.2|1d|5,12,21,14|13,9,11,13|5|2.2|2
brussels|50.9|4.4|1d|6,14,23,15|13,10,11,12|5|1.8|1.2
flanders|51.1|3.2|1d|6,13,22,15|13,10,10,13|4|1.8|1.8
ardennes|50.5|5.8|1d|4,13,22,14|14,11,12,12|6|2|1
istanbul|41|29|3|9,16,29,20|12,8,3,9|5|0.8|1.7
ankara|39.9|32.9|3|4,17,31,20|9,9,3,6|12|1.6|0.8
izmir|38.4|27.1|3|13,21,34,24|9,6,0.6,5|8|0.3|1.4
antalya|36.8|31|3|15,21,35,27|10,5,0.4,5|8|0.1|0.7
trabzon|41|40|3|11,16,27,21|13,13,11,14|4|0.5|0.8
southeastturkey|37.3|38.8|3|8,20,38,25|10,8,0.3,4|11|0.6|0.7
erzurum|39|42|3|-3,12,28,16|11,13,4,8|13|1.2|0.7
athens|38|23.7|2d|13,20,34,24|9,6,1,6|7|0.2|1.3
thessaloniki|40.6|22.9|2d|10,20,33,22|6,7,3,6|8|1.2|1
crete|35.3|25.1|2d|15,20,29,24|12,5,0.1,6|5|0.1|1.9
cyprus|34.9|33|2d|17,23,34,28|9,4,0.1,4|8|0.3|1.1
nicosia|35.2|33.4|2d|16,25,37,29|8,4,0.4,4|11|0.5|0.9
prague|50.1|14.4|1d|2,14,25,14|10,9,11,8|8|1.7|0.9
moravia|49.4|17.4|1d|1,15,26,14|10,10,12,9|8|1.8|0.8
copenhagen|55.7|12.4|1d|3,11,22,13|11,8,10,11|5|1.4|1.8
jutland|56.1|9|1d|3,11,21,12|13,9,11,14|5|1.5|2
oslo|59.7|10.7|1d|0,10,23,10|9,8,11,10|7|1.4|0.6
bergen|60.4|5.3|1d|5,10,19,11|20,15,17,21|4|0.8|1.6
trondheim|63.2|9|1d|1,8,18,9|14,12,14,16|5|0.7|1.5
northnorway|68.5|16.5|1d|-1,4,15,6|15,13,14,18|3|0.4|2
stockholm|59.3|18|1d|1,10,24,10|9,6,10,9|6|1.3|1
gothenburg|57.6|12.3|1d|3,11,22,12|13,9,12,14|5|1.3|1.6
malmo|55.8|13.4|1d|3,12,22,13|11,8,10,11|5|1.4|1.8
helsinki|60.3|24.5|2d|-2,9,22,9|11,8,10,12|6|1.4|1.2
ostrobothnia|63.5|23.5|2d|-4,7,21,7|10,7,10,11|7|1.2|1.2
vienna|48.2|16.4|1d|4,16,27,16|8,8,9,7|7|1.4|1.5
graz|47.1|15.4|1d|4,16,27,16|5,9,12,8|8|2.6|0.4
salzburg|47.8|13|1d|3,14,25,15|11,13,16,11|8|1.2|0.6
tyrol|47.2|10.5|1d|4,16,25,16|9,10,16,9|10|0.7|1.1
zurich|47.4|8.5|1d|4,14,25,14|10,11,12,10|7|2.2|0.7
geneva|46.2|6.5|1d|5,15,27,16|10,9,9,10|8|2|1
valais|46.2|7.4|1d|4,17,28,17|7,6,8,6|11|0.5|1
lugano|46|9|1d|7,16,28,17|6,11,11,9|6|0.4|0.5
warsaw|52.2|21|1d|1,14,25,13|11,9,10,9|7|1.6|1
krakow|50.2|19.7|1d|1,14,25,14|11,10,12,9|8|2.4|0.6
poznan|52|17|1d|3,14,25,14|11,8,11,9|7|1.6|1.1
szczecin|53.4|14.6|1d|3,13,24,14|11,8,10,10|6|1.6|1.2
zagreb|45.7|16.5|1d|5,17,28,17|8,10,9,9|9|2.6|0.5
dalmatia|44|15.5|1d|11,18,30,21|10,9,4,9|5|0.2|2
kyiv|50.3|31|2d|-1,14,26,13|10,8,10,8|7|1.6|1
lviv|49.4|25|2d|0,14,24,14|12,11,13,10|8|1.6|1
blacksea|45.5|30|2d|3,13,28,17|7,6,6,6|5|1.7|1.7
dnipro|48.8|35|2d|-1,14,29,14|9,7,7,7|8|1.7|1.2
budapest|47.4|19|1d|3,17,28,17|7,7,8,7|8|1.8|0.8
eastplain|47.8|21.8|1d|2,17,28,17|8,8,9,7|9|2|0.8
bucharest|44.6|26|2d|3,18,31,19|7,7,7,6|10|2|0.8
transylvania|46.6|24|2d|1,16,26,16|8,10,11,7|11|2|0.4
baku|40.4|49.5|4|7,16,31,20|6,5,1,6|5|1|2.8
kura|40.4|47|4|7,19,34,22|5,8,3,6|9|1|0.8
belgrade|44.8|20.5|1d|5,18,29,18|9,9,7,7|8|1.6|1
sofia|42.9|24.5|2d|4,17,29,18|7,8,7,6|10|1.8|0.7
sarajevo|43.6|18.5|1d|5,16,29,18|10,10,6,9|9|1.8|0.7
ljubljana|46.1|15|1d|4,16,28,16|7,11,12,10|9|3|0.4
bratislava|48.2|17.1|1d|3,17,28,16|8,7,8,7|7|1.4|1.4
chisinau|46.9|29.2|2d|1,16,29,16|7,7,7,6|9|1.8|1
reykjavik|64.1|-21.9|0|3,6,14,7|14,12,10,15|3|0.6|2.6
gibraltar|36.1|-5.4|1d|16,20,28,23|8,6,0.3,6|3|0.8|2.6
telaviv|32.3|34.8|2d|18,24,30,28|10,3,0,3|5|0.3|1
yerevan|40.2|44.5|4|2,19,34,21|7,10,3,6|12|1.4|0.8
almaty|43.2|76.9|5|0,17,31,17|8,10,8,7|10|1.6|0.4
astana|51.2|71.4|5|-10,11,27,10|11,7,10,10|9|1.2|2
moscow|55.8|37.6|3|-4,12,25,9|14,9,12,11|6|1.4|0.8
rabat|34|-6.8|1|17,21,27,25|8,7,0.3,6|5|1|1.2
casablanca|33.6|-7.6|1|17,20,26,24|7,6,0.3,5|3|1|1.2
marrakesh|31.6|-8|1|18,25,38,28|5,5,0.8,4|12|0.2|0.8
tunis|36.8|10.2|1|15,21,33,26|11,8,1,8|8|0.6|1.5
cairo|30|31.2|2d|19,28,35,30|2,0.6,0,0.5|8|1.2|1.2
alexandria|31.2|29.9|2d|18,24,30,28|9,2,0,2|4|0.5|1.5
dakar|14.7|-17.3|0|25,25,30,31|0.1,0.1,7,4|4|0.1|1.8
nairobi|-1.3|36.8|3|26,25,22,26|5,15,3,8|8|0.7|0.7
kampala|0.3|32.6|3|29,28,27,28|6,15,8,13|7|0.5|0.6
daressalaam|-6.8|39.3|3|32,30,29,31|7,17,4,5|5|0|1
johannesburg|-26.2|28|2|26,21,17,25|14,7,1,9|9|0.3|0.9
newyork|40.7|-74|-5d|4,16,29,18|10,11,10,9|5|0.8|1.4
boston|42.2|-71.2|-5d|3,13,28,17|11,11,9,10|6|0.8|1.5
philadelphia|39.9|-75.2|-5d|5,18,31,19|10,11,10,8|6|0.8|1.1
washington|38.9|-77|-5d|6,19,32,20|10,10,10,8|6|0.8|0.9
charlotte|35.2|-80.8|-5d|11,22,32,22|10,9,11,7|7|0.6|0.7
atlanta|33.7|-84.4|-5d|11,23,32,23|11,9,12,7|7|0.6|0.7
orlando|28.5|-81.4|-5d|22,28,33,29|7,6,18,8|6|0.8|0.8
miami|25.9|-80.2|-5d|24,28,33,30|7,6,17,13|3|0.1|1.2
nashville|36.2|-86.8|-6d|9,22,32,22|11,11,10,8|7|0.8|0.7
ohio|39.5|-83.7|-5d|3,17,30,18|13,13,11,9|7|0.8|1
chicago|41.8|-87.7|-6d|0,15,29,17|11,12,9,10|6|0.8|1.8
stlouis|38.6|-90.2|-6d|5,20,32,20|9,11,9,8|7|0.6|1
minnesota|45|-93.2|-6d|-4,14,29,14|9,11,10,9|8|0.8|1.1
kansascity|39.1|-94.6|-6d|4,19,32,20|6,11,9,8|8|0.6|1.4
dallas|33|-97|-6d|14,25,36,26|7,8,5,7|7|0.5|1.5
austin|30.3|-97.7|-6d|17,27,36,28|8,7,5,7|8|0.8|1
houston|29.8|-95.4|-6d|18,27,35,28|10,7,10,8|6|1.4|0.9
colorado|39.8|-104.9|-7d|8,17,33,19|4,9,8,5|12|0.4|1.3
saltlake|40.6|-111.9|-7d|3,17,35,18|10,10,5,7|11|1.4|0.9
seattle|47.6|-122.3|-8d|8,15,26,16|18,14,5,13|6|1.2|0.8
portland|45.5|-122.7|-8d|8,17,28,18|18,15,4,13|7|1.2|0.7
vancouver|49.3|-123.1|-8d|7,13,23,14|19,14,7,15|5|1|0.8
sanfrancisco|37.4|-122|-8d|15,20,28,24|10,5,0.2,3|7|0.8|1.3
losangeles|34|-118.3|-8d|20,22,28,26|6,3,0.3,2|6|0.7|0.6
sandiego|32.7|-117.2|-8d|19,20,24,24|6,4,0.4,3|4|0.9|0.7
toronto|43.6|-79.4|-5d|0,11,27,14|14,12,10,12|5|0.8|1.4
montreal|45.5|-73.6|-5d|-5,11,27,13|17,12,12,13|6|0.6|1.2
mexicocity|19.4|-99.1|-6|22,27,24,23|2,6,20,8|9|0.6|0.6
toluca|19.3|-99.7|-6|19,23,20,20|2,7,20,9|11|1|0.7
bajio|21|-101.2|-6|22,30,27,26|2,2,14,5|11|0.4|0.7
guadalajara|20.7|-103.4|-6|25,32,28,28|2,1,20,5|10|0.3|0.6
monterrey|25.7|-100.3|-6|21,30,35,28|5,5,5,7|8|0.8|0.9
northmexico|30.5|-108|-7d|15,27,35,26|4,2,9,4|13|0.2|1.6
laguna|25.5|-103.4|-6|21,32,34,29|2,2,5,3|11|0.2|1.3
tijuana|32.5|-117|-8d|19,20,25,24|6,3,0.3,2|5|1.1|0.7
rio|-22.9|-43.2|-3|31,29,26,28|13,9,6,11|4|0.4|0.8
saopaulo|-23.6|-46.6|-3|28,26,22,26|17,8,6,12|6|1|0.7
paulistainland|-21.5|-48.8|-3|31,29,27,32|17,6,3,9|8|0.3|0.7
santoscoast|-24|-46.3|-3|31,28,24,27|18,13,10,15|4|0.6|0.7
belohorizonte|-19.9|-43.9|-3|28,28,26,29|18,6,1,10|7|0.3|0.8
portoalegre|-30|-51.2|-3|31,26,20,25|11,9,11,11|6|1.6|1.2
curitiba|-25.5|-50|-3|27,23,20,24|17,9,9,14|7|2.4|0.8
bahia|-13|-38.5|-3|30,29,27,29|10,18,21,11|3|0.1|1.4
pernambuco|-8.6|-35.2|-3|31,30,28,30|9,17,22,7|4|0|1.6
fortaleza|-3.7|-38.5|-3|31,30,31,32|11,20,6,1|4|0|2.2
goias|-16|-49.3|-3|30,30,30,33|20,9,0.6,13|9|0.1|0.7
belem|-1.5|-48.5|-3|31,31,32,32|24,25,17,14|5|0|0.5
buenosaires|-34.6|-58.4|-3|30,23,15,23|9,8,7,10|6|1.4|1.2
laplata|-34.9|-57.9|-3|29,22,14,21|9,8,7,10|6|1.6|1.3
rosario|-32.5|-60.7|-3|31,24,16,25|9,8,5,9|8|1.5|1
cordobaarg|-31.4|-64.2|-3|31,24,18,27|12,6,2,8|9|0.4|1.2
mendoza|-32.9|-68.8|-3|32,23,15,26|6,3,3,4|10|0.4|0.8
sanjuan|-31.5|-68.5|-3|35,25,17,29|4,2,1,2|12|0.1|1.4
northargentina|-27|-65|-3|32,26,21,31|14,8,2,8|9|0.6|0.7
mardelplata|-38|-57.6|-3|26,20,12,18|9,9,8,10|7|1.6|1.9
patagonia|-40|-66|-3|30,21,12,22|4,3,4,4|10|0.4|2.6
santiago|-33.4|-70.6|-4|30,23,15,23|0.3,2,6,2|11|1.6|0.4
concepcion|-36.8|-73|-4|23,18,13,17|2,7,15,7|6|1.4|1.6
chilecoast|-32.5|-71.4|-4|22,19,16,18|0.3,2,6,1|5|1.4|1.1
atacama|-28|-70.4|-4|26,23,19,22|0.1,0.2,0.7,0.1|9|0.7|0.9
bogota|4.6|-74.1|-5|20,19,19,19|6,17,15,17|7|1.2|0.7
medellin|6.2|-75.6|-5|27,27,28,26|9,18,14,21|7|0.3|0.4
cali|3.4|-76.5|-5|30,30,31,29|7,13,6,13|7|0.1|0.7
caribbeancolombia|10.6|-75|-5|31,32,32,31|0.6,3,9,15|4|0|2
bucaramanga|7.5|-72.8|-5|28,28,28,28|5,14,12,15|5|0.2|0.7
pasto|1.2|-77.3|-5|18,18,17,18|12,16,12,15|8|1|1
quito|-0.6|-78.5|-5|19,19,19,20|10,17,4,12|9|1|0.7
guayaquil|-2.5|-79.9|-5|31,32,29,29|12,15,0.6,0.4|6|0.1|0.7
cuenca|-3|-79|-5|21,21,19,21|10,16,9,12|9|0.7|0.7
lima|-12.1|-77|-5|26,25,19,20|0.7,0.2,1,0.4|3|2.4|0.7
andesperu|-13|-72.5|-5|19,20,20,21|18,8,1,8|13|0.4|0.7
arequipa|-16.4|-71.5|-5|22,22,22,23|6,1,0.1,0.2|13|0|0.9
piura|-5.2|-80.6|-5|33,32,28,29|4,3,0.1,0.3|8|0|1.4
lapaz|-16.5|-68.1|-4|15,15,14,17|21,9,2,9|11|0.4|1
santacruzbolivia|-17.8|-63.2|-4|31,28,25,31|14,9,5,9|7|0.5|1.9
cochabamba|-17.4|-66.1|-4|25,26,25,28|16,4,1,4|13|0|0.7
caracas|10.5|-66.9|-4|27,28,27,28|4,7,14,13|6|0.2|0.6
venezuelacoast|10.4|-66|-4|31,32,32,32|1,3,10,9|5|0|1.2
venezuelanandes|8.3|-71.5|-4|24,25,25,25|7,15,13,17|7|0.8|0.5
maracaibo|10.6|-71.6|-4|32,33,35,33|0.4,3,5,10|5|0|1.4
montevideo|-34.9|-56.2|-3|28,22,15,20|8,8,8,9|6|1.7|1.8
asuncion|-25.3|-57.6|-3|34,29,24,31|11,9,5,10|7|0.7|0.9
tokyo|35.7|139.7|9|10,19,30,22|5,11,12,12|5|0.2|1
kanagawa|35.4|139.5|9|10,18,29,22|6,11,12,12|4|0.2|1.2
osaka|34.7|135.4|9|10,20,32,24|6,10,11,9|5|0.2|0.8
nagoya|35.1|137.2|9|10,20,31,23|6,10,13,10|6|0.2|1.1
hiroshima|34.5|133|9|10,19,31,24|6,10,11,7|6|0.4|0.7
kyushu|33.2|130.8|9|11,20,32,24|9,10,12,7|5|0.4|0.9
niigata|37.6|138.6|9|5,15,29,20|23,12,13,15|5|0.2|1.9
tohoku|39|140.6|9|5,15,27,19|11,10,14,11|6|0.4|1.2
sapporo|43.1|141.4|9|-1,12,26,17|22,11,10,14|6|0.4|1.1
kofu|35.9|138.8|9|9,20,32,21|3,9,13,10|8|0.3|0.6
seoul|37.5|127|9|2,18,29,20|6,8,17,6|6|0.6|0.8
busan|35.3|128.9|9|8,18,27,22|6,9,14,6|5|0.4|1.4
southkorea|35.8|127.2|9|4,19,31,21|8,9,15,7|8|1|0.7
gangwon|37.8|128.8|9|5,18,28,20|6,8,16,8|6|0.3|1.4
jeju|33.4|126.5|9|9,18,30,23|13,10,13,7|3|0.4|2.4
riyadh|24.7|46.7|3|20,34,44,35|3,4,0,0.3|8|0.2|1.3
jeddah|21.5|39.2|3|29,34,39,36|1,0.4,0.1,0.3|6|0|1.2
easternprovince|26.4|50|3|21,33,43,35|3,2,0,0.2|7|0.8|1.5
qassim|26.4|43.7|3|19,32,44,34|3,4,0,1|11|0.3|1.1
tabuk|28.4|36.6|3|18,29,39,31|1,1,0,1|11|0.1|1.3
abha|18.3|42.6|3|21,25,31,26|2,7,6,1|11|1|1.2
najran|17.5|44.2|3|25,33,40,32|1,3,1,0.2|13|0|0.8
dubai|25.2|55.3|4|24,33,41,35|1.5,1,0,0.1|6|0.8|1
alain|24.2|55.7|4|24,35,45,36|1.5,1,0.4,0.1|10|0.3|1
doha|25.3|51.5|3|22,32,42,35|1.5,1.5,0,0.2|7|0.3|1.5
beijing|39.9|116.4|8|2,21,31,19|2,5,13,5|8|0.8|1
bohai|38.3|120.5|8|2,15,27,20|3,6,12,6|5|0.9|1.6
shenyang|41.8|123.4|8|-5,17,29,16|4,7,14,7|9|0.6|1.2
shanghai|31.2|121.5|8|8,20,33,23|10,11,12,8|5|1.2|1.2
wuhan|32|114|8|8,22,33,23|9,12,11,9|6|1.3|0.7
chengdu|30.2|105|8|9,23,31,21|8,13,15,14|5|2|0.3
shenzhen|22.5|114.1|8|20,26,33,29|7,12,18,6|4|0.6|1
yunnan|24.8|102.8|8|16,24,25,21|5,5,18,11|8|0.3|1.1
mumbai|19.1|72.9|5.5|31,33,30,34|0.1,0.1,24,4|6|0.1|1
kolkata|22.6|88.4|5.5|26,36,33,32|1,3,18,7|7|1.8|0.7
delhi|29.5|76.8|5.5|19,36,35,32|2,2,10,1|9|3.4|0.7
chennai|13.1|80.2|5.5|30,35,36,32|2,1,7,11|5|0|1.1
bengaluru|13|77.6|5.5|28,34,28,28|0.3,4,12,11|7|0.3|0.8
kerala|10|76.3|5.5|32,33,30,31|0.6,7,24,14|5|0|0.6
goa|15.4|73.9|5.5|32,33,29,32|0,0.6,27,6|6|0|0.9
northeastindia|25.9|91.7|5.5|24,31,33,30|2,13,17,7|7|1.6|0.4
sydney|-33.9|151.1|10d|27,23,17,23|12,11,9,11|6|0.4|1.3
newcastleaus|-33|151.6|10d|28,24,17,24|11,11,9,10|6|0.4|1.3
melbourne|-37.8|145|10d|26,20,14,20|8,11,15,13|6|0.8|1.6
brisbane|-27.5|153|10|30,27,22,27|13,11,6,9|6|0.4|0.8
adelaide|-34.9|138.6|9.5d|29,23,15,22|4,8,17,10|7|0.4|1.2
perth|-32|115.9|8|31,26,18,23|2,6,18,9|7|0.4|1.5
wellington|-41.3|174.8|12d|20,17,11,15|8,10,14,12|4|0.4|3
auckland|-36.9|174.8|12d|24,20,15,18|8,11,16,13|4|0.4|1.7
`;

const PLACE_SRC = `
England=london;manchester:manchester|salford|merseyside|liverpool|lancashire|blackburn|blackpool|bolton|preston|wigan|wirral|burnley|accrington|rochdale|oldham|stockport|crewe|cheshire|burslem|stoke|fleetwood|wrexham|shrewsbury|west yorkshire|huddersfield|bradford|morecambe|barrow|leeds|salford;newcastle:tyneside|newcastle|wearside|sunderland|middlesbrough|carlisle|hartlepool|gateshead;midlands:birmingham|black country|west midlands|coventry|leicester|nottingham|derby|burton|walsall|mansfield|northampton|chesterfield|barnsley|sheffield|rotherham|doncaster|cheltenham|wolverhampton|notts|solihull;eastanglia:norwich|ipswich|colchester|cambridge|peterborough|lincoln|hull|grimsby|scunthorpe|boston|york|harrogate;severn:bristol|swansea|newport|cardiff|swindon|bath|forest green;devon:plymouth|exeter|torquay|yeovil;solent:sussex|brighton|dorset|bournemouth|southampton|portsmouth|eastbourne
Scotland=glasgow;edinburgh:edinburgh|dundee|falkirk|west lothian|livingston|dunfermline|raith|kirkcaldy|stenhousemuir|st johnstone|perth|arbroath|alloa|fife;aberdeen:aberdeen|peterhead|montrose;inverness:inverness|ross county|dingwall|elgin
Wales=cardiff
Northern Ireland=belfast
Ireland=dublin;galway:galway|sligo|limerick|cork;belfast:derry
Spain=madrid;castile:burgos|valladolid|leon|zamora|salamanca|miranda|ponferradina|vitoria|albacete|avila;barcelona:barcelona|catalonia|girona|sabadell|tarragona|europa|gerona|lleida;bilbao:bilbao|san sebastian|eibar|pamplona|cantabria|santander|gijon|oviedo|barakaldo|arenas|asturias|irun|getxo;galicia:vigo|coruna|lugo|ferrol|pontevedra|galicia|ourense;valencia:valencia|castellon|villarreal;murcia:murcia|cartagena|alicante|elche|elda;seville:seville|cordoba|merida|badajoz;malaga:malaga|marbella|antequera;cadiz:cadiz|algeciras|ceuta|jerez;granada:granada|jaen;almeria:almeria;zaragoza:zaragoza|huesca|teruel;majorca:majorca|mallorca|ibiza;canaries:gran canaria|las palmas|tenerife;andorra:andorra
Portugal=lisbon;porto:porto|braga|guimaraes|vila do conde|famalicao|vila das aves|moreira|barcelos|arouca|tondela|viseu|chaves|penafiel|felgueiras|feirense|leixoes|vizela|lourosa|amarante|gondomar|academica|coimbra|leiria;algarve:farense|faro|portimonense|algarve;azores:azores|santa clara;madeira:madeira|maritimo|nacional
France=paris;lille:lille|lens|dunkerque|boulogne|valenciennes|amiens|calais;normandy:le havre|havre|rouen|caen;brittany:rennes|brest|lorient|guingamp|concarneau|saint brieuc|briochin;nantes:nantes|angers|laval|le mans|roche|orleans|niort|tours;lorraine:metz|nancy|strasbourg|reims|troyes|thionville|epinal|colmar;burgundy:auxerre|dijon|sochaux|bourg|villefranche|chateauroux|gueugnon;lyon:lyon|grenoble|valence;auvergne:saint etienne|clermont|le puy|puy|rodez;alps:annecy|thonon;toulouse:toulouse|bordeaux|montauban;pau:pau|bayonne;marseille:marseille|montpellier|aubagne|nimes|martigues|istres;nice:nice|monaco|cannes|toulon|hyeres;corsica:bastia|ajaccio
Germany=rhineruhr;hamburg:hamburg|bremen|oldenburg|luneburg|meppen|osnabruck|hannover|havelse|wolfsburg|braunschweig;baltic:kiel|rostock|lubeck;berlin:berlin|cottbus|magdeburg|potsdam;saxony:leipzig|dresden|aue|zwickau|chemnitz|halle|jena|erfurt;westphalia:bielefeld|paderborn|munster|verl|lotte|gutersloh;frankfurt:frankfurt|mainz|darmstadt|wiesbaden|wehen|kaiserslautern|mannheim|saarbrucken|elversberg|offenbach|sandhausen;stuttgart:stuttgart|heidenheim|karlsruhe|kraichgau|hoffenheim|ulm|grossaspach|aalen;freiburg:freiburg;munich:munich|augsburg|ingolstadt|unterhaching;franconia:nurnberg|nuremberg|furth|regensburg|wurzburger|wurzburg|schweinfurt|bayreuth
Italy=rome;milan:milan|bergamo|como|cremona|monza|brescia|lecco|renate|gorgonzola|lumezzane|pergolettese|ospitaletto|busto arsizio|novara|vercelli|mantova|albinoleffe;turin:turin|juventus|alessandria|cuneo;venice:venezia|venice|padova|padua|verona|vicenza|arzignano|belluno|treviso;bolzano:bolzano|trento;trieste:trieste|udine|pordenone;bologna:bologna|parma|modena|emilia|reggio emilia|cesena|ravenna|piacenza|rimini|ferrara|carpi|forli;genoa:genoa|spezia|chiavari;florence:florence|pisa|empoli|carrara|arezzo|pianese|siena|livorno|lucca|grosseto|perugia|terni|ternana|pontedera|gubbio;naples:naples|avellino|benevento|castellammare|salernitana|casertana|campobasso|cava|sorrento;adriatic:pescara|ascoli|pineto|ancona|teramo|pesaro;apulia:bari|lecce|foggia|taranto|monopoli|barletta|brindisi|potenza|altamura|cerignola;calabria:catanzaro|cosenza|crotone|reggio calabria;sicily:palermo|catania|trapani|messina|siracusa;cagliari:cagliari|sassari|torres|sardinia
Netherlands=amsterdam;eastnl:eindhoven|enschede|nijmegen|deventer|almelo|sittard|zwolle|helmond|den bosch|mvv|maastricht|vitesse|arnhem|venlo|roda|kerkrade|graafschap|top oss|oss|emmen|willem|tilburg|waalwijk|psv;frisia:groningen|heerenveen|cambuur|leeuwarden
Belgium=brussels;flanders:bruges|brugge|ghent|gent|waregem|kortrijk|oostende|roeselare|nxt;ardennes:liege|charleroi|la louviere|louviere|limburg|genk|eupen|seraing|virton|francs borains|sint truiden|stvv|hasselt|eisden|lommel
Turkey=istanbul;ankara:ankara|konya|kayseri|sivasspor|sivas|keciorengucu|corum|boluspor|eskisehir;izmir:izmir|manisa|bodrum|mugla|muglaspor|denizli|aydin;antalya:antalya|alanya|adana|mersin|hatay;trabzon:trabzon|rize|rizespor|samsun|ordu|giresun;southeastturkey:gaziantep|amed|diyarbakir|batman|mardin|sanliurfa;erzurum:erzurum|erzurumspor|van|vanspor|igdir|elazig
Greece=athens;thessaloniki:thessaloniki|iraklis|volos|larissa|kavala|serres|levadiakos;crete:crete|ofi|chania
Cyprus=cyprus;nicosia:nicosia|omonia|olympiakos|apoel
Czechia=prague;moravia:ostrava|brno|olomouc|slovacko|zlin|karvina
Denmark=copenhagen;jutland:aarhus|herning|horsens|odense|randers|silkeborg|sonderjyske|viborg|vejle|aalborg|haderslev|esbjerg
Norway=oslo;bergen:bergen|stavanger|start|kristiansand|haugesund;trondheim:trondheim|molde|aalesund|kristiansund;northnorway:bodo|tromso
Sweden=stockholm;gothenburg:gothenburg|boras|halmstad|orgryte|varberg|trollhattan;malmo:malmo|mjallby|kalmar|helsingborg|landskrona
Finland=helsinki;ostrobothnia:oulu|jaro|sjk|seinajoki|vps|vaasa|kups|kuopio
Austria=vienna;graz:graz|hartberg|wolfsberger|klagenfurt;salzburg:salzburg|linz|ried;tyrol:tyrol|altach|lustenau|vorarlberg|innsbruck
Switzerland=zurich;geneva:geneva|lausanne|yverdon;valais:sion;lugano:lugano|bellinzona
Poland=warsaw;krakow:krakow|zabrze|katowice|kielce|gliwice|czestochowa|mielec;poznan:poznan|wroclaw|lubin|lodz;szczecin:szczecin|pogon|gdansk|gdynia
Croatia=zagreb;dalmatia:split|hajduk|rijeka|istra|sibenik|zadar|pula
Ukraine=kyiv;lviv:lviv|rivne|chernivtsi|epicentr|kamianets|zhytomyr|uzhhorod;blacksea:odesa|chornomorets;dnipro:kharkiv|donetsk|kryvbas|kryvyi|zorya|luhansk|cherkasy|dnipro|poltava
Hungary=budapest;eastplain:debrecen|debreceni|nyiregyhaza|kisvarda|szeged|diosgyor|miskolc
Romania=bucharest;transylvania:cluj|csikszereda|miercurea|sepsi|hunedoara|arad|sibiu|brasov|targu mures;blacksea:constanta|farul|galati
Azerbaijan=baku;kura:agdam|araz|naxcivan|imisli|qebele|gabala|turan|tovuz|samaxi|kapaz|ganja
Serbia=belgrade
Bulgaria=sofia
Bosnia=sarajevo
North Macedonia=sofia
Kosovo=sofia
Slovenia=ljubljana
Slovakia=bratislava
Moldova=chisinau
Iceland=reykjavik
Gibraltar=gibraltar
Israel=telaviv
Armenia=yerevan
Kazakhstan=almaty;astana:astana
Russia=moscow
Morocco=rabat;casablanca:casablanca|wydad|raja;marrakesh:marrakesh;gibraltar:tangier
Tunisia=tunis
Algeria=tunis
Egypt=cairo;alexandria:alexandria
Senegal=dakar
Kenya=nairobi
Uganda=kampala
Tanzania=daressalaam
South Africa=johannesburg
USA=chicago;newyork:new york|new jersey;boston:new england|boston;philadelphia:philadelphia;washington:washington|dc|baltimore;charlotte:charlotte;atlanta:atlanta;orlando:orlando;miami:miami;nashville:nashville;ohio:columbus|cincinnati;stlouis:st louis;minnesota:minnesota;kansascity:kansas city|kc;dallas:dallas;austin:austin|san antonio;houston:houston;colorado:colorado|denver;saltlake:salt lake;seattle:seattle;portland:portland;vancouver:vancouver;sanfrancisco:san jose|san francisco;losangeles:los angeles|angeles;sandiego:san diego;toronto:toronto;montreal:montreal
Canada=toronto;vancouver:vancouver;montreal:montreal
Mexico=mexicocity;toluca:toluca|pachuca;bajio:leon|queretaro|san luis|necaxa|aguascalientes|puebla;guadalajara:guadalajara|atlas|chivas;monterrey:monterrey|tigres;northmexico:juarez;laguna:santos laguna|torreon;tijuana:tijuana
Brazil=saopaulo;rio:rio;paulistainland:mirassol|novorizontino|limeira|ferroviaria|botafogo sp|braganca|londrina|maringa;santoscoast:santos;belohorizonte:belo horizonte;portoalegre:porto alegre|caxias;curitiba:coritiba|paranaense|chapecoense|criciuma|operario|curitiba|florianopolis|avai;bahia:salvador;pernambuco:recife|nautico|crb|santa cruz|maceio;fortaleza:fortaleza|ceara;goias:goias|goianiense|vila nova|cuiaba|brasilia;belem:remo|paysandu|belem|manaus|amazonas
Argentina=buenosaires;laplata:la plata|gimnasia plata|varela|quilmes|arsenal sarandi|ciudad bolivar;rosario:rosario|santa fe|colon|patronato|rafaela|junin;cordobaarg:cordoba|instituto|talleres|belgrano|estudiantes rio;mendoza:mendoza|maipu;sanjuan:san juan;northargentina:tucuman|santiago del estero|central norte|chaco|gimnasia tiro|mitre|salta;mardelplata:mar del plata;patagonia:madryn|cipolletti|neuquen
Chile=santiago;concepcion:concepcion|huachipato|nublense|temuco|talca;chilecoast:calera|vina|everton|limache|coquimbo|serena|valparaiso;atacama:cobresal|copiapo|antofagasta|iquique|calama
Colombia=bogota;medellin:medellin|nacional|envigado|aguilas doradas|once caldas|pereira|quindio|armenia|tolima|manizales|ibague;cali:cali|tulua;caribbeancolombia:junior|barranquilla|cartagena|alianza|santa marta|monteria;bucaramanga:bucaramanga|cucuta|llaneros;pasto:pasto
Ecuador=quito;guayaquil:guayaquil|emelec|catalonia|barcelona|orense|octubre|libertad|manta|leones;cuenca:cuenca|loja
Peru=lima;andesperu:cusco|cienciano|garcilaso|cajamarca|huancayo|tarma|chankas|comerciantes|ayacucho;arequipa:melgar|arequipa|moquegua;piura:grau|piura|trujillo|chiclayo|juan pablo
Bolivia=lapaz;santacruzbolivia:blooming|oriente|guabira|santa cruz|gv san|real santa cruz;cochabamba:aurora|wilstermann|universitario|cochabamba|sucre|independiente|tomayapo|san antonio
Venezuela=caracas;venezuelacoast:guaira|puerto cabello|anzoategui|monagas|portuguesa|carabobo|zamora;venezuelanandes:merida|tachira|trujillanos;maracaibo:zulia|zuliano|maracaibo
Uruguay=montevideo
Paraguay=asuncion
Japan=tokyo;kanagawa:yokohama|kawasaki|hiratsuka|machida|shonan|shizuoka|fujieda|iwata|chiba;osaka:osaka|kobe|kyoto|tokushima|imabari|ehime;nagoya:nagoya|gifu;hiroshima:hiroshima|okayama|yamaguchi;kyushu:fukuoka|tosu|oita|nagasaki|miyazaki|kumamoto|kagoshima|kitakyushu;niigata:niigata|toyama|kanazawa;tohoku:sendai|yamagata|akita|hachinohe|iwaki|iwate|morioka;sapporo:sapporo|hokkaido;kofu:kofu|matsumoto|nagano|tochigi
South Korea=seoul;busan:busan|ulsan|pohang|gimhae|gyeongnam;southkorea:daejeon|jeonju|daegu|gwangju|gimcheon|jeonnam|cheonan|cheongju|asan|chungbuk|chungnam;gangwon:gangwon;jeju:jeju
Saudi Arabia=riyadh;jeddah:jeddah|wehda|mecca|medina|al ula|ula;easternprovince:khobar|dammam|saihat|al hasa|adalah|hajer|qadisiya|khaleej;qassim:buraidah|ar rass|unaizah|bukiryah|raed|tai|jabalain|hazm|hail;tabuk:tabuk|jandal|orobah|neom;abha:abha|khamis mushait;najran:najran|okhdood
UAE=dubai;alain:ain|dhafra
Qatar=doha
Kuwait=doha
Bahrain=doha
Iran=baku
Iraq=riyadh
Jordan=telaviv
China=beijing;bohai:dalian|qingdao|shandong|jinan;shenyang:liaoning|shenyang|changchun;shanghai:shanghai|zhejiang|hangzhou|nanjing|suzhou;wuhan:wuhan|henan|changsha;chengdu:chengdu|chongqing;shenzhen:shenzhen|guangzhou|meizhou;yunnan:yunnan|kunming
India=mumbai;kolkata:bengal|mohun|kolkata|jamshedpur|odisha|bhubaneswar|mohammedan;delhi:delhi|punjab|kashi;chennai:chennaiyin|chennai|hyderabad;bengaluru:bengaluru;kerala:kerala|kozhikode;goa:goa|churchill;northeastindia:northeast|shillong|aizawl
Australia=sydney;newcastleaus:newcastle|central coast;melbourne:melbourne|western united;brisbane:brisbane;adelaide:adelaide;perth:perth;wellington:wellington;auckland:auckland
New Zealand=auckland;wellington:wellington
`;

const nums = (s) => s.split(",").map(Number);

export const STATIONS = Object.fromEntries(
  STATION_SRC.trim().split("\n").map((l) => {
    const [key, lat, lon, clock, high, wet, drop, fog, wind] = l.split("|");
    return [key, { key, lat: Number(lat), lon: Number(lon), utc: parseFloat(clock), dst: clock.endsWith("d"), high: nums(high), wet: nums(wet), drop: Number(drop), fog: Number(fog), wind: Number(wind) }];
  }),
);

/** country → { def, at: [[station key, [towns]], …] } */
export const PLACES = Object.fromEntries(
  PLACE_SRC.trim().split("\n").map((l) => {
    const cut = l.indexOf("=");
    const [def, ...rest] = l.slice(cut + 1).split(";");
    return [l.slice(0, cut), { def, at: rest.map((x) => { const [k, towns] = x.split(":"); return [k, towns.split("|")]; }) }];
  }),
);

/** Other spellings of the countries above (nationalities, tournament hosts). */
export const COUNTRY_ALIAS = {
  "Türkiye": "Turkey", "Czech Republic": "Czechia", "Republic of Ireland": "Ireland", "United States": "USA", "Korea Republic": "South Korea", "China PR": "China",
  "United Arab Emirates": "UAE", "Bosnia and Herzegovina": "Bosnia", "Bosnia & Herzegovina": "Bosnia", Holland: "Netherlands",
};
