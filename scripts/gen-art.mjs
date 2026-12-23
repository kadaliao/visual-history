#!/usr/bin/env node
/**
 * 生成 public/img 下的全部插画。可重复运行：已有 webp 的跳过，已有原图的只重新转码。
 *
 *   node scripts/gen-art.mjs                 全部
 *   node scripts/gen-art.mjs peaks deco      只做某几组
 *   node scripts/gen-art.mjs relic/r-qh2 --force   重画某一张（旧原图改名留底）
 *   node scripts/gen-art.mjs --webp          不调用接口，只把 art/raw 重新转成 webp
 *   node scripts/gen-art.mjs --sheet         拼联系表 art/raw/contact-*.png
 *
 * 需要本机图片网关（默认 127.0.0.1:3425）、cwebp 与 ImageMagick。
 * art/raw/calls.json 记着累计调用次数，超过 ART_MAX_CALLS（默认 85）就停。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const RAW = join(ROOT, 'art/raw')
const OUT = join(ROOT, 'public/img')
const API = process.env.ART_API ?? 'http://127.0.0.1:3425/v1/images/generations'
const MODEL = 'gpt-image-2.6-sunburst'
const MAX_CALLS = Number(process.env.ART_MAX_CALLS ?? 85)
const CONCURRENCY = 4

const CLEAN = 'No text, no lettering, no seal stamps, no watermark, no signature, no frame.'

// ---------- 山峰 ----------
const PEAK = (shape) =>
  `A single isolated mountain cut-out in the style of the Northern Song blue-green handscroll "A Thousand Li of Rivers and Mountains" (Qianli Jiangshan Tu). ${shape} ` +
  `Mineral azurite blue on the upper ridges, malachite green on the middle slopes, warm ochre fading in at the foot. Every ridge line is traced with a fine powdered-gold contour. ` +
  `Soft layered folds, subtle texture strokes, faint silk weave in the paint, flat traditional perspective, no cast shadow. ` +
  `The bottom edge is a nearly straight, level horizontal line so it can stand on a plane. The whole mountain is visible with a small margin on every side. ` +
  `Fully transparent background, crisp clean silhouette, no sky, no mist outside the silhouette, no ground plane. No trees, no houses, no people, no boats. ${CLEAN}`

const W = '1536x1024', H = '1024x1536', S = '1024x1024'
const peaks = [
  ['p01', H, 'One towering main peak, tall and narrow-shouldered, about 1.4 times as tall as wide, rising in stacked folds to a rounded blue summit with small foothills at its feet.'],
  ['p02', S, 'A twin-peaked mountain: two distinct summits of unequal height, the left one taller, joined by a deep saddle.'],
  ['p03', W, 'A flat-topped mesa: a broad level tableland summit with vertical cliff faces below it and gentle skirts, about 1.6 times as wide as tall.'],
  ['p04', W, 'A long low chain of soft rolling hills, five or six rounded green mounds overlapping, very wide and low, about 2.5 times as wide as tall.'],
  ['p05', H, 'A steep precipitous peak, taller than wide, with one slender white waterfall dropping down a cleft in its centre in two steps and ending inside the mountain foot.'],
  ['p06', W, 'A deep stack of layered ranges: four receding tiers of ridges one behind another, the rear ones bluest and highest, about 1.5 times as wide as tall.'],
  ['p07', H, 'A solitary strange rock pinnacle: a slender leaning stone pillar with an overhanging top and a narrow waist, about twice as tall as wide, on a small ochre base.'],
  ['p08', S, 'A mountain with grottoes: a rounded massif pierced by a large natural stone arch and two smaller dark cave hollows, with folded rock around the openings. The large arch is see-through to the transparent background.'],
  ['p09', W, 'A massive broad heavy mountain, wide shoulders, one dome-like summit, calm and weighty like a seated figure, about 1.5 times as wide as tall.'],
  ['p10', S, 'A cluster of seven sharp needle-like peaks of different heights packed closely together like bamboo shoots, tallest off-centre.'],
].map(([n, size, shape]) => ({ id: `peaks/${n}`, size, alpha: true, max: 1024, q: 84, prompt: PEAK(shape) }))

const tex = [{
  id: 'tex/silk', size: S, alpha: false, max: 1024, q: 80, square: true,
  prompt: `Flat, evenly lit scan of a blank piece of aged Song-dynasty painting silk, uniform warm tan-beige colour close to hex #d8c49a. Extremely fine regular plain weave of horizontal and vertical threads, very low contrast, tiny natural slubs, uniform from edge to edge so it can tile seamlessly. No vignette, no stains, no folds, no cracks, no pattern, no picture, no border. Square. ${CLEAN}`,
}]

// ---------- 点景 ----------
const DECO = (what) =>
  `${what} Painted as a small accent element from a Northern Song blue-green landscape handscroll (Qianli Jiangshan Tu manner): fine ink outline, mineral azurite and malachite pigments, ochre, touches of powdered gold line, faint silk weave in the paint, flat traditional perspective, no cast shadow. ` +
  `Isolated single cut-out on a fully transparent background, crisp clean edges, whole subject visible with a small margin. No ground plane, no sky, no people. ${CLEAN}`
const deco = [
  ['pine', H, 'One old Chinese pine tree with a bent, twisting ochre-brown trunk, scaly bark, and flat horizontal cloud-like pads of malachite-green needles.'],
  ['pavilion', S, 'One small open Song-dynasty pavilion with four slender vermilion columns, a hip-and-gable grey-blue tiled roof with gently upturned eaves, low railing and a stone platform, three-quarter view.'],
  ['boat', W, 'One wooden Song-dynasty river boat seen from the side, with an arched woven-bamboo awning amidships, a long stern oar, empty deck, no water, no sail, no flag. Horizontal composition.'],
  ['cranes', W, 'Two red-crowned cranes in flight, white bodies, black flight-feather tips, black necks, a red patch on the crown, long legs trailing, wings spread, one slightly ahead of the other. Horizontal composition.'],
  ['pagoda', H, 'One tall slender seven-storey Song-dynasty octagonal brick-and-wood pagoda, tiers of tiled eaves shrinking upward, gilded spire finial, stone base, straight and vertical.'],
  ['cloud1', W, 'One long horizontal drifting band of traditional Chinese clouds with ruyi-shaped curled heads, drawn in fine contour line, opaque shell-white filled with pale azurite shading along the curls and thin gold edge lines, about 3 times as wide as tall, tapering at both ends. No mountain.'],
  ['cloud2', W, 'One horizontal cluster of traditional Chinese auspicious clouds, three curled ruyi heads bunched at the left and a long flowing tail trailing to the right, fine contour line, opaque shell-white with pale malachite shading and thin gold edge lines, about 2.5 times as wide as tall. No mountain.'],
  ['bridge', W, 'One wooden arched "rainbow bridge" like the one in the Song scroll Along the River During the Qingming Festival: a single wide span of interlocking timber beams without piers, wooden railings, short stone abutments at both ends, side view, empty, the opening under the arch is transparent. Horizontal composition.'],
].map(([n, size, what]) => ({ id: `deco/${n}`, size, alpha: true, max: 768, q: 84, prompt: DECO(what) }))

// ---------- 时代横幅 ----------
const ERA = (medium, scene) =>
  `Extra-wide horizontal banner, 3:1 aspect ratio, full-bleed painting. ${medium} Scene: ${scene} ` +
  `Main subject in the central third, quieter areas towards all edges so the picture can be cropped. It must look like an authentic work of that period and medium, with real material texture, not a modern digital illustration. No readable writing anywhere, no seal stamps, no watermark, no signature, no border, no frame, no flags, no emblems.`
const era = [
  ['pre', 'Neolithic Chinese art: painted in black and iron-red mineral pigment on burnished orange Yangshao pottery clay, combined with pecked prehistoric rock-art silhouettes, rough ochre stone texture.',
    'a village on a river bank at dawn: round thatched semi-subterranean houses, small stick-like figures planting millet and rice, firing pots at a kiln, fishing with nets, dogs and pigs, deer on the hills; no hanging racks, no maize; painted fish motifs and bold swirling Majiayao water spirals flow through the middle as the great river, a sun disc above.'],
  ['xsz', 'Shang and Western Zhou bronze art rendered as an ink rubbing: patinated green bronze relief and charcoal-black rubbing texture on pale paper, fine squared thunder-spiral ground, crisp cast lines.',
    'a grand ritual procession in flat relief: in the centre a large four-legged square bronze ding vessel flanked by two symmetrical taotie masks and kui dragons; at both sides small profile figures of nobles in robes carrying vessels, a two-horse chariot with spoked wheels, craftsmen pouring molten bronze.'],
  ['cq', 'Chu state lacquer painting of the Warring States period: vermilion, ochre-yellow and touches of gold on deep glossy black lacquer, fluid sinuous line as in Chu silk paintings.',
    'a line of swift horse chariots with standing drivers in tall caps and long robes galloping past wind-blown trees; in the centre two robed scholars face each other in debate under a willow; phoenixes and coiling cloud-dragons weave through the sky; at the edge a smith with an iron plough and an ox.'],
  ['qh', 'Han dynasty art: combination of Han pictorial stone relief composition (flat silhouettes in registers) with the rich cinnabar, brown and mineral blue palette of the Mawangdui silk paintings, on aged brown silk.',
    'an imperial envoy caravan leaving a gate-tower with twin que towers: horse carriages with parasol canopies, riders, a file of Bactrian camels carrying silk bales westward towards stylised mountains; a watchtower and long wall on the ridge; a red sun with a crow and a crescent moon with a toad high on either side.'],
  ['wj', 'Northern and Southern Dynasties painting: tomb-mural pigments on lime plaster mixed with the delicate gossamer line of the Nymph of the Luo River scroll, trees like spread fans, hills smaller than people, faded earth red, malachite and white.',
    'gentle nobles in broad flowing robes and floating ribbons sit beneath ginkgo and willow trees playing a qin; beside a winding river a boat carries families southward; on the right a rock cliff with a large seated Buddha in a carved grotto niche; on the left armoured horsemen of the northern steppe ride quietly.'],
  ['st', 'Tang dynasty Dunhuang Mogao cave mural: mineral azurite, malachite, cinnabar, oxidised dark flesh tones and lead white on cracked clay plaster, with small losses in the pigment.',
    'a splendid Chang\'an palace terrace with pavilions and galleries in symmetrical view; in the centre a whirling dancer on a round carpet with musicians holding pipa, konghou harp and flutes; foreign merchants with camels and horses arriving from the right; canal boats arriving from the left; flying apsaras with long ribbons above.'],
  ['ls', 'Song dynasty academy handscroll painting: fine ruled-line architecture and tiny busy figures like Along the River During the Qingming Festival, blended with blue-green mountains in the distance, ink and light colour on aged tan silk. The central Rainbow Bridge is a single clear-span woven timber arch rising straight from stone abutments on both banks, with completely open water beneath it: NO piers, NO posts, NO vertical columns under or beside the arch.',
    'a lively canal city at dusk: a great arched timber bridge over the river crowded with people, cargo boats with lowered masts, tea houses, wine shops with lanterns lit, street stalls, porters, oxcarts, a camel; far blue-green mountains and a small group of northern horsemen beyond the city wall.'],
  ['yu', 'Yuan dynasty art: one continuous painting in cobalt blue underglaze on glossy white porcelain glaze, with cobalt "heaped and piled" dark spots, merging into dry-brush literati ink landscape on paper.',
    'grassland and farmland in one picture: on the left Mongol riders, round felt gers and herds of horses; in the centre a relay rider gallops past a post-station along a river with grain ships; on the right sparse literati trees, a hut and misty low hills, and a tall astronomical observatory platform; scrolling peony tendrils melt into the clouds.'],
  ['mi', 'Late Ming multi-block colour woodblock print, in the manner of the Ten Bamboo Studio and Huizhou book illustration: extremely fine carved line, soft water-based colours, blind-embossed clouds, pale bamboo paper.',
    'a prosperous Jiangnan water town: arched stone bridges, whitewashed houses, weaving workshops with looms and bolts of silk, a bookshop, merchants weighing silver ingots, scholars talking on a balcony; in the centre distance great nine-masted treasure ships leave the river mouth; a long brick wall winds over far hills.'],
  ['qi', 'Qing imperial court painting of the Qianlong period mixing Chinese ruled-line brushwork with European perspective and shading, bright famille-rose and enamel colours, on fine silk.',
    'a panoramic view of a rich empire: in the centre golden-roofed palace halls and a long procession of horses, camels and tribute carts; on one side terraced fields and a crowded market street; on the other a southern harbour with a row of western-style trading houses and sailing ships waiting outside a half-closed water gate; snowy western mountains beyond.'],
  ['wq', 'Late Qing lithographed pictorial magazine illustration in the manner of the Dianshizhai Pictorial, 1880s: dense fine pen hatching in black ink on yellowed newsprint, western perspective mixed with Chinese line, very light hand tint of rust and blue-grey.',
    'a treaty-port waterfront: ordinary townspeople in long gowns with queues, rickshaws and sedan chairs crowd the bund staring at a steam locomotive crossing an iron bridge; telegraph poles, gas lamps, a factory chimney and arsenal; paddle steamers and an ironclad warship in the harbour under heavy clouds; a newspaper seller.'],
  ['mg', 'Chinese New Woodcut Movement print of the 1930s and 1940s: bold black-and-white woodblock carving, visible gouge marks, strong diagonal light, printed on rough handmade paper with a single restrained dull-red second block.',
    'ordinary people pulling together through hard times: in the centre a team of boatmen strain at the oars crossing the surging Yellow River; on the left students with bundles of books and families walk a mountain road, a city skyline with smoke behind them; on the right farmers with hoes and lanterns, cave dwellings on loess hills. Sky: heavy dark carved storm clouds opening to a plain pale strip of early light low over the ridge. The dull red is used only for lantern light, a head-scarf and a few glints on the water. Absolutely no sun disc, no sunburst, no radiating rays or stripes in the sky.'],
  ['gh', 'Chinese multi-block colour woodcut combined with gouache, 1950s to 1980s print style: flat layered colours, visible carving texture, fresh greens, warm ochre, soft apricot and deep blue.',
    'the changing land and its people: in the centre a great double-deck steel truss bridge across the Yangtze with a train; on the left steelworks with glowing furnaces and workers in helmets; on the right farmers in broad golden paddy fields with a harvester; behind them a modern city skyline, a white high-speed train on a viaduct, wind turbines on hills and a far rocket trail rising into the sky. Sky: calm layered horizontal morning clouds in pale apricot and light blue. Absolutely no sun disc, no sunburst, no radiating rays or stripes in the sky.'],
].map(([n, medium, scene]) => ({ id: `era/${n}`, size: '2172x724', alpha: false, max: 2000, q: 82, prompt: ERA(medium, scene) }))

// ---------- 文物 ----------
const RELIC = (what, extra = '') =>
  `Museum-catalogue illustration of one Chinese historical object, delicate realistic painting with fine brush detail, accurate shape and proportions, authentic material and age. ${what} ` +
  `Even soft museum light, true colours, the whole object visible, centred, filling most of a square picture. Isolated cut-out on a fully transparent background, crisp clean edges, no display stand, no table, no cast shadow, no backdrop. ${extra || CLEAN}`
const relic = [
  ['r-pre1', 'The Banpo Yangshao painted pottery basin with human-face-and-fish design: a wide shallow round basin of fine orange-red clay with a rolled flat rim, seen from a high three-quarter angle so that the inside is visible. Inside wall painted in flat black: two large round human faces facing each other across the basin, alternating with two net-patterned swimming fish. Each face is a circle with two narrow slit eyes, a long inverted-T nose, forehead partly filled black, a tall pointed triangular headdress edged with short fringe lines. Key feature: at the mouth two triangular fish meet nose to nose, their bodies sticking out horizontally far BEYOND the left and right outline of the face like a wide moustache, and two more tiny fish point at the ears from outside the circle. The rim has short black dashes at intervals. Plain outside.'],
  ['r-pre2', 'The "King of Cong" jade from Liangzhu Fanshan: a very squat, wide, heavy jade cong, twice as wide as tall (about 17.6 cm wide, 8.9 cm high), square outside with softly rounded corners, circular collar at top and bottom, and a relatively small round drill hole through the centre. Milky yellowish-white jade with russet-purple stains. A wide smooth vertical groove runs down the middle of each side; in the groove two small finely engraved emblems, one above the other, of a man with a large feathered crown riding a beast with big round eyes. The corners carry horizontal bands in four tiers with simplified masks: two parallel ridged lines, small round eyes, short bar noses. Three-quarter view from slightly above.'],
  ['r-xsz1', 'The Houmuwu ding, late Shang: a colossal rectangular bronze cauldron, box-shaped deep body wider than tall, standing on four thick hollow cylindrical legs, with two upright arched handles standing on the rim at the two short ends. The centre of each wall is a plain smooth rectangle surrounded by a border band of taotie masks and kui dragons on spiral ground; notched flanges at the corners and mid-sides; the legs have an animal mask on top and three raised rings below. Dark grey-green patina. Three-quarter view.'],
  ['r-xsz2', 'The Sanxingdui large standing bronze figure: a very tall, extremely slender man standing upright and barefoot on a high pedestal. Tall cylindrical crown with flower-like petals on top; angular mask-like face with huge slanted almond eyes, thick brows, straight large nose, wide thin closed mouth, square jaw, large ears with pierced lobes. Long narrow three-layer robe with dragon patterns and swallow-tail hem at the sides, anklets. Oversized hands curled into empty ring shapes, right hand raised to shoulder height, left hand at chest height, holding nothing. Pedestal: a square slab on four stylised elephant-like animal heads over a plain trapezoid block. Green bronze patina. Full-length front view, slightly turned, pedestal included.'],
  ['r-cq1', 'The Marquis Yi of Zeng chime bells: an enormous L-shaped three-tier bell rack, one long wing and one short wing meeting at a right angle, three-quarter view. Horizontal beams of black lacquered wood painted with red and yellow patterns, their ends capped with openwork bronze; the beams are held up by bronze standing warrior figures with swords as pillars, three on the lower tier and smaller ones on the middle tier. Top tier: small plain knob bells in groups. Middle tier: rows of medium bells with long shanks hung at a slant, with raised bosses. Bottom tier: very large long-shank bells, with one flat-topped bo bell hanging straight in the middle of the long side. Sixty-five bells in all, golden-brown and green bronze, leaf-shaped cross section with arched mouths.'],
  ['r-cq2', 'The Sword of Goujian, King of Yue: one short straight double-edged bronze sword, about 56 cm long and 4.6 cm wide, laid diagonally from lower left (pommel) to upper right (point). Blade gleaming golden-grey, broad, edges curving in slightly near the tip, central ridge, covered all over with a dark crossed-diamond lattice pattern. On the blade just beside the guard, two short columns of tiny gold inlaid ornamental bird-shaped marks. Thin wide guard inlaid with blue glass and turquoise. Cylindrical grip wrapped with cord traces and two raised rings, round disc pommel with concentric circles. Just the sword, no scabbard.'],
  ['r-qh1', 'The kneeling archer of the Qin Terracotta Army: life-size grey-brown terracotta warrior, right knee on the ground, left leg bent with the foot flat, upper body upright and turned slightly to his left, eyes gazing ahead to the left. Both hands held at his right side, one above the other, as if gripping a crossbow, but empty. Hair braided and tied in a round topknot leaning to the left side of the head, small moustache, armour of rectangular overlapping plates with studs covering shoulders and torso over a knee-length pleated robe, square-toed shoes with the stitched sole visible under the raised heel. Traces of red and green pigment. Three-quarter view.'],
  ['r-qh2', 'The Changxin Palace lamp, Western Han: a gilt bronze palace maid kneeling and sitting back on her heels, barefoot, upright, calm young face with hair tied in a bun under a small headcloth, long wide-sleeved robe. Her left hand holds the base of a round lamp in front of her; her right arm is raised and its broad sleeve hangs over the lamp like a hood, forming the chimney that covers its top. The lamp is a drum with a round dish with a short handle and two curved sliding shutter plates that open to one side. Warm gold with worn patches showing dark bronze. Three-quarter view.'],
  ['r-wj1', 'A large Northern Dynasties celadon lotus zun vase: tall monumental jar with flared mouth, long wide neck, swelling egg-shaped body and high splayed foot. Neck has bands of applied relief: flying apsaras, coiled dragons and medallions, with six small loop lugs at the shoulder. The body is covered with layers of modelled overlapping lotus petals, upper tiers pointing downward with curled-up tips and lower tiers pointing upward, and lotus petals on the foot. Glassy olive-green glaze pooling darker in the recesses. Front view.'],
  ['r-wj2', 'The colossal open-air Buddha of Yungang Cave 20, Northern Wei: monumental sandstone Buddha seated in meditation, hands resting in the lap, seen from the front from the lap upward to the full halo. Broad shoulders, round full face, faint smile, thin carved moustache, long ear lobes touching the shoulders, high smooth cranial bump, straight nose. Robe covering the left shoulder and just the edge of the right, with thick parallel raised folds and zigzag hem. Behind him a carved stone halo with flames and small seated Buddhas; a smaller standing attendant Buddha at the viewer\'s right side. Weathered yellow-brown sandstone, eroded knees. Cut out along the rock contour, no sky.'],
  ['r-st1', 'Tang sancai glazed pottery camel carrying musicians: a tall Bactrian camel standing on a thin rectangular base, head raised high and mouth open, cream body with brown-amber mane. On its back a platform draped with a long blanket striped in green, amber, blue and white with fringed edge. On the platform seven small male musicians in Tang robes and black caps sit cross-legged in a ring facing outward playing pipa, konghou harp, sheng, flute, panpipes and clappers, and in the middle one plump woman singer stands. Running green, amber and cream lead glazes. Side three-quarter view.'],
  ['r-st2', 'Tang gilt silver flask with dancing horse holding a cup: a flattened pouch-shaped silver flask imitating a nomad leather bag, bulging round body, plain silver with a seam-like ridge. On the side one gilded repousse horse sits back on its hind legs, forelegs braced, tail up, a ribbon streaming from its neck, holding a shallow cup in its mouth. On top a gilded arched bow-shaped handle; in front of the handle at the upper corner a short upright spout with a gilded inverted-lotus cap linked to the handle by a fine silver chain. Low oval ring foot. Side view.'],
  ['r-ls1', 'Northern Song Ru ware lotus-shaped warming bowl: a deep rounded bowl whose wall is moulded as ten soft lotus petals, giving a gently lobed ten-petal rim, tall straight-ish sides, low ring foot. Thick opaque matt sky-blue-green glaze with an extremely fine faint crackle, thin pinkish edge at the rim. No painted decoration, utterly simple. Three-quarter view from slightly above so the petal-shaped mouth is visible.'],
  ['r-ls2', 'The Western Xia gilt bronze ox: a large life-like reclining ox, legs folded under the body, head raised looking forward, two long curved upward-pointing horns, erect ears, wide round eyes, broad muzzle, smooth muscular body, skin folds on the neck, tail curled by the haunch. Gilded surface, gold worn away in patches to dark brown-green bronze. Long side three-quarter view.'],
  ['r-yu1', 'Yuan blue-and-white meiping vase with "Xiao He chasing Han Xin under the moon": tall vase with tiny short-necked mouth, broad round shoulders, body tapering down to a narrow slightly flared foot. Vivid deep cobalt blue on white. Main band: a bearded official in robe and cap galloping on a horse with a raised whip, among pine, bamboo, plum blossom, banana plants and garden rocks. Shoulder: scrolling peonies and a ring of lappets with precious emblems. Lower part: a ring of tall upright lotus-petal panels with pendant motifs. Front view.'],
  ['r-yu2', 'The Chinese bronze abridged armilla (jianyi) of Guo Shoujing, kept at Purple Mountain Observatory: a large open bronze astronomical instrument on a low rectangular bronze base frame with a water-levelling channel. Main part: one large double ring standing on edge, with a sighting tube across its diameter; its sloping polar axis is held at BOTH ends: the upper end rests in a small bearing ring on top of a crossbeam carried by two tall upright cloud-and-dragon pillars at the high (north) end, the lower end rests on two short cloud-shaped supports at the low (south) end. Directly at the lower end of the big ring lies a pair of flat graduated equatorial rings, tilted exactly perpendicular to the axis. The big ring hangs free between the two supports with no post under it. On the same base beyond the tall pillars a smaller separate instrument: an upright vertical circle standing above a small horizontal ring. Very open, few rings, not a nested armillary sphere. Dark brown-green bronze. Three-quarter view.'],
  ['r-mi1', 'The gold-wire crown (jinsi yishan guan) of the Wanli Emperor: a rounded imperial cap woven entirely of extremely fine gold wire in one even, plain, regular open mesh, thin and airy. A low rounded front cap, a taller rounded back section rising behind it, and two modest upright oval flaps, about one third of the crown height, standing side by side behind the top of the back section. On the back section two filigree gold dragons with raised scaly bodies meet at the top from both sides, playing with a flaming pearl. Narrow plain gold band at the bottom. The mesh is clean and uniform; the inside of the crown is empty, nothing is visible through the mesh, no shapes, no marks, no stand inside. No jewels, no bead curtain. Three-quarter front view.'],
  ['r-mi2', 'Ming Jiajing wucai covered jar with fish and water plants: a large stout globular porcelain jar with short neck and a domed lid with a round jewel knob. Painted all round with big orange-red carp with golden scale lines swimming among green, yellow, red and underglaze-blue lotus, duckweed and waving water-grass on white. Petal lappets around the shoulder and pointed leaves around the foot. Lid painted with similar small fish. Front view.'],
  ['r-qi1', 'The Qianlong "mother of porcelain" large vase with varied glazes: a tall monumental vase with flared mouth, long neck with two gilded scrolling phoenix-shaped handles, broad ovoid belly and tapering foot. The surface is stacked in many horizontal bands, each a different glaze: purple-ground and turquoise-ground enamel with flowers at the mouth and neck, crackled grey ge glaze, celadon, blue-and-white scrolls, deep sacrificial blue with gold, flambe red, pale sky blue, tea-dust green and brown bronze-like glaze with gold near the foot. The belly has a ring of vertical rectangular panels on a blue ground with gold, each with a small coloured painting of flowers, landscapes, or lucky animals. Front view.'],
  ['r-qi2', 'The Qianlong gold chalice "Jin Ou Yong Gu": a small round straight-walled gold cup standing on three legs, each leg a gold elephant head with long tusks and a curled trunk touching the ground. Two handles at the sides shaped as upright kui dragons, each dragon with a pearl on its head. The cup wall is covered with chased scrolling lotus-like flowers set with large pearls, red rubies, blue sapphires and pink tourmalines as flower centres, with a kingfisher-blue enamelled ground. Key-fret band at the rim. Front view, slightly from above.'],
  ['r-wq1', 'Three Large Dragon postage stamps of 1878 China, fanned out overlapping slightly: vertical rectangular perforated stamps, one printed in green, one in brick red, one in orange-yellow, on thin aged paper. Each shows the same engraved design: a scaly five-clawed dragon coiling, facing the front, among clouds above sea waves, playing with a pearl, inside an ornamental rectangular border. The top border panel says CHINA in small capitals; other border panels only have fine ornamental patterns.',
    'No other text, no postmark, no watermark, no signature.'],
  ['r-wq2', 'The Chinese protected cruiser Zhiyuan, built at Elswick in 1887, drawn as a precise full side view three-quarter ship portrait: low long steel hull, white-painted with a ram bow, ONE single tall buff-yellow funnel amidships, two military masts with fighting tops and light rigging, a twin heavy gun behind a shield on the fore deck and one heavy gun on the aft deck, small guns in side sponsons, ship\'s boats on davits, bridge in front of the funnel. No sails, no flag. Whole hull to the waterline, no sea.'],
  ['r-mg1', 'One old issue of the Chinese magazine New Youth, 1920: a thin yellowed soft-cover magazine with worn corners and slightly rusted staples, standing in three-quarter view showing the front cover. Cover design: cream paper, a large title of three bold Chinese characters in red across the top reading 新青年, and in the centre a circular black line drawing of a globe with two hands reaching from left and right and clasping across it. The rest of the cover is blank apart from a thin rule.',
    'No other text, no portrait, no watermark, no signature.'],
  ['r-mg2', 'A pair of worn straw sandals from the 1930s Long March: hand-braided rice-straw and hemp soles, thick woven rows, side loops of twisted cord, heel loop, long thin tie strings, strips of faded blue and dull red cloth braided into the straw at the toe and edges. Frayed and dusty. The two sandals lie side by side at a slight angle, seen from above three-quarter.'],
  ['r-gh1', 'The Jiefang CA10 truck of 1956 (based on the ZIS-150): a four-ton long-nose lorry painted army green with exactly TWO axles: one front axle with a single wheel each side, and one single rear axle with paired tyres placed under the middle of the cargo bed. Narrow tall rounded bonnet with side louvres, upright vertical-bar radiator grille, big separate curved front fenders with round headlights standing on them, simple black steel bumper, small upright cab with two-piece flat windscreen and running board, long wooden-slat cargo bed with drop sides overhanging behind the rear wheel. Only two wheel positions are visible along the side. Plain bonnet, no badge, no number plate. Side-front three-quarter view, showing the full side length.'],
  ['r-gh2', 'The Dongfanghong-1 satellite of 1970: a near-spherical polyhedron about one metre across with 72 flat facets, made of polished silver-grey metal panels with small rivets, a slightly darker faceted belt around the equator with small round ports, a short round metal ring at the bottom and small dome on top. Four long thin straight whip antennas, all attached to the equator belt itself at the same height, evenly spaced ninety degrees apart around the waist and lying in one horizontal plane, like four spokes; seen from slightly above, so two point towards the viewer to lower left and lower right and two point away to upper left and upper right partly behind the body. Each antenna about twice as long as the body. No solar panels, no dish. The full length of all four antennas inside the picture.'],
].map(([n, what, extra]) => ({ id: `relic/${n}`, size: S, alpha: true, max: 900, q: 84, pad: true, prompt: RELIC(what, extra) }))

const TASKS = [...peaks, ...tex, ...deco, ...era, ...relic]

// ---------- 执行 ----------
const callsFile = join(RAW, 'calls.json')
mkdirSync(RAW, { recursive: true })
const calls = existsSync(callsFile) ? JSON.parse(readFileSync(callsFile, 'utf8')) : { total: 0, log: [] }
const rawPath = (t) => join(RAW, `${t.id}.png`)
const outPath = (t) => join(OUT, `${t.id}.webp`)

async function request(t) {
  if (calls.total >= MAX_CALLS) throw Object.assign(new Error(`已到调用上限 ${MAX_CALLS} 次`), { stop: true })
  calls.total++
  const entry = { id: t.id, at: new Date().toISOString() }
  calls.log.push(entry)
  writeFileSync(callsFile, JSON.stringify(calls, null, 1))
  const t0 = Date.now()
  try {
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(300_000),
      body: JSON.stringify({
        model: MODEL, prompt: t.prompt, size: t.size, quality: 'high',
        ...(t.alpha ? { background: 'transparent', output_format: 'png' } : { output_format: 'png' }),
      }),
    })
    const json = await res.json().catch(() => ({}))
    const b64 = json.data?.[0]?.b64_json
    if (!b64) throw new Error(`${res.status} ${json.error?.message ?? '没有返回图片'}`.slice(0, 200))
    entry.ok = true
    return Buffer.from(b64, 'base64')
  } catch (e) {
    entry.error = String(e.message)
    throw e
  } finally {
    entry.sec = Math.round((Date.now() - t0) / 1000)
    writeFileSync(callsFile, JSON.stringify(calls, null, 1))
  }
}

/** 去掉近乎透明的脏边、裁掉空白、缩放，再转 webp。文物补成方图。 */
function toWebp(t) {
  const out = outPath(t)
  mkdirSync(dirname(out), { recursive: true })
  const tmp = join(RAW, `.${t.id.replace('/', '-')}.tmp.png`)
  const args = [rawPath(t)]
  if (t.alpha) {
    args.push('-channel', 'A', '-level', '6%,96%', '+channel')
    const box = execFileSync('magick', [rawPath(t), '-alpha', 'extract', '-threshold', '50%', '-morphology', 'Open', 'Square:1', '-format', '%@', 'info:']).toString().trim()
    args.push('-crop', box, '+repage')
  }
  const inner = t.pad ? Math.round(t.max * 0.94) : t.max
  args.push('-resize', `${inner}x${inner}>`)
  if (t.pad) args.push('-background', 'none', '-gravity', 'center', '-extent', `${t.max}x${t.max}`)
  args.push('-strip', tmp)
  execFileSync('magick', args)
  execFileSync('cwebp', ['-quiet', '-q', String(t.q), '-alpha_q', '95', '-m', '6', tmp, '-o', out])
  rmSync(tmp)
}

async function make(t, { force, webpOnly }) {
  const raw = rawPath(t)
  if (!webpOnly && (force || !existsSync(raw))) {
    let png
    try { png = await request(t) } catch (e) {
      if (e.stop) throw e
      console.log(`重试 ${t.id}：${e.message}`)
      png = await request(t)
    }
    mkdirSync(dirname(raw), { recursive: true })
    if (existsSync(raw)) renameSync(raw, raw.replace(/\.png$/, `.old-${Date.now()}.png`))
    writeFileSync(raw, png)
  } else if (!webpOnly && existsSync(outPath(t))) return
  if (!existsSync(raw)) return
  toWebp(t)
  console.log(`完成 ${t.id}  ${Math.round(statSync(outPath(t)).size / 1024)} KB`)
}

function sheets() {
  const groups = { peaks, deco: [...deco, ...tex], era, relic }
  for (const [name, list] of Object.entries(groups)) {
    const files = list.filter((t) => existsSync(outPath(t))).flatMap((t) => ['-label', t.id.split('/')[1], outPath(t)])
    if (!files.length) continue
    const [tile, geo] = name === 'era' ? ['2x', '900x320+8+8'] : name === 'relic' ? ['6x', '320x320+8+8'] : ['4x', '420x420+10+10']
    const out = join(RAW, `contact-${name}.png`)
    execFileSync('montage', ['-background', '#d8c49a', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', '18', ...files, '-tile', tile, '-geometry', geo, out])
    console.log(out)
  }
}

const argv = process.argv.slice(2)
const force = argv.includes('--force'), webpOnly = argv.includes('--webp')
const picks = argv.filter((a) => !a.startsWith('--'))
if (force && !picks.length) { console.error('--force 要指明重画哪几张'); process.exit(1) }

if (argv.includes('--sheet')) sheets()
else {
  const queue = TASKS.filter((t) => !picks.length || picks.some((p) => t.id === p || t.id.startsWith(`${p}/`)))
  const failed = []
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    for (let t; (t = queue.shift());) {
      try { await make(t, { force, webpOnly }) } catch (e) { failed.push(t.id); console.log(`失败 ${t.id}：${e.message}`) }
    }
  }))
  const missing = TASKS.filter((t) => !existsSync(outPath(t))).map((t) => t.id)
  console.log(`累计调用 ${calls.total}/${MAX_CALLS}；本次失败 ${failed.length}；仍缺 ${missing.length}${missing.length ? `：${missing.join(' ')}` : ''}`)
}
