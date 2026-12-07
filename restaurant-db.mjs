import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

const seed = new URL('./data/restaurants.json', import.meta.url);
const dietaryTags = new Set(['meat', 'fish', 'egg', 'dairy', 'beef', 'pork', 'unknown']);
export const readRestaurantSeed = () => JSON.parse(readFileSync(seed, 'utf8'));

function requiredText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Missing ${field}`);
  return value.trim();
}

function sourceUrl(value, field) {
  const url = new URL(requiredText(value, field));
  if (url.protocol !== 'https:') throw new Error(`Invalid ${field}`);
  return url.href;
}

function quantity(value, field, minimum = 0) {
  if (!Number.isFinite(value) || value < minimum) throw new Error(`Invalid ${field}`);
  return value;
}

function distanceMeters(origin, lat, lon) {
  const radians = Math.PI / 180;
  const deltaLat = (lat - origin.lat) * radians;
  const deltaLon = (lon - origin.lon) * radians;
  const chord = Math.sin(deltaLat / 2) ** 2 + Math.cos(origin.lat * radians) *
    Math.cos(lat * radians) * Math.sin(deltaLon / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(chord)));
}

export function estimateNutrition(components, ingredients) {
  if (!components.length) throw new Error('An estimate requires components');
  const total = {kcal: 0, low: 0, high: 0, protein: 0};
  for (const [id, amount, min, max] of components) {
    const item = ingredients[id];
    if (!item) throw new Error(`Unknown ingredient: ${id}`);
    const kcal = quantity(item.kcal, `${id} kcal`);
    const protein = quantity(item.protein, `${id} protein`);
    if (quantity(min, `${id} minimum`) > quantity(amount, `${id} amount`, 1) ||
        amount > quantity(max, `${id} maximum`, 1)) throw new Error(`Invalid portion range: ${id}`);
    total.kcal += amount * kcal / 100;
    total.low += min * kcal / 100;
    total.high += max * kcal / 100;
    total.protein += amount * protein / 100;
  }
  return {
    kcal: Math.round(total.kcal), low: Math.floor(total.low), high: Math.ceil(total.high),
    protein: Math.round(total.protein * 10) / 10, kind: 'estimated'
  };
}

export function openRestaurantDatabase(data = readRestaurantSeed()) {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE restaurant (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, address TEXT NOT NULL,
      category TEXT NOT NULL, source TEXT NOT NULL,
      lat REAL CHECK (lat BETWEEN -90 AND 90), lon REAL CHECK (lon BETWEEN -180 AND 180),
      CHECK ((lat IS NULL) = (lon IS NULL)), UNIQUE (name, address)
    ) STRICT;
    CREATE TABLE dish (
      restaurant_id TEXT NOT NULL REFERENCES restaurant(id), name TEXT NOT NULL,
      price INTEGER CHECK (price > 0), source TEXT NOT NULL,
      price_kind TEXT NOT NULL CHECK (price_kind IN ('reference', 'chain')),
      nutrition TEXT, tags TEXT NOT NULL, meal INTEGER NOT NULL CHECK (meal IN (0, 1)),
      PRIMARY KEY (restaurant_id, name)
    ) STRICT;
    BEGIN;
  `);
  try {
    const insertRestaurant = db.prepare('INSERT INTO restaurant VALUES (?, ?, ?, ?, ?, ?, ?)');
    const insertDish = db.prepare('INSERT INTO dish VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const restaurant of data.restaurants) {
      const {id, name, address, category, source, lat = null, lon = null, menu = []} = restaurant;
      if (data.scope && lat !== null && lon !== null &&
          distanceMeters(data.scope, lat, lon) > data.scope.radiusMeters) {
        throw new Error(`Restaurant is outside the catalogue radius: ${id}`);
      }
      insertRestaurant.run(requiredText(id, 'restaurant id'), requiredText(name, 'restaurant name'),
        requiredText(address, 'address'), requiredText(category, 'category'), sourceUrl(source, 'restaurant source'), lat, lon);
      for (const dish of menu) {
        const {price = null, priceKind = 'reference', ingredients, published, tags = ['unknown'], meal = false} = dish;
        if (price !== null && (!Number.isInteger(price) || price <= 0)) throw new Error('Invalid price');
        if (!tags.every(tag => dietaryTags.has(tag))) throw new Error('Invalid dietary tag');
        if (published && ingredients) throw new Error('Choose one nutrition source per dish');
        const nutrition = published
          ? {
              kcal: quantity(published.kcal, 'published kcal'),
              protein: published.protein == null ? null : quantity(published.protein, 'published protein'),
              kind: 'published'
            }
          : ingredients ? estimateNutrition(ingredients, data.ingredients) : null;
        insertDish.run(id, requiredText(dish.name, 'dish name'), price, sourceUrl(dish.source, 'menu source'), priceKind,
          nutrition && JSON.stringify(nutrition), JSON.stringify(tags), Number(meal));
      }
    }
    db.exec('COMMIT');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function listRestaurants(db) {
  const places = db.prepare('SELECT id, name, address, category, lat, lon FROM restaurant ORDER BY name, id').all();
  const menus = new Map(places.map(place => [place.id, []]));
  const dishes = db.prepare('SELECT restaurant_id, name, price, price_kind AS priceKind, nutrition, tags, meal FROM dish ORDER BY name').all();
  for (const {restaurant_id, nutrition, tags, meal, ...dish} of dishes) {
    menus.get(restaurant_id).push({...dish, nutrition: JSON.parse(nutrition), tags: JSON.parse(tags), meal: Boolean(meal)});
  }
  return places.map(place => ({...place, menu: menus.get(place.id)}));
}
