/**
 * 3D HOLOGRAPHIC TILT & FULL-CARD RENDERING / INSPECTOR
 */

import { getCardById, ELEMENTS, escapeHtml, renderElementIcon } from './cardsData.js';
import { addCardToDeck, removeCardFromDeck, canAddCardToDeck, getCardCountInDeck, getCombinedCardCount, getMaxAllowedCopies, getBanlistLimit, isCardBanlisted } from './state.js';
import { playClick, playCardDrop, playCardRemove } from './sound.js';

let selectedInspectorCardId = null;
let selectedInspectorTarget = 'main';

/**
 * Generate standard HTML for a Full TCG Card
 */
export function createCardElement(card, options = {}) {
  const {
    isDeckItem = false,
    deckCount = 0,
    isMaxInDeck = false,
    isHandItem = false,
    draggable = true
  } = options;

  const wrapper = document.createElement('div');
  wrapper.className = `tcg-card-wrapper ${isHandItem ? 'hand-card-wrapper' : ''}`;
  wrapper.dataset.cardId = card.id;

  const maxCopies = getMaxAllowedCopies(card.id);
  const isSello = card.type === 'Sello' || card.isSello || !card.rarity;
  const banlisted = isCardBanlisted(card.id);
  const combined = getCombinedCardCount(card.id);

  let inDeckBadgeHtml = '';
  if (!isDeckItem && !isHandItem) {
    if (combined > 0) {
      const badgeText = isSello && !banlisted ? `x${combined}` : `${combined}/${maxCopies}`;
      inDeckBadgeHtml = `
        <div class="library-card-in-deck-badge ${!isSello && combined >= maxCopies ? 'is-max' : ''}" title="${combined} ${isSello && !banlisted ? 'copias' : `de ${maxCopies} copias`} entre Mazo Principal y Side Deck">
          ${badgeText}
        </div>
      `;
    }
  }

  let banlistBadgeHtml = '';
  if (banlisted && !isHandItem) {
    banlistBadgeHtml = `<div class="card-banlist-badge" title="Restricción de Banlist: máximo ${maxCopies} copias entre Mazo Principal y Side Deck">🚫 ${maxCopies}</div>`;
  }
  const deckQtyBadgeHtml = '';

  // Full-bleed Card Graphic (100% of card)
  const cardGraphic = card.imageUrl 
    ? `<img src="${escapeHtml(card.imageUrl)}" alt="${escapeHtml(card.name)}" class="full-card-image" loading="lazy">`
    : (card.artSvg || '');

  wrapper.innerHTML = `
    <div class="tcg-card ${isMaxInDeck ? 'is-max-in-deck' : ''} ${banlisted ? 'is-banlisted' : ''}"
         data-element="${card.element || 'neutral'}"
         data-rarity="${card.rarity || 'none'}"
         draggable="${draggable}"
         tabindex="0"
         role="button"
         aria-label="${escapeHtml(card.name)}, ${escapeHtml(card.element)}, Coste ${card.cost}">
      
      <!-- Full Card Graphic -->
      ${cardGraphic}

      <!-- Holographic Foil Overlay -->
      <div class="card-foil-sheen"></div>

      <!-- Dynamic HUD Badges / Overlays -->
      ${inDeckBadgeHtml}
      ${banlistBadgeHtml}
      ${deckQtyBadgeHtml}
      
      <!-- Mulligan Tag if in test hand -->
      ${isHandItem ? '<div class="mulligan-tag">DESCARTAR</div>' : ''}
    </div>
  `;

  // Attach 3D Tilt Event Handlers
  attach3DTiltEffect(wrapper);

  return wrapper;
}

/**
 * 3D Perspective Tilt on Mouse Movement
 */
export function attach3DTiltEffect(wrapper) {
  const card = wrapper.querySelector('.tcg-card');
  if (!card) return;
  let frame = 0, latest;
  const reset = () => {
    cancelAnimationFrame(frame); frame = 0;
    card.style.transform = '';
  };
  wrapper.addEventListener('mousemove', e => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    latest = e;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const bounds = wrapper.getBoundingClientRect();
      const x = (latest.clientX - bounds.left) / bounds.width;
      const y = (latest.clientY - bounds.top) / bounds.height;
      card.style.transform = `perspective(1000px) rotateX(${(0.5-y)*16}deg) rotateY(${(x-0.5)*16}deg) translateY(-3px)`;
      card.style.setProperty('--foil-x', `${x*100}%`);
      card.style.setProperty('--foil-y', `${y*100}%`);
    });
  });
  wrapper.addEventListener('mouseleave', reset);
  wrapper.addEventListener('dragstart', reset);
}

/** Render the selected card in the persistent left-hand inspector panel. */
export function openCardInspector(cardId, options = {}) {
  const { target = 'main', silent = false } = options;
  const card = getCardById(cardId);
  const content = document.getElementById('inspector-content');
  if (!card || !content) return;

  selectedInspectorCardId = card.id;
  selectedInspectorTarget = target;
  if (!silent) playClick();
  const elementInfo = ELEMENTS[card.element] || ELEMENTS.neutral;
  const currentInMain = getCardCountInDeck(card.id, 'main');
  const currentInSide = getCardCountInDeck(card.id, 'side');
  const currentCombined = getCombinedCardCount(card.id);
  const maxCopies = getMaxAllowedCopies(card.id);
  const isSello = card.type === 'Sello' || card.isSello || !card.rarity;
  const isToken = card.type === 'Token' || card.isToken;
  const banlistLimit = getBanlistLimit(card.id);
  const banlisted = banlistLimit !== undefined;
  const rarityBadgeHtml = banlisted
    ? `<span class="inspector-badge" style="background:rgba(248,113,113,.15);color:#f87171;border:1px solid #ef4444;">🚫 Banlist: máx. ${banlistLimit}</span>`
    : (isSello
      ? `<span class="inspector-badge" style="background:rgba(52,211,153,.15);color:#34d399;border:1px solid #10b981;">🏛️ Sello (Sin Límite)</span>`
      : `<span class="inspector-badge" style="background:rgba(255,255,255,.06);color:#fbbf24;border:1px solid #fbbf24;">💎 ${escapeHtml(card.rarity)}</span>`);
  const canAddMain = !isToken && canAddCardToDeck(card.id, 'main').allowed;
  const canAddSide = !isToken && canAddCardToDeck(card.id, 'side').allowed;
  const canRemoveMain = !isToken && currentInMain > 0;
  const canRemoveSide = !isToken && currentInSide > 0;
  const addLabel = isSello && !banlisted ? '' : ` · ${currentCombined}/${maxCopies}`;

  content.innerHTML = `
    <div class="inspector-card-col" id="inspector-card-container"></div>
    <div class="inspector-details-col">
      <div class="inspector-name">${escapeHtml(card.name)}</div>
      <div class="inspector-meta-row">
        <span class="inspector-badge" style="background:${elementInfo.glow};color:#fff;border:1px solid ${elementInfo.color};">${renderElementIcon(card.element)} ${elementInfo.name}</span>
        <span class="inspector-badge" style="background:rgba(255,255,255,.06);color:var(--text-secondary);border:1px solid var(--border-medium);">${escapeHtml(card.type)}</span>
        ${rarityBadgeHtml}
        <span class="inspector-badge" style="background:rgba(56,189,248,.15);color:#38bdf8;border:1px solid #38bdf8;">💧 Coste: ${card.cost}</span>
        ${card.attack !== null ? `<span class="inspector-badge" style="background:rgba(239,68,68,.2);color:#f87171;border:1px solid #ef4444;">⚔️ ${card.attack}</span><span class="inspector-badge" style="background:rgba(16,185,129,.2);color:#34d399;border:1px solid #10b981;">❤️ ${card.health}</span>` : ''}
      </div>
      <div class="inspector-desc-box"><p>${escapeHtml(card.description)}</p></div>
      ${card.flavor ? `<div class="inspector-flavor">${escapeHtml(card.flavor)}</div>` : ''}
      ${!isToken ? `
        <div class="inspector-actions">
          <button id="btn-inspector-add-main" class="btn btn-primary" ${!canAddMain ? 'disabled' : ''}>＋ Mazo Principal (${currentInMain})${addLabel}</button>
          <button id="btn-inspector-add-side" class="btn btn-primary" ${!canAddSide ? 'disabled' : ''}>＋ Side Deck (${currentInSide})${addLabel}</button>
          <button id="btn-inspector-remove-main" class="btn btn-secondary" ${!canRemoveMain ? 'disabled' : ''}>− Quitar de Principal (${currentInMain})</button>
          <button id="btn-inspector-remove-side" class="btn btn-secondary" ${!canRemoveSide ? 'disabled' : ''}>− Quitar de Side (${currentInSide})</button>
        </div>` : ''}
    </div>`;

  const cardElem = createCardElement(card, { draggable: false });
  const cardContainer = content.querySelector('#inspector-card-container');
  cardContainer.appendChild(cardElem);
  const face = cardElem.querySelector('.tcg-card');
  if (face) {
    face.classList.add('is-zoomable');
    face.addEventListener('click', event => { event.stopPropagation(); openCardFullscreen(card); });
  }

  content.querySelector('#btn-inspector-add-main')?.addEventListener('click', () => {
    const result = addCardToDeck(card.id, 'main');
    if (result.success) { playCardDrop(); openCardInspector(card.id, { target: 'main' }); }
  });
  content.querySelector('#btn-inspector-add-side')?.addEventListener('click', () => {
    const result = addCardToDeck(card.id, 'side');
    if (result.success) { playCardDrop(); openCardInspector(card.id, { target: 'side' }); }
  });
  content.querySelector('#btn-inspector-remove-main')?.addEventListener('click', () => {
    removeCardFromDeck(card.id, false, 'main');
    playCardRemove();
    openCardInspector(card.id, { target: 'main' });
  });
  content.querySelector('#btn-inspector-remove-side')?.addEventListener('click', () => {
    removeCardFromDeck(card.id, false, 'side');
    playCardRemove();
    openCardInspector(card.id, { target: 'side' });
  });
}

export function closeCardInspector() {
  // The inspector is persistent; clearing selection is intentionally not a modal action.
}

export function refreshCardInspector() {
  if (selectedInspectorCardId) openCardInspector(selectedInspectorCardId, { target: selectedInspectorTarget, silent: true });
}

/**
 * Fullscreen zoom view of a single card (occupies the whole viewport),
 * reached by clicking the card inside the inspector.
 */
export function openCardFullscreen(card) {
  const modal = document.getElementById('modal-card-fullscreen');
  const container = document.getElementById('fullscreen-card-container');
  if (!modal || !container) return;

  container.innerHTML = '';
  const cardElem = createCardElement(card, { draggable: false });
  const face = cardElem.querySelector('.tcg-card');
  if (face) {
    face.classList.add('is-fullscreen-face');
    cardElem.addEventListener('click', () => closeCardFullscreen());
  }
  container.appendChild(cardElem);

  if (!modal.classList.contains('is-open')) modal.returnFocus = document.activeElement;
  modal.classList.add('is-open');
  document.getElementById('btn-close-fullscreen-card')?.focus();
}

export function closeCardFullscreen() {
  const modal = document.getElementById('modal-card-fullscreen');
  if (modal) { modal.classList.remove('is-open'); modal.returnFocus?.focus(); }
}

export function initCardInspector() {
  const fsModal = document.getElementById('modal-card-fullscreen');
  const fsClose = document.getElementById('btn-close-fullscreen-card');
  fsClose?.addEventListener('click', closeCardFullscreen);
  fsModal?.addEventListener('click', event => {
    if (event.target === fsModal) closeCardFullscreen();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && fsModal?.classList.contains('is-open')) {
      event.preventDefault();
      closeCardFullscreen();
    }
  });
}
