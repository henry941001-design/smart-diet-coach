import {createHash, randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {RequestError, runtimeDatabase} from './accounts.mjs';
import {listRestaurants, openRestaurantDatabase, readRestaurantSeed} from './restaurant-db.mjs';

const revision = place => createHash('sha256').update(JSON.stringify(place)).digest('hex');
const normalizeName = name => name.normalize('NFKC').replace(/\s+/g, '').toLowerCase();

export function managedCatalog(directory) {
  const seed = readRestaurantSeed();
  const queue = JSON.parse(readFileSync(new URL('./data/review-queue.json', import.meta.url), 'utf8'));
  const closed = queue.candidates.filter(row => row.status === 'closed');
  const closedIds = new Set(closed.map(row => row.catalogId).filter(Boolean));
  const closedNames = new Set(closed.flatMap(row => [row.name, ...(row.aliases ?? [])]).map(normalizeName));
  const isClosed = place => closedIds.has(place.id) || closedNames.has(normalizeName(place.name));
  const db = runtimeDatabase('catalog.sqlite', directory);
  db.exec('CREATE TABLE IF NOT EXISTS restaurant_change (id TEXT PRIMARY KEY, value TEXT) STRICT;');
  const changes = db.prepare('SELECT id, value FROM restaurant_change ORDER BY id');
  let cached, version;

  function snapshot() {
    const restaurants = new Map(seed.restaurants.filter(place => !isClosed(place)).map(place => [place.id, place]));
    for (const {id, value} of changes.all()) {
      if (value === null) restaurants.delete(id);
      else {
        const place = JSON.parse(value);
        if (!isClosed(place)) restaurants.set(id, place);
      }
    }
    return restaurants;
  }

  function publicList() {
    const current = db.prepare('PRAGMA data_version').get().data_version;
    if (!cached || current !== version) {
      const printable = openRestaurantDatabase({...seed, restaurants:[...snapshot().values()]});
      try { cached = listRestaurants(printable); } finally { printable.close(); }
      version = current;
    }
    return cached;
  }

  function update({id, expected, place}) {
    if (id != null && (typeof id !== 'string' || !/^[a-z0-9-]{1,90}$/.test(id))) {
      throw new RequestError(400, '店家識別碼不正確。');
    }
    if (id == null && !place) throw new RequestError(400, '請先選擇店家。');
    const key = id ?? 'managed-' + randomUUID();
    db.exec('BEGIN IMMEDIATE');
    try {
      const rows = snapshot();
      const current = rows.get(key);
      if (id != null && (!current || expected !== revision(current))) {
        throw new RequestError(409, '這筆店家已變更，請重新載入後再操作。');
      }
      let value = null;
      if (place != null) {
        if (typeof place !== 'object' || !Array.isArray(place.menu) || place.menu.length > 500 ||
            place.menu.some(dish => !dish || typeof dish !== 'object' || Array.isArray(dish))) {
          throw new RequestError(400, '請確認菜單格式，單一店家最多可登錄 500 項。');
        }
        const {name, address, category, source, lat, lon, menu} = place;
        if ([name,address,category,source].some(v => typeof v !== 'string' || !v.trim() || v.length > 1000) ||
            (lat == null) !== (lon == null) || (lat != null && (!Number.isFinite(lat) || !Number.isFinite(lon)))) {
          throw new RequestError(400, '請填寫店名、地址、分類與來源，座標須成對輸入。');
        }
        value = {id:key, name:name.trim(), address:address.trim(), category:category.trim(),
          source:source.trim(), ...(lat == null ? {} : {lat, lon}), menu};
        if (isClosed(value)) throw new RequestError(409, '這間分店已有歇業紀錄，請先核對是否復業。');
        rows.set(key, value);
      } else {
        rows.delete(key);
      }
      try {
        openRestaurantDatabase({...seed, restaurants:[...rows.values()]}).close();
      } catch {
        throw new RequestError(400, '資料驗證失敗，請檢查重複店名或餐點、來源網址、價格、營養資料及店家範圍。');
      }
      db.prepare('INSERT OR REPLACE INTO restaurant_change VALUES (?, ?)').run(key, value && JSON.stringify(value));
      db.exec('COMMIT');
      cached = undefined;
      return value ? {place:value, revision:revision(value)} : {removed:true};
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function privateList() {
    return [...snapshot().values()].sort((a,b) => a.name.localeCompare(b.name, 'zh-Hant'))
      .map(place => ({place, revision:revision(place)}));
  }

  return {publicList, update, privateList};
}
