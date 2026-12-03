#!/usr/bin/env node
/**
 * Regenerates cartas/pool-manifest.json: a flat, sorted JSON array of every
 * card image's path relative to cartas/ (e.g. "SET-1/Alazul_Criatura_..._4.webp").
 *
 * js/poolManager.js's loadPoolFromServer() fetches this file to build the base
 * pool over plain HTTP (GitHub Pages, Netlify, a local dev server, a phone) —
 * without it, or if it's stale, cards added since the last run won't show up
 * for anyone except people who used "Buscar Actualizaciones" locally.
 *
 * Run this after adding or removing images under cartas/SET-N/, then commit
 * the updated cartas/pool-manifest.json alongside the new images.
 *
 * Solo se incluyen las carpetas SET-N (SET-1, SET-2, ...) de primer nivel; cualquier otra carpeta se ignora.
 * También exporta collectImages() y validateFilename() para tests/pool-manifest.cjs; al ser
 * requerido como módulo no escribe nada, solo escribe el manifest cuando se ejecuta directamente.
 *
 * Usage: node tests/generate-pool-manifest.cjs
 */

const fs = require('node:fs');
const path = require('node:path');

const CARTAS_DIR = path.join(__dirname, '..', 'cartas');
const MANIFEST_PATH = path.join(CARTAS_DIR, 'pool-manifest.json');
const IMAGE_EXTENSIONS = /\.(png|jpe?g|webp)$/i;

const SET_DIR = /^SET-\d+$/i;

const ELEMENT_KEYS = new Set([
  'marte', 'neptuno', 'jupiter', 'tierra', 'saturno', 'mercurio', 'pluton', 'arcano', 'neutral'
]);
const RARITY_KEYS = new Set(['comun', 'rara', 'epica', 'legendaria']);
const TYPE_KEYS = new Set([
  'criatura', 'hechizorapido', 'hechizolento', 'hechizo', 'estructura', 'artefacto', 'sello', 'terreno', 'token'
]);

const normalize = (text) => String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s-]+/g, '');

/**
 * Devuelve la lista de problemas de un nombre de archivo (vacía si es válido).
 * Formatos: Nombre_Tipo_Rareza_Faccion_ATK_DEF_Coste, Sello_Faccion (o Sello_Nombre_Faccion)
 * y Token_Nombre_Faccion (o Token_Faccion).
 */
function validateFilename(filename) {
  const problems = [];
  const base = filename.replace(/\.[^.]+$/, '');
  const parts = base.split('_');
  const kind = normalize(parts[0]);

  if (kind === 'sello' || kind === 'token') {
    if (parts.length < 2 || parts.length > 3) {
      problems.push(`formato ${parts[0]}: se esperaba ${parts[0]}_Faccion o ${parts[0]}_Nombre_Faccion`);
    }
    const element = parts[parts.length - 1];
    if (parts.length >= 2 && !ELEMENT_KEYS.has(normalize(element))) problems.push(`elemento desconocido: "${element}"`);
    return problems;
  }

  const isCreature = normalize(parts[1] || '') === 'criatura';
  const expectedParts = isCreature ? 7 : 4;
  if (parts.length < expectedParts) {
    problems.push(`formato: se esperaban ${isCreature ? 'Nombre_Tipo_Rareza_Faccion_ATK_DEF_Coste (7 campos)' : 'al menos Nombre_Tipo_Rareza_Faccion (4 campos)'} y hay ${parts.length}`);
  }
  if (parts[1] !== undefined && !TYPE_KEYS.has(normalize(parts[1]))) problems.push(`tipo desconocido: "${parts[1]}"`);
  if (parts[2] !== undefined && !RARITY_KEYS.has(normalize(parts[2]))) problems.push(`rareza desconocida: "${parts[2]}"`);
  if (parts[3] !== undefined && !ELEMENT_KEYS.has(normalize(parts[3]))) problems.push(`elemento desconocido: "${parts[3]}"`);
  if (isCreature) {
    for (const [index, label] of [[4, 'ATK'], [5, 'DEF'], [6, 'coste']]) {
      if (parts[index] !== undefined && !/^\d+$/.test(parts[index])) problems.push(`${label} no numérico: "${parts[index]}"`);
    }
  }
  return problems;
}

function walk(dir, prefix, results) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, relPath, results);
    } else if (IMAGE_EXTENSIONS.test(entry.name)) {
      results.push(relPath);
    }
  }
}

/** Imágenes (rutas relativas a `root`, ordenadas) dentro de las carpetas SET-N, más advertencias de nombres. */
function collectImages(root = CARTAS_DIR) {
  const images = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory() && SET_DIR.test(entry.name)) walk(path.join(root, entry.name), entry.name, images);
  }
  images.sort();
  const warnings = [];
  for (const image of images) {
    const problems = validateFilename(path.posix.basename(image));
    if (problems.length) warnings.push(`${image}: ${problems.join('; ')}`);
  }
  return { images, warnings };
}

function main() {
  if (!fs.existsSync(CARTAS_DIR)) {
    console.error(`No se encontró la carpeta cartas/ en ${CARTAS_DIR}`);
    process.exit(1);
  }

  const { images, warnings } = collectImages(CARTAS_DIR);

  const previous = fs.existsSync(MANIFEST_PATH)
    ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
    : [];

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(images));

  const added = images.filter(p => !previous.includes(p));
  const removed = previous.filter(p => !images.includes(p));

  console.log(`cartas/pool-manifest.json: ${images.length} imágenes.`);
  if (added.length) console.log(`  + ${added.length} nueva(s): ${added.slice(0, 10).join(', ')}${added.length > 10 ? ', ...' : ''}`);
  if (removed.length) console.log(`  - ${removed.length} ya no existen: ${removed.slice(0, 10).join(', ')}${removed.length > 10 ? ', ...' : ''}`);
  if (!added.length && !removed.length) console.log('  (sin cambios respecto al manifest anterior)');
  if (warnings.length) console.warn(`Advertencias de nombre (${warnings.length}):\n  ${warnings.slice(0, 20).join('\n  ')}${warnings.length > 20 ? '\n  ...' : ''}`);
}

if (require.main === module) main();

module.exports = { collectImages, validateFilename };
