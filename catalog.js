const FOOD_ALIASES = {
  rice: ['飯', '米飯', '白米飯'], brownrice: ['糙米飯', '五穀飯'], noodle: ['麵條', '白麵'],
  chickenleg: ['雞腿', '烤雞腿', '滷雞腿'], friedchicken: ['炸雞腿', '炸雞排', '雞排'],
  braisedpork: ['滷肉', '肉燥'], egg: ['水煮蛋', '滷蛋'], porkchop: ['炸豬排', '煎豬排', '豬排'],
  vegboiled: ['青菜', '燙菜'], vegstir: ['炒時蔬'], soymilk: ['無糖豆奶'], soup: ['高湯'],
  tempurashrimp: ['炸蝦', '天婦羅炸蝦', '蝦天婦羅', '日式炸蝦'],
  donburi: ['丼飯', '親子丼', '牛丼', '雞肉丼', '日式丼飯'],
  chickenbento: ['雞腿飯', '雞腿便當'], curryrice: ['日式咖哩飯', '咖哩雞飯'],
  ramen: ['豚骨拉麵', '日式拉麵', '拉麵'], driednoodle: ['乾拌麵', '麻醬麵'],
  coldnoodle: ['麻醬涼麵', '台式涼麵'], miso: ['味噌湯', '味增湯'], blacktea: ['無糖紅茶', '無糖綠茶'],
  latte: ['咖啡拿鐵'], tofu: ['嫩豆腐', '板豆腐'], groundporkrice: ['魯肉飯', '肉燥飯'],
  beefnoodle: ['紅燒牛肉麵', '清燉牛肉麵'], friedchickenbento: ['炸雞腿飯', '雞排便當'],
  bokchoy: ['青江菜', '小白菜'], broccoli: ['花椰菜'], omelette: ['煎蛋', '蔥蛋']
};

function normalizeSearch(value) {
  return String(value || '').normalize('NFKC').toLowerCase().replace(/台/g, '臺')
    .replace(/[\s・｜、\/()（）－\-]/g, '');
}
