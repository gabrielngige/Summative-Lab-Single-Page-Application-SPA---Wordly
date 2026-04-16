/* ═══════════════════════════════════════════════════════════════
   A. STATE
   ═══════════════════════════════════════════════════════════════ */
const state = {
  currentEntry: null, // first entry object from API response
  savedWords: [], // [{ word, phonetic, partOfSpeech, definition }]
  audioUrl: null, // pronunciation audio URL | null
  theme: 'light' // 'light' | 'dark'
};
/* ═══════════════════════════════════════════════════════════════
   B. API LAYER
   ═══════════════════════════════════════════════════════════════ */
const API_BASE = 'https://api.dictionaryapi.dev/api/v2/entries/en/';
/**
 * fetchWord — calls the Free Dictionary API.
 * Throws descriptive Error objects so callers can show them to the user.
 * @param  {string} word
 * @returns {Promise<Array>} array of entry objects
 */

async function fetchWord(word) {
  const url = `${API_BASE}${encodeURIComponent(word.trim().toLowerCase())}`;

  let response;
  try {
    response = await fetch(url);
  } catch (_networkErr) {
    throw new Error('Network error — please check your connection and try again.');
  }

  if (response.status === 404) {
    throw new Error(`"${word}" was not found in the dictionary. Check the spelling and try again.`);
  }
  if (!response.ok) {
    throw new Error(`The dictionary returned an error (HTTP ${response.status}). Please try again shortly.`);
  }

  let data;
  try {
    data = await response.json();
  } catch (_) {
    throw new Error('The dictionary sent an unexpected response. Please try again.');
  }

  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(`No results found for "${word}".`);
  }

  return data;
}
/* ═══════════════════════════════════════════════════════════════
   C. DOM HELPERS
   ═══════════════════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);
const show = el => { if (el) el.hidden = false; };
const hide = el => { if (el) el.hidden = true; };
const els = {
  searchForm: $('searchForm'),
  searchInput: $('searchInput'),
  loadingState: $('loadingState'),
  errorState: $('errorState'),
  errorTitle: $('errorTitle'),
  errorMsg: $('errorMsg'),
  clearError: $('clearError'),
  results: $('results'),
  wordTitle: $('wordTitle'),
  wordPhonetic: $('wordPhonetic'),
  audioBtn: $('audioBtn'),
  audioPlayer: $('audioPlayer'),
  saveBtn: $('saveBtn'),
  saveBtnLabel: $('saveBtnLabel'),
  meaningsList: $('meaningsList'),
  synonymsSection: $('synonymsSection'),
  synonymsChips: $('synonymsChips'),
  resultsFooter: $('resultsFooter'),
  sourceLink: $('sourceLink'),
  savedCount: $('savedCount'),
  savedEmpty: $('savedEmpty'),
  savedList: $('savedList'),
  clearAllBtn: $('clearAllBtn'),
  themeToggle: $('themeToggle'),
  toast: $('toast')
};
/* ═══════════════════════════════════════════════════════════════
   D. RENDER — RESULTS CARD
   Feature 2: dynamically display word, phonetic, part of speech,
              definitions, example sentences, synonyms, source URL
   Feature 3: JS updates CSS class on save button
   ═══════════════════════════════════════════════════════════════ */
/**
 * renderResults
 * Parses the API array and injects every field into the DOM.
 * @param {Array} data  API response (we use data[0])
 */
function renderResults(data) {
  const entry = data[0];
  state.currentEntry = entry;

  /* 1. Word title */
  els.wordTitle.textContent = entry.word || '';

  /* 2. Phonetic transcription */
  const phoneticText = extractPhoneticText(entry);
  els.wordPhonetic.textContent = phoneticText || '(no phonetic available)';

  /* 3. Audio pronunciation button */
  const audioUrl = extractAudioUrl(entry);
  state.audioUrl = audioUrl;
  els.audioBtn.classList.remove('playing');
  audioUrl ? show(els.audioBtn) : hide(els.audioBtn);

  /* 4. Save button — reflect saved state (Feature 3 CSS highlight) */
  refreshSaveButton(entry.word);

  /* 5. Meanings → part of speech + definitions + examples */
  els.meaningsList.innerHTML = '';
  const meanings = Array.isArray(entry.meanings) ? entry.meanings : [];

  if (meanings.length === 0) {
    const msg = document.createElement('p');
    msg.style.cssText = 'padding:1.25rem 1.75rem;color:var(--text-2);font-size:14px;';
    msg.textContent = 'No definitions available for this word.';
    els.meaningsList.appendChild(msg);
  } else {
    meanings.forEach((meaning, idx) => {
      els.meaningsList.appendChild(buildMeaningBlock(meaning, idx));
    });
  }

  /* 6. Synonyms */
  const synonyms = collectSynonyms(meanings);
  if (synonyms.length > 0) {
    els.synonymsChips.innerHTML = '';
    synonyms.slice(0, 20).forEach(syn => {
      const chip = document.createElement('button');
      chip.className = 'synonym-chip';
      chip.textContent = syn;
      chip.type = 'button';
      chip.setAttribute('aria-label', `Search for ${syn}`);
      chip.addEventListener('click', () => {
        els.searchInput.value = syn;
        handleSearch(syn);
      });
      els.synonymsChips.appendChild(chip);
    });
    show(els.synonymsSection);
  } else {
    hide(els.synonymsSection);
  }

  /* 7. Source URL */
  const sourceUrl = (Array.isArray(entry.sourceUrls) && entry.sourceUrls[0]) || null;
  if (sourceUrl) {
    els.sourceLink.href = sourceUrl;
    els.sourceLink.textContent = sourceUrl;
    show(els.resultsFooter);
  } else {
    hide(els.resultsFooter);
  }

  /* 8. Flip visibility: hide loader/error, reveal results card */
  hide(els.loadingState);
  hide(els.errorState);
  show(els.results);
}
/**
 * buildMeaningBlock — one <div> per part-of-speech group.
 * Contains the POS badge + numbered definitions + example quotes.
 */
function buildMeaningBlock(meaning, animIdx) {
  const block = document.createElement('div');
  block.className = 'meaning-block';
  block.style.animationDelay = `${animIdx * 60}ms`;

  /* Part-of-speech badge */
  const posTag = document.createElement('span');
  posTag.className = 'pos-tag';
  posTag.textContent = meaning.partOfSpeech || 'word';
  posTag.setAttribute('aria-label', `Part of speech: ${meaning.partOfSpeech || 'unknown'}`);
  block.appendChild(posTag);

  const defs = Array.isArray(meaning.definitions) ? meaning.definitions : [];
  if (defs.length === 0) {
    const none = document.createElement('p');
    none.style.cssText = 'font-size:14px;color:var(--text-2);margin:4px 0 0;';
    none.textContent = 'No definitions listed.';
    block.appendChild(none);
    return block;
  }

  defs.slice(0, 4).forEach((def, i) => {
    const item = document.createElement('div');
    item.className = 'definition-item';

    const num = document.createElement('span');
    num.className = 'def-num';
    num.textContent = `${i + 1}.`;
    num.setAttribute('aria-hidden', 'true');

    const body = document.createElement('div');
    body.className = 'def-body';

    const defText = document.createElement('p');
    defText.className = 'def-text';
    defText.textContent = def.definition || '';
    body.appendChild(defText);

    /* Example sentence */
    if (def.example && def.example.trim()) {
      const example = document.createElement('p');
      example.className = 'def-example';
      example.textContent = `"${def.example}"`;
      body.appendChild(example);
    }

    item.appendChild(num);
    item.appendChild(body);
    block.appendChild(item);
  });

  return block;
}
/* ── Helpers ── */
function extractPhoneticText(entry) {
  if (Array.isArray(entry.phonetics)) {
    const match = entry.phonetics.find(p => p.text && p.text.trim());
    if (match) return match.text;
  }
  return entry.phonetic || null;
}
function extractAudioUrl(entry) {
  if (!Array.isArray(entry.phonetics)) return null;
  const match = entry.phonetics.find(p => p.audio && p.audio.trim() !== '');
  return match ? match.audio : null;
}
function collectSynonyms(meanings) {
  const seen = new Set();
  const out = [];
  meanings.forEach(m => {
    [...(m.synonyms || [])].forEach(s => {
      if (s && !seen.has(s)) { seen.add(s); out.push(s); }
    });
    (m.definitions || []).forEach(d => {
      [...(d.synonyms || [])].forEach(s => {
        if (s && !seen.has(s)) { seen.add(s); out.push(s); }
      });
    });
  });
  return out;
}
/* ── Loading / Error states ── */
function showLoading() {
  hide(els.results);
  hide(els.errorState);
  show(els.loadingState);
}
/**
 * showError — Feature 4.
 * Displays a clear, contextual error message without leaving the page.
 */
function showError(title, message) {
  els.errorTitle.textContent = title || 'Something went wrong';
  els.errorMsg.textContent = message || 'Please try again.';
  hide(els.loadingState);
  hide(els.results);
  show(els.errorState);
}
/* ═══════════════════════════════════════════════════════════════
   E. RENDER — SAVED WORDS LIST
   ═══════════════════════════════════════════════════════════════ */
function renderSavedList() {
  const hasWords = state.savedWords.length > 0;
  els.savedEmpty.hidden = hasWords;
  els.clearAllBtn.hidden = !hasWords;
  els.savedList.innerHTML = '';
  if (!hasWords) return;

  state.savedWords.forEach(item => {
    const li = document.createElement('li');
    li.className = 'saved-item';
    li.setAttribute('role', 'button');
    li.setAttribute('tabindex', '0');
    li.setAttribute('aria-label', `Look up ${item.word}`);

    const delBtn = document.createElement('button');
    delBtn.className = 'saved-item-del';
    delBtn.type = 'button';
    delBtn.textContent = '×';
    delBtn.setAttribute('aria-label', `Remove "${item.word}"`);
    delBtn.addEventListener('click', e => { e.stopPropagation(); unsaveWord(item.word); });

    if (item.partOfSpeech) {
      const posEl = document.createElement('p');
      posEl.className = 'saved-item-pos';
      posEl.textContent = item.partOfSpeech;
      li.appendChild(posEl);
    }

    const wordEl = document.createElement('p');
    wordEl.className = 'saved-item-word';
    wordEl.textContent = item.word;

    const defEl = document.createElement('p');
    defEl.className = 'saved-item-def';
    defEl.textContent = item.definition || 'No definition available.';

    li.appendChild(delBtn);
    li.appendChild(wordEl);
    li.appendChild(defEl);

    li.addEventListener('click', () => {
      els.searchInput.value = item.word;
      handleSearch(item.word);
      switchView('search');
    });
    li.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); li.click(); }
    });

    els.savedList.appendChild(li);
  });
}
/* ═══════════════════════════════════════════════════════════════
   F. SAVED WORDS — localStorage persistence
   ═══════════════════════════════════════════════════════════════ */
const STORAGE_KEY = 'wordly_saved';
function loadSavedWords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    state.savedWords = raw ? JSON.parse(raw) : [];
  } catch (_) { state.savedWords = []; }
}
function persistSavedWords() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.savedWords));
  } catch (_) {
    showToast('Storage unavailable — words will not persist.');
  }
}
function isWordSaved(word) {
  return state.savedWords.some(w => w.word.toLowerCase() === word.toLowerCase());
}
/** Toggle save on the currently displayed word */
function toggleSaveCurrentWord() {
  if (!state.currentEntry) return;
  const word = state.currentEntry.word;
  isWordSaved(word) ? unsaveWord(word) : saveWord(word);
}
function saveWord(word) {
  const entry = state.currentEntry;
  const firstMeaning = (entry.meanings || [])[0] || {};
  const firstDef = (firstMeaning.definitions || [])[0] || {};

  state.savedWords.unshift({
    word,
    phonetic: extractPhoneticText(entry) || '',
    partOfSpeech: firstMeaning.partOfSpeech || '',
    definition: firstDef.definition || ''
  });

  persistSavedWords();
  refreshSaveButton(word);
  updateSavedCount();
  showToast(`"${word}" saved to your list`);
}
function unsaveWord(word) {
  state.savedWords = state.savedWords.filter(
    w => w.word.toLowerCase() !== word.toLowerCase()
  );
  persistSavedWords();
  refreshSaveButton(word);
  updateSavedCount();
  renderSavedList();
  showToast(`"${word}" removed from saved words`);
}
/**
 * refreshSaveButton — Feature 3.
 * JavaScript directly adds/removes the `.saved` CSS class to change
 * the button's background, border colour, and icon fill colour
 * without any page reload.
 */
function refreshSaveButton(word) {
  if (!word) return;
  const saved = isWordSaved(word);
  els.saveBtn.classList.toggle('saved', saved);
  els.saveBtnLabel.textContent = saved ? 'Saved' : 'Save';
  els.saveBtn.setAttribute('aria-label',
    saved ? `Remove "${word}" from saved words` : `Save "${word}" to your list`
  );
}
function updateSavedCount() {
  const n = state.savedWords.length;
  els.savedCount.textContent = n;
  els.savedCount.setAttribute('aria-label', `${n} saved word${n !== 1 ? 's' : ''}`);
}
/* ═══════════════════════════════════════════════════════════════
   G. THEME — Feature 3: JS controls CSS via data-theme attribute
   Setting data-theme on <html> swaps the entire colour palette
   defined in style.css :root vs [data-theme="dark"] variables.
   ═══════════════════════════════════════════════════════════════ */
function loadTheme() {
  applyTheme(localStorage.getItem('wordly_theme') || 'light');
}
function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  const icon = els.themeToggle.querySelector('.theme-icon');
  if (icon) icon.textContent = theme === 'dark' ? '☀' : '◑';
  els.themeToggle.setAttribute('aria-label',
    `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode (currently ${theme})`);
  localStorage.setItem('wordly_theme', theme);
}
function toggleTheme() {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
}
/* ═══════════════════════════════════════════════════════════════
   H. NAVIGATION — SPA view switching (no page reload)
   ═══════════════════════════════════════════════════════════════ */
function switchView(viewName) {
  document.querySelectorAll('.view').forEach(v => {
    v.classList.remove('active');
    v.hidden = true;
  });
  document.querySelectorAll('.nav-btn[data-view]').forEach(btn => {
    btn.classList.remove('active');
    btn.removeAttribute('aria-current');
  });

  const target = document.getElementById(`view-${viewName}`);
  if (target) { target.classList.add('active'); target.hidden = false; }

  const activeBtn = document.querySelector(`.nav-btn[data-view="${viewName}"]`);
  if (activeBtn) { activeBtn.classList.add('active'); activeBtn.setAttribute('aria-current', 'page'); }

  if (viewName === 'saved') renderSavedList();
}
/* ═══════════════════════════════════════════════════════════════
   I. TOAST
   ═══════════════════════════════════════════════════════════════ */
let toastTimer;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2800);
}
/* ═══════════════════════════════════════════════════════════════
   SEARCH HANDLER
   Features 1 + 4: validate input → fetch → render OR show error
   ═══════════════════════════════════════════════════════════════ */
/**
 * handleSearch — the main entry point for every search action.
 * @param {string} [wordOverride]  optional word (synonym chip, saved card, etc.)
 */

async function handleSearch(wordOverride) {
  const raw = (wordOverride || els.searchInput.value || '').trim();

  /* Input validation — Feature 4 */
  if (!raw) {
    showError('Empty search', 'Please type a word into the search box before searching.');
    return;
  }
  if (/[^a-zA-Z\s'\-]/.test(raw)) {
    showError('Invalid characters',
      'Please enter a valid English word. Numbers and special characters are not supported.');
    return;
  }
  if (raw.length > 60) {
    showError('Too long', 'Please enter a single word or short phrase (max 60 characters).');
    return;
  }

  if (wordOverride) els.searchInput.value = wordOverride;

  showLoading();

  try {
    const data = await fetchWord(raw);
    renderResults(data);
    els.results.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (err) {
    const msg = err.message || '';
    if (msg.toLowerCase().includes('network')) {
      showError('Connection error', msg);
    } else if (msg.includes('was not found') || msg.includes('No results')) {
      showError('Word not found', msg);
    } else if (msg.includes('HTTP')) {
      showError('API error', msg);
    } else {
      showError('Something went wrong', msg || 'An unexpected error occurred. Please try again.');
    }
  }
}
/* ═══════════════════════════════════════════════════════════════
   J. EVENT LISTENERS
   ═══════════════════════════════════════════════════════════════ */
els.searchForm.addEventListener('submit', e => { e.preventDefault(); handleSearch(); });
document.querySelectorAll('.suggestion-chip').forEach(chip => chip.addEventListener('click', () => handleSearch(chip.dataset.word))
);
els.audioBtn.addEventListener('click', () => {
  if (!state.audioUrl) return;
  const player = els.audioPlayer;
  if (!player.paused) {
    player.pause(); player.currentTime = 0;
    els.audioBtn.classList.remove('playing');
    return;
  }
  player.src = state.audioUrl;
  player.play()
    .then(() => els.audioBtn.classList.add('playing'))
    .catch(() => showToast('Audio is unavailable for this word.'));
  player.onended = () => els.audioBtn.classList.remove('playing');
});
els.saveBtn.addEventListener('click', toggleSaveCurrentWord);
els.clearError.addEventListener('click', () => {
  hide(els.errorState);
  els.searchInput.focus();
  els.searchInput.select();
});
document.querySelectorAll('.nav-btn[data-view]').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view))
);
els.themeToggle.addEventListener('click', toggleTheme);
els.clearAllBtn.addEventListener('click', () => {
  if (!confirm('Remove all saved words? This cannot be undone.')) return;
  state.savedWords = [];
  persistSavedWords();
  updateSavedCount();
  renderSavedList();
  showToast('All saved words cleared.');
});
document.addEventListener('keydown', e => {
  if (e.key === '/' && document.activeElement !== els.searchInput) {
    e.preventDefault();
    els.searchInput.focus();
    els.searchInput.select();
  }
});
/* ═══════════════════════════════════════════════════════════════
   K. INIT
   ═══════════════════════════════════════════════════════════════ */
(function init() {
  loadTheme();
  loadSavedWords();
  updateSavedCount();
  // Ensure all non-active views are hidden on first load
  document.querySelectorAll('.view').forEach(v => {
    if (!v.classList.contains('active')) v.hidden = true;
  });
  els.searchInput.focus();
})();
