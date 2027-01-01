import type { DrawingName } from '../drawings/art';

/**
 * Which drawing an item's name gets, **the first that matches**. So the longer
 * name comes before the word inside it: a microwave oven before an oven, a wine
 * fridge before a fridge, a fire alarm before an alarm.
 *
 * Words are matched whole. A *Panasonic* is not a pan, and *Tapware* is listed
 * because it is not a tap.
 */
const NAMES: [RegExp, DrawingName][] = [
  // Kitchen
  [/\bdish\s?-?(washer|drawer)s?\b/i, 'dishwasher'],
  [/\bmicro\s?-?waves?\b/i, 'microwave'],
  [/\bair\s?-?fryers?\b/i, 'airFryer'],
  [/\b(slow|rice|pressure|multi)\s?-?cookers?\b|\bcrock\s?-?pot\b|\binstant pot\b/i, 'slowCooker'],
  [/\b(wine|beer|beverage|drinks?)\b.*\b(fridge|cooler|cabinet|cellar|chiller)\b|\bwine cellar\b/i, 'wineFridge'],
  [/\b(chest|deep|box|stand\s?-?alone) freezer\b|^(the )?freezer$/i, 'chestFreezer'],
  [/\b(fridge|freezer|refrigerator|ice\s?-?(maker|machine))s?\b/i, 'fridge'],
  [/\brange\s?-?hoods?\b|\bcooker hood\b|\bsplashback extractor\b/i, 'rangehood'],
  [/\b(cook\s?-?top|hob)\b.*\bovens?\b|\bovens?\b.*\b(cook\s?-?top|hob)\b|\b(stove|range cooker|free\s?-?standing cooker)\b|^(cooker|range)$/i, 'stove'],
  [/\b(pizza oven|barbecue|barbeque|bbq|smoker|outdoor grill)s?\b/i, 'barbecue'],
  [/\b(cook\s?-?top|hob)s?\b/i, 'cooktop'],
  [/\b(ovens?|warming drawer|range|cooker)\b/i, 'oven'],
  [/\b(waste disposal|waste disposer|insinkerator|garbage disposal)\b/i, 'wasteDisposal'],
  [/\b(coffee|espresso|nespresso)\b/i, 'coffee'],
  [/\bkettle\b|\bjug\b/i, 'kettle'],
  [/\b(toaster|sandwich press|toastie)\b/i, 'toaster'],
  [/\b(blender|juicer|smoothie|food processor)\b/i, 'blender'],
  [/\b(stand|cake|food|kitchenaid)\s?-?mixer\b|\bbread\s?-?maker\b/i, 'mixer'],
  [/\b(boiling|instant|hot) water (tap|unit)\b|\bzip (tap|hydro\w*)\b|\bbilli\b/i, 'instantHot'],
  [/\bscales?\b/i, 'scales'],
  [/\bwater (filter|softener|purifier)s?\b|\b(filter|filtration) system\b|\buv (filter|system)\b/i, 'waterFilter'],

  // Hot water, heating and air. Before the laundry, so a hot water heat pump is hot water.
  [/\bhot water (cylinder|tank|heat pump)\b|^cylinder$/i, 'cylinder'],
  [/\b(hot water|water heater|califont|infinity)\b/i, 'hotWater'],
  [/\bheat\s?-?pump (dryer|drier)\b/i, 'dryer'],
  [/\bheat\s?-?pump\b.*\b(controller?|remote)\b/i, 'controller'],
  [/\bheat\s?-?pump\b.*\b(outdoor|outside|compressor)\b|\b(outdoor|condenser) unit\b/i, 'heatPumpOutdoor'],
  [/\bheat\s?-?pumps?\b|\bair\s?-?con(ditioner|ditioning)?s?\b/i, 'heatPump'],
  [/\bunder\s?-?(floor|tile) heat/i, 'underfloor'],
  [/\btowel (rail|warmer|heater|rack)s?\b/i, 'towelRail'],
  [/\b(wood|log|multi\s?-?fuel|pellet)\s?-?(burner|fire|stove)s?\b|\bfire\s?-?place\b/i, 'woodBurner'],
  [/\b(gas|electric) fires?\b/i, 'gasFire'],
  [/\bde\s?-?humidifiers?\b/i, 'dehumidifier'],
  [/\b(air purifier|humidifier|air cleaner)s?\b/i, 'airPurifier'],
  [/\bceiling fans?\b/i, 'ceilingFan'],
  [/\b(extractor|exhaust|bathroom|ventilation|inline) fans?\b|\bextractor\b|\bventilation\b|\bmoisture master\b|\b(dvs|hrv|smart\s?vent)\b/i, 'ventilation'],
  [/\b(pedestal|desk|tower|portable)?\s?fans?\b/i, 'fan'],
  [/\bthermostats?\b/i, 'thermostat'],
  [/\b(radiator|panel heater|oil heater|column heater|heater|boiler)s?\b/i, 'radiator'],

  // Laundry and cleaning
  [/\bwasher\s?[-/&+]?\s?(and )?dryer\b|\bwashing machine and dryer\b/i, 'washerDryer'],
  [/\bhair\s?-?(dryer|drier|straightener)s?\b/i, 'hairDryer'],
  [/\b(pressure|water|power)\s?-?(blaster|washer|cleaner)s?\b/i, 'waterBlaster'],
  [/\b(washing\s?-?machine|washer)s?\b/i, 'washer'],
  [/\b(dryer|drier|drying cabinet)s?\b/i, 'dryer'],
  [/\b(clothes\s?-?(line|airer|rack)|washing line|drying rack)s?\b/i, 'clothesline'],
  [/\b(iron|steamer|ironing board)\b/i, 'iron'],
  [/\b(pool|spa) (cleaner|robot|vacuum)\b/i, 'poolCleaner'],
  [/\brobot(ic)?\s?-?(vacuum|vac|mop)\b|\broomba\b/i, 'robotVacuum'],
  [/\b(vacuum|hoover|vac)\b/i, 'vacuum'],

  // Bathroom
  [/\b(toilet|cistern|bidet|loo|urinal)s?\b/i, 'toilet'],
  [/\b(mirror|medicine cabinet|shaving cabinet)s?\b/i, 'mirror'],
  [/\bshowers?\b/i, 'shower'],
  [/\b(tap|taps|tap\s?-?ware|mixers?|faucets?|spouts?)\b/i, 'tap'],
  [/\b(spa( pool)?|hot tub|jacuzzi)\b/i, 'spa'],
  [/\bsauna\b/i, 'sauna'],
  [/\bbath(tub)?s?\b/i, 'bath'],
  [/\b(vanity|basin|laundry tub|hand\s?-?basin)s?\b/i, 'basin'],
  [/\bsinks?\b/i, 'kitchenSink'],

  // Alarms and security
  [/\b(smoke|fire|heat|carbon monoxide|co)\s?-?(alarm|detector)s?\b/i, 'smokeAlarm'],
  [/\bfire (extinguisher|blanket)s?\b/i, 'fireExtinguisher'],
  [/\b(door\s?-?bell|intercom)s?\b/i, 'doorbell'],
  [/\bbaby (monitor|cam)/i, 'babyMonitor'],
  [/\b(security|cctv|outdoor|driveway) (camera|cam)s?\b|\bcctv\b|\bcameras?\b/i, 'camera'],
  [/\balarms?\b|\bkey\s?-?pads?\b/i, 'alarmPanel'],
  [/\bsafe\b/i, 'safe'],

  // Power
  [/\b(solar|powerwall|house|home) batter(y|ies)\b|\bpowerwall\b/i, 'houseBattery'],
  [/\binverters?\b/i, 'inverter'],
  [/\bsolar\b/i, 'solar'],
  [/\b(ev|car|vehicle)\s?-?charger\b|\bwall\s?-?box\b/i, 'carCharger'],
  [/\bgenerators?\b/i, 'generator'],
  [/\b(switch\s?-?board|fuse\s?-?box|fuse board|consumer unit|distribution board|meter box)\b/i, 'power'],
  [/\b(power\s?-?points?|outlets?|sockets?|usb points?)\b/i, 'outlet'],
  [/\b(light )?(switch|switches|dimmers?)\b/i, 'lightSwitch'],
  [/\bsky\s?-?lights?\b/i, 'skylight'],
  [/\b(down\s?-?lights?|spot\s?-?lights?|recessed lights?)\b/i, 'downlight'],
  [/\b(lamp|lamps|bedside light)\b/i, 'lamp'],
  [/\b(lights?|lighting|pendants?|chandelier|bulbs?|sconces?|led strip)\b/i, 'light'],

  // Sound, screens and the office
  [/\bsound\s?-?bars?\b/i, 'soundbar'],
  [/\b(smart speaker|alexa|echo( dot)?|google (home|nest)( mini)?|home\s?pod)\b/i, 'smartSpeaker'],
  [/\b(speakers?|sub\s?-?woofer|sonos|amplifier|amp|stereo|hi\s?-?fi|home theatre|receiver)\b/i, 'speaker'],
  [/\b(turntable|record player)\b/i, 'turntable'],
  [/\bprojectors?\b/i, 'projector'],
  [/\b(tv|tvs|television|televisions|apple tv|chromecast)\b/i, 'television'],
  [/\b(play\s?-?station|ps[45]|xbox|nintendo|game\w*) ?(console)?\b/i, 'gameConsole'],
  [/\b(router|modem|wi\s?-?fi|ont|access point|network switch|mesh)\b/i, 'router'],
  [/\b(printer|scanner)s?\b/i, 'printer'],
  [/\b(computer|laptop|pc|imac|macbook|monitor|desktop)s?\b/i, 'computer'],
  [/\bclocks?\b/i, 'clock'],
  [/\b(chart\s?-?plotter|gps|fish\s?-?finder)\b/i, 'chartplotter'],
  [/\b(radio|vhf)\b/i, 'radio'],

  // Outside and the shed
  [/\bgarage\b.*\b(door|opener|motor)\b/i, 'garageDoor'],
  [/\bwater tanks?\b|\brain\s?-?water tanks?\b/i, 'waterTank'],
  [/\b(gas|lpg) (bottle|cylinder)s?\b/i, 'gasBottle'],
  [/\b(irrigation|sprinkler|watering system)s?\b/i, 'sprinkler'],
  [/\b(winch|windlass|capstan)\b/i, 'winch'],
  [/\b(pumps?)\b/i, 'pump'],
  [/\b(lawn\s?-?mower|mower)s?\b/i, 'lawnmower'],
  [/\b(line|hedge|weed)\s?-?(trimmer|eater|whacker)s?\b|\b(weed\s?-?eater|brush\s?-?cutter|strimmer|trimmer)s?\b/i, 'handMower'],
  [/\bchain\s?-?saws?\b/i, 'chainsaw'],
  [/\bblowers?\b/i, 'leafBlower'],
  [/\b(air )?compressors?\b/i, 'compressor'],
  [/\b(drill|sander|grinder|circular saw|drop saw|table saw|saw|router table|nail gun|power tool)s?\b/i, 'powerTool'],
  [/\b(gates?)\b/i, 'gate'],
  [/\b(letter|mail)\s?-?box\b/i, 'letterbox'],

  // Doors, windows and what hangs on them
  [/\b(lock|deadbolt|latch)s?\b/i, 'lock'],
  [/\b(handle|knob|hinge|door stop)s?\b/i, 'handle'],
  [/\b(blinds?|shutters?|awning)\b/i, 'blind'],
  [/\b(curtains?|drapes?|curtain rail)\b/i, 'curtains'],
  [/\bwindows?\b/i, 'window'],
  [/\bdoors?\b/i, 'door'],

  // The rest
  [/\b(treadmill|rower|rowing machine|cross\s?-?trainer|elliptical)\b/i, 'treadmill'],
  [/\b(e\s?-?bike|bike|bicycle|scooter)s?\b/i, 'bike'],
  [/\b(sewing machine|overlocker)\b/i, 'sewing'],
  [/\b(engine|outboard|motor)s?\b/i, 'engine'],
  [/\bbatter(y|ies)\b/i, 'battery'],
  [/\b(tyre|tire|wheel)s?\b/i, 'tyre'],
];

/** The drawing for a name, or null where none of them is it. */
export const drawingFor = (name: string | null | undefined): DrawingName | null => (
  NAMES.find(([words]) => words.test(name ?? ''))?.[1] ?? null
);
