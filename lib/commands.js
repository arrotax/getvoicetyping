/**
 * Spoken punctuation commands. Pure functions only - no DOM, no chrome APIs - so the
 * whole module is testable in isolation (see tests/commands.test.html).
 *
 * Applied to FINAL transcripts only. Interim text is left raw so the live preview does
 * not jump around while Chrome is still revising its guess.
 *
 * Injected into the content script world alongside content.js, which is where the
 * surrounding field text is known - sentence casing depends on what sits before the caret.
 */

globalThis.VoiceTypeCommands = (() => {
  /**
   * Ordered longest-phrase-first so "new paragraph" wins over "new line", and
   * "full stop" is never mistaken for a stray "stop".
   */
  /**
   * Command tables per language. A new paragraph starts a new thought, so the next word
   * is capitalized; a plain line break does not, because a shopping list or an address
   * should not gain capitals just because the line wrapped. That split matches how
   * established dictation tools behave.
   *
   * Keep the set of languages here in step with COMMAND_LANG_PREFIXES in config.js -
   * that constant is what the settings page uses to tell the user which languages have
   * punctuation commands.
   */
  const SETS = {
    en: [
      { words: ['new', 'paragraph'], insert: '\n\n', kind: 'break', endsSentence: true },
      { words: ['question', 'mark'], insert: '?', kind: 'punct', endsSentence: true },
      { words: ['exclamation', 'mark'], insert: '!', kind: 'punct', endsSentence: true },
      { words: ['exclamation', 'point'], insert: '!', kind: 'punct', endsSentence: true },
      { words: ['full', 'stop'], insert: '.', kind: 'punct', endsSentence: true },
      { words: ['new', 'line'], insert: '\n', kind: 'break' },
      { words: ['semicolon'], insert: ';', kind: 'punct' },
      { words: ['colon'], insert: ':', kind: 'punct' },
      { words: ['period'], insert: '.', kind: 'punct', endsSentence: true },
      { words: ['comma'], insert: ',', kind: 'punct' },
      // An em dash takes a space on both sides, unlike the marks that hug the word
      // in front of them.
      { words: ['dash'], insert: '—', kind: 'spaced' },
      // Parentheses (1.2.6, user request): "(" takes a space in front and none behind,
      // ")" hugs the word in front like a comma. Both spellings, since the recognizer
      // writes whichever it heard.
      { words: ['open', 'parenthesis'], insert: '(', kind: 'open' },
      { words: ['open', 'parentheses'], insert: '(', kind: 'open' },
      { words: ['close', 'parenthesis'], insert: ')', kind: 'close' },
      { words: ['close', 'parentheses'], insert: ')', kind: 'close' },
      // Quotes (1.2.7, user request): spaced exactly like the parentheses. Curly marks, not
      // the straight one, because only distinct opening and closing characters let a pause
      // between phrases still tell which side a quote is on (see insert.js). Russian gets
      // its own marks on the way out - see QUOTES.
      { words: ['open', 'quote'], insert: '“', kind: 'open' },
      { words: ['open', 'quotes'], insert: '“', kind: 'open' },
      { words: ['close', 'quote'], insert: '”', kind: 'close' },
      { words: ['close', 'quotes'], insert: '”', kind: 'close' },
      { words: ['end', 'quote'], insert: '”', kind: 'close' },
    ],
    ru: [
      { words: ['восклицательный', 'знак'], insert: '!', kind: 'punct', endsSentence: true },
      { words: ['вопросительный', 'знак'], insert: '?', kind: 'punct', endsSentence: true },
      { words: ['точка', 'с', 'запятой'], insert: ';', kind: 'punct' },
      { words: ['знак', 'вопроса'], insert: '?', kind: 'punct', endsSentence: true },
      { words: ['новый', 'абзац'], insert: '\n\n', kind: 'break', endsSentence: true },
      { words: ['с', 'новой', 'строки'], insert: '\n', kind: 'break' },
      { words: ['новая', 'строка'], insert: '\n', kind: 'break' },
      { words: ['двоеточие'], insert: ':', kind: 'punct' },
      { words: ['запятая'], insert: ',', kind: 'punct' },
      { words: ['точка'], insert: '.', kind: 'punct', endsSentence: true },
      { words: ['тире'], insert: '—', kind: 'spaced' },
      { words: ['абзац'], insert: '\n\n', kind: 'break', endsSentence: true },
      { words: ['открыть', 'скобку'], insert: '(', kind: 'open' },
      { words: ['открывающая', 'скобка'], insert: '(', kind: 'open' },
      { words: ['закрыть', 'скобку'], insert: ')', kind: 'close' },
      { words: ['закрывающая', 'скобка'], insert: ')', kind: 'close' },
      { words: ['открыть', 'кавычки'], insert: '“', kind: 'open' },
      { words: ['кавычки', 'открываются'], insert: '“', kind: 'open' },
      { words: ['закрыть', 'кавычки'], insert: '”', kind: 'close' },
      { words: ['кавычки', 'закрываются'], insert: '”', kind: 'close' },
    ],
  };

  // Longest phrases first, so "точка с запятой" wins over "точка" and "new paragraph"
  // over "new line".
  for (const set of Object.values(SETS)) {
    set.sort((a, b) => b.words.length - a.words.length);
  }

  /** @returns {Array|null} the command table for a BCP 47 tag, or null if there is none */
  function commandsFor(lang) {
    const prefix = String(lang || '').slice(0, 2).toLowerCase();
    return SETS[prefix] || null;
  }

  /* ---------- commands the user writes themselves ----------
   *
   * The tables above are hand-written and exist for two languages. The extension offers
   * fifty-three, so fifty-one of them dictate without punctuation - and that gap cannot be
   * closed by us: nobody here knows how a Thai or Marathi speaker says "full stop", and
   * guessing would put wrong words in front of people who would then be told they are
   * commands.
   *
   * Somebody who speaks the language does know. So the words become a setting, one phrase
   * per slot, and the slots stay fixed.
   *
   * Fixed slots rather than free "say this, get that" mappings, deliberately: a full stop
   * carries the rule that the next word is capitalized, and a paragraph carries it too.
   * Let people map arbitrary text and that logic silently stops matching, so the visible
   * result is missing capitals with no explanation. What varies between languages is the
   * word, not what a full stop does.
   */

  /**
   * Every action a spoken word can be bound to. `id` is what storage holds, `label` is
   * what the settings page shows, and the rest is the behaviour, which is not editable.
   */
  const SLOTS = [
    { id: 'comma', label: 'Comma', shows: ',', insert: ',', kind: 'punct' },
    { id: 'period', label: 'Full stop', shows: '.', insert: '.', kind: 'punct', endsSentence: true },
    { id: 'question', label: 'Question mark', shows: '?', insert: '?', kind: 'punct', endsSentence: true },
    { id: 'exclamation', label: 'Exclamation mark', shows: '!', insert: '!', kind: 'punct', endsSentence: true },
    { id: 'colon', label: 'Colon', shows: ':', insert: ':', kind: 'punct' },
    { id: 'semicolon', label: 'Semicolon', shows: ';', insert: ';', kind: 'punct' },
    { id: 'dash', label: 'Dash', shows: '—', insert: '—', kind: 'spaced' },
    // `added`: the slot arrived after people had already saved words (1.2.6). A saved table
    // that has no key for it predates the slot, so it gets the built-in word - see withNewSlots.
    { id: 'open', label: 'Open parenthesis', shows: '(', insert: '(', kind: 'open', added: true },
    { id: 'close', label: 'Close parenthesis', shows: ')', insert: ')', kind: 'close', added: true },
    { id: 'openQuote', label: 'Open quote', shows: '“', insert: '“', kind: 'open', added: true },
    { id: 'closeQuote', label: 'Close quote', shows: '”', insert: '”', kind: 'close', added: true },
    { id: 'newline', label: 'New line', shows: '↵', insert: '\n', kind: 'break' },
    { id: 'paragraph', label: 'New paragraph', shows: '¶', insert: '\n\n', kind: 'break', endsSentence: true },
    // Not punctuation: it takes back text that is already in the field. Carried in the
    // same list because to the person filling the form it is one more spoken word.
    { id: 'scratch', label: 'Take back the last phrase', shows: '⌫', action: 'delete-last' },
  ];

  /** The words the built-in tables use, so a language we do ship can be shown and edited. */
  function defaultWords(lang) {
    const table = commandsFor(lang);
    const words = {};
    if (table) {
      for (const slot of SLOTS) {
        if (slot.action) continue;
        const hit = table.find((c) => c.insert === slot.insert);
        if (hit) words[slot.id] = hit.words.join(' ');
      }
    }
    const prefix = String(lang || '').slice(0, 2).toLowerCase();
    const actions = ACTIONS[prefix];
    if (actions && actions.length) words.scratch = actions[0].words.join(' ');
    return words;
  }

  /**
   * Whether a saved table holds at least one phrase. A saved table with none is not "nothing
   * saved": since 1.2.6 it means the person cleared every row to switch punctuation off, and
   * only Reset (which deletes the entry) brings the built-in words back.
   */
  function hasWords(words) {
    return Boolean(words) && Object.values(words).some((v) => String(v || '').trim());
  }

  /**
   * A saved table with the built-in words filled in for slots that did not exist when it was
   * saved. Without this, anyone who had saved words for Russian (to change one phrase) got
   * empty, dead parenthesis rows in 1.2.6, because a saved table replaces the built-in one.
   *
   * Only `added` slots, and only when the key is absent: from 1.2.6 a cleared row is stored
   * as '' and stays cleared; an older table never stored blanks, so a missing ORIGINAL slot
   * there was cleared on purpose and must stay empty.
   */
  function withNewSlots(words, lang) {
    // Every row cleared means "punctuation off" (1.2.6): nothing is turned back on behind it.
    if (!hasWords(words)) return words;
    const defaults = defaultWords(lang);
    const out = Object.assign({}, words);
    for (const slot of SLOTS) {
      if (slot.added && !(slot.id in out) && defaults[slot.id]) out[slot.id] = defaults[slot.id];
    }
    return out;
  }

  /**
   * Turns {slotId: 'phrase'} into the same shape the built-in tables have.
   *
   * Empty and missing phrases are dropped rather than stored as blanks: an empty slot is
   * a language that has no word for that mark yet, not a command matching nothing.
   *
   * @returns {{punctuation: Array, actions: Array}}
   */
  function buildTable(words) {
    const punctuation = [];
    const actions = [];
    for (const slot of SLOTS) {
      const phrase = String((words && words[slot.id]) || '').trim();
      if (!phrase) continue;
      const parts = phrase.split(/\s+/).map(normalize).filter(Boolean);
      if (parts.length === 0) continue;
      if (slot.action) actions.push({ words: parts, action: slot.action });
      else {
        punctuation.push({
          words: parts, insert: slot.insert, kind: slot.kind, endsSentence: slot.endsSentence,
        });
      }
    }
    // Longest first, exactly as the built-in tables are sorted: a two-word phrase must
    // never lose to a one-word phrase that is its prefix.
    punctuation.sort((a, b) => b.words.length - a.words.length);
    actions.sort((a, b) => b.words.length - a.words.length);
    return { punctuation, actions };
  }

  /**
   * Actions are not punctuation - they change text that is already in the field, so a
   * false match destroys the user's work rather than adding a stray comma. Two defences:
   * every phrase is several words long and unlikely to be dictated by accident, and a
   * transcript only counts as an action when it consists of nothing else (see matchAction).
   */
  const ACTIONS = {
    en: [
      { words: ['scratch', 'that'], action: 'delete-last' },
      { words: ['strike', 'that'], action: 'delete-last' },
    ],
    ru: [
      { words: ['зачеркни', 'это'], action: 'delete-last' },
      { words: ['зачеркнуть', 'это'], action: 'delete-last' },
    ],
  };

  /**
   * Speech results carry no punctuation, but strip anyway so matching stays robust.
   *
   * Three details, all from 1.2.4 (2026-12-15), when the words people write for their own
   * language were first tested beyond English and Russian:
   *   - NFC first, so a letter typed precomposed on the settings page meets the same letter
   *     sent decomposed by the recognizer;
   *   - combining marks are kept (\p{M}). They were stripped, which made Hindi and Thai
   *     vowel signs and Hebrew points invisible to matching - harmless while both sides lost
   *     them, but it also made different words equal;
   *   - the typographic apostrophe counts as the plain one. Chrome writes "d’interrogation",
   *     a keyboard types "d'interrogation", and the French question mark never matched.
   */
  function normalize(word) {
    return String(word).normalize('NFC').toLowerCase()
      .replace(/[‘’ʼ]/g, "'")
      .replace(/[^\p{L}\p{M}\p{N}']/gu, '');
  }

  /*
   * Languages written without spaces between words. Matching word by word, as everywhere
   * else, never saw a command there: "你好逗号今天" is one "word" to a split on spaces, so
   * saved punctuation words were typed out literally (found by the 1.2.4 tests). In these
   * languages commands are found inside the text, and no spaces are added around marks.
   * Keyed by the first subtag, because the codes are cmn-Hans-CN, yue-Hant-HK, ja-JP...
   */
  const UNSPACED = new Set(['zh', 'cmn', 'yue', 'ja', 'th', 'lo', 'km', 'my']);

  /*
   * Chinese and Japanese write their own marks: full-width, and in Japanese a different
   * comma. The slots insert ASCII, which is right everywhere else; here the mark is swapped
   * on the way out (the owner's choice, 2026-12-15). Cantonese writes as Chinese does. A
   * mark not listed (the line breaks, the dash in Japanese) stays as the slot defines it.
   */
  const FULL_WIDTH = {
    zh: { ',': '，', '.': '。', '?': '？', '!': '！', ':': '：', ';': '；', '—': '——', '(': '（', ')': '）' },
    ja: { ',': '、', '.': '。', '?': '？', '!': '！', ':': '：', ';': '；', '(': '（', ')': '）', '“': '「', '”': '」' },
  };

  /*
   * Quote marks for spaced languages that do not write “ ” (1.2.7). Russian, Ukrainian and
   * Belarusian write «ёлочки». Any other language keeps the slot's “ ”; the mapping is by
   * language rather than by which word was said, so a user's own words get it too.
   */
  const QUOTES = { ru: { '“': '«', '”': '»' }, uk: { '“': '«', '”': '»' }, be: { '“': '«', '”': '»' } };

  function quotesFor(lang) {
    return QUOTES[String(lang || '').split('-')[0].toLowerCase()] || null;
  }

  /**
   * The mark a settings row shows for this language. Only the quote rows differ by language
   * (« » in Russian, 「」 in Japanese); every other row shows the slot's own mark, as before.
   */
  function shownMark(slot, lang) {
    if (slot.id !== 'openQuote' && slot.id !== 'closeQuote') return slot.shows;
    const map = quotesFor(lang) || marksFor(lang);
    return (map && map[slot.insert]) || slot.shows;
  }
  const FULL_WIDTH_BY_SUBTAG = { zh: 'zh', cmn: 'zh', yue: 'zh', ja: 'ja' };

  /** The marks this language writes, or null for the slot's own ASCII. */
  function marksFor(lang) {
    const key = FULL_WIDTH_BY_SUBTAG[String(lang || '').split('-')[0].toLowerCase()];
    return key ? FULL_WIDTH[key] : null;
  }

  function isUnspaced(lang) {
    return UNSPACED.has(String(lang || '').split('-')[0].toLowerCase());
  }

  /**
   * The text reduced to what normalize() keeps, with each kept character's place in the
   * original - so a match found in the reduced text can be cut out of the real one.
   */
  function compactOf(text) {
    const chars = [];
    const start = [];
    const end = [];
    let at = 0;
    for (const ch of text) {
      const kept = normalize(ch);
      for (const c of kept) {
        chars.push(c);
        start.push(at);
        end.push(at + ch.length);
      }
      at += ch.length;
    }
    return { s: chars.join(''), start, end };
  }

  /** A command's phrase as one run of characters, the way an unspaced language says it. */
  function runOf(command) {
    return command.words.join('');
  }

  /**
   * Cuts unspaced text into plain runs and commands, left to right, longest command first.
   * @returns {Array<{text: string}|{command: object}>}
   */
  function segmentUnspaced(text, table) {
    const compact = compactOf(text);
    const ordered = table.slice().sort((a, b) => runOf(b).length - runOf(a).length);
    const out = [];
    let plainFrom = 0;
    for (let i = 0; i < compact.s.length;) {
      const command = ordered.find((c) => runOf(c) && compact.s.startsWith(runOf(c), i));
      if (!command) { i += 1; continue; }
      const len = runOf(command).length;
      const from = compact.start[i];
      if (from > plainFrom) out.push({ text: text.slice(plainFrom, from) });
      out.push({ command });
      plainFrom = compact.end[i + len - 1];
      i += len;
    }
    if (plainFrom < text.length) out.push({ text: text.slice(plainFrom) });
    return out;
  }

  /**
   * Recognizes an action that ENDS the utterance, and reports what was said before it.
   *
   * It cannot require the command to stand alone: Chrome often does not finalize a phrase
   * before the next words arrive, so "hello world scratch that" turns up as one result and
   * an exact-match rule typed the command out instead of obeying it.
   *
   * Trailing-only keeps the guarantee that matters. "please scratch that itch" is still
   * plain text, because the command is not at the end.
   *
   * @returns {{action: string, rest: string}|null} `rest` is the speech preceding the
   *   command - words the user retracted in the same breath, so they were never committed.
   */
  function matchAction(transcript, lang, words) {
    // A user-written table wins outright when there is one: it IS the language's set of
    // commands, not an addition to ours.
    const table = words ? buildTable(withNewSlots(words, lang)).actions
      : ACTIONS[String(lang || 'en').slice(0, 2).toLowerCase()];
    if (!table || table.length === 0) return null;

    if (isUnspaced(lang)) {
      // The phrase has to END the text here too; only "ends with" is a different question
      // when there are no word boundaries to count.
      const text = String(transcript).trim();
      const compact = compactOf(text);
      const ordered = table.slice().sort((a, b) => runOf(b).length - runOf(a).length);
      for (const entry of ordered) {
        const run = runOf(entry);
        if (!run || !compact.s.endsWith(run)) continue;
        const from = compact.start[compact.s.length - run.length];
        return { action: entry.action, rest: text.slice(0, from).trim() };
      }
      return null;
    }

    const spoken = String(transcript).trim().split(/\s+/).filter(Boolean);
    if (spoken.length === 0) return null;
    const normalized = spoken.map(normalize);

    // Longest phrase first, so a two-word command never loses to a one-word prefix.
    const ordered = table.slice().sort((a, b) => b.words.length - a.words.length);

    for (const entry of ordered) {
      const at = normalized.length - entry.words.length;
      if (at < 0) continue;
      if (!entry.words.every((w, i) => w === normalized[at + i])) continue;
      return { action: entry.action, rest: spoken.slice(0, at).join(' ') };
    }
    return null;
  }

  function matchAt(table, words, index) {
    for (const command of table) {
      const phrase = command.words;
      if (index + phrase.length > words.length) continue;
      let hit = true;
      for (let i = 0; i < phrase.length; i++) {
        if (normalize(words[index + i]) !== phrase[i]) { hit = false; break; }
      }
      if (hit) return command;
    }
    return null;
  }

  function capitalizeWord(word) {
    return word.charAt(0).toUpperCase() + word.slice(1);
  }

  /*
   * The recognizer's own capital, and the third position taken on it.
   *
   * Chrome capitalizes the first word of every utterance it hands back. Stripping that
   * capital from every phrase was tried on 2026-09-08 and reverted the same day: people
   * dictate in separate phrases far more often than they pause mid-sentence, so nearly
   * every sentence then started lowercase. Leaving it alone was the opposite mistake,
   * reported 2026-09-25 as capitals appearing in the middle of a sentence at random.
   *
   * Neither rule works on its own, because both ignore the thing that decides it: where
   * the caret is. That is already known - startsSentence is computed from the text in
   * front of the caret for exactly this - so the capital now stands where a sentence
   * begins and comes off where one does not, on the first word only, which is the only
   * word Chrome capitalizes by itself.
   *
   * Two limits, both deliberate. A phrase that begins mid-sentence with a name comes out
   * lowercased; a name is rarer than a stray capital and, unlike one, is obvious to
   * whoever reads the line back. And where the position is not read but guessed - Google
   * Docs, where nothing before the caret can be seen - nothing is taken off at all.
   */

  /** Takes Chrome's utterance capital off a word that is not starting a sentence. */
  function uncapitalizeWord(word) {
    // "I", "A" - a single letter either keeps its capital or is a letter being spelled.
    if (word.length === 1) return word;
    // NASA, PDF, OK: all-caps is never the recognizer's utterance capital.
    if (word === word.toUpperCase()) return word;
    // I'm, I'll, I've keep theirs. Compared by character code so that no apostrophe is
    // written in this file: a lone quote is read as the start of a string by the static
    // checker in tools/, which then loses every declaration after it. 39 is the straight
    // apostrophe, 8217 the curly one.
    const second = word.charCodeAt(1);
    if (word.charCodeAt(0) === 73 && (second === 39 || second === 8217)) return word;
    return word.charAt(0).toLowerCase() + word.slice(1);
  }

  /**
   * Turns a raw final transcript into finished text.
   *
   * @param {string} transcript raw text from SpeechRecognition
   * @param {{lang?: string, punctuation?: boolean, capitalize?: boolean, startsSentence?: boolean}} [options]
   *   lang           - BCP 47 tag; picks the command table. Defaults to English
   *   punctuation    - false leaves spoken command words as literal text
   *   capitalize     - false skips automatic sentence casing
   *   startsSentence - true when the caret sits at the start of a sentence
   *   knownPosition  - false when that answer is a guess rather than something read
   * @returns {string}
   */
  function applyCommands(transcript, options) {
    const opts = options || {};
    const doCaps = opts.capitalize !== false;
    const startsSentence = opts.startsSentence !== false;
    // Whether "not a sentence start" was read from the text or merely assumed. Taking a
    // capital off on an assumption is how a fresh sentence in Google Docs would arrive
    // lowercased, so an unknown position leaves the recognizer capital where it is.
    const knownPosition = opts.knownPosition !== false;

    // No table for this language means the text passes through untouched - better than
    // matching English words against, say, Korean and inventing punctuation.
    // Same rule as matchAction: words the user wrote replace the built-in table rather
    // than adding to it.
    const table = opts.punctuation === false
      ? null
      : (opts.words ? buildTable(withNewSlots(opts.words, opts.lang)).punctuation : commandsFor(opts.lang || 'en'));

    if (table && table.length && isUnspaced(opts.lang)) {
      return applyUnspaced(String(transcript).trim(), table, doCaps && startsSentence, marksFor(opts.lang));
    }

    const words = String(transcript).trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return '';

    const quotes = quotesFor(opts.lang);
    const tokens = [];
    for (let i = 0; i < words.length; i++) {
      const command = table ? matchAt(table, words, i) : null;
      if (command) {
        const value = (quotes && quotes[command.insert]) || command.insert;
        tokens.push({ type: command.kind, value, endsSentence: command.endsSentence });
        i += command.words.length - 1;
      } else {
        tokens.push({ type: 'word', value: words[i] });
      }
    }

    let out = '';
    let atSentenceStart = doCaps && startsSentence;

    // Only the first word of a phrase carries Chrome's utterance capital; any later
    // capital is its own guess at a name and is left alone.
    let firstWord = true;
    // Set right after "(": the next word follows it with no space.
    let glued = false;

    for (const token of tokens) {
      if (token.type === 'word') {
        // Space before every word except at the very start or right after a line break.
        if (out && !out.endsWith('\n') && !glued) out += ' ';
        glued = false;
        if (atSentenceStart) out += capitalizeWord(token.value);
        else if (firstWord && doCaps && knownPosition) out += uncapitalizeWord(token.value);
        else out += token.value;
        firstWord = false;
        atSentenceStart = false;
      } else if (token.type === 'punct') {
        // Punctuation hugs the preceding word: never a space in front of it.
        out += token.value;
        glued = false;
        if (doCaps && token.endsSentence) atSentenceStart = true;
      } else if (token.type === 'close') {
        // Hugs the word in front, like a comma; the next word brings its own space.
        out = out.replace(/[ \t]+$/, '') + token.value;
        glued = false;
      } else if (token.type === 'open') {
        // A space in front (unless the line just began), none behind. Sentence state is
        // left alone: "Done. (Next" still capitalizes Next.
        if (out && !out.endsWith('\n') && !glued) out += ' ';
        out += token.value;
        glued = true;
      } else if (token.type === 'spaced') {
        // Takes a space in front; the following word supplies the one behind it.
        if (out && !out.endsWith('\n') && !glued) out += ' ';
        out += token.value;
        glued = false;
      } else {
        glued = false;
        out = out.replace(/[ \t]+$/, '') + token.value;
        // Only a paragraph break starts a sentence. A line break leaves the state alone,
        // so "done period new line next" still capitalizes Next - the period decided that,
        // not the break.
        if (doCaps && token.endsSentence) atSentenceStart = true;
      }
    }

    return out;
  }

  /**
   * applyCommands for a language written without spaces. The text between commands is kept
   * exactly as recognized - including the spaces Thai puts between phrases - and marks are
   * attached with no space on either side, as these scripts write them. Capitals only
   * matter for Latin words mixed in, and only at the start of a sentence.
   */
  function applyUnspaced(text, table, startsSentence, marks) {
    if (!text) return '';
    const parts = segmentUnspaced(text, table);
    let out = '';
    let atSentenceStart = startsSentence;
    parts.forEach((part, i) => {
      if (part.text !== undefined) {
        let chunk = part.text;
        // Spaces next to a command belong to the command, not to the text.
        if (i > 0) chunk = chunk.replace(/^\s+/, '');
        if (i < parts.length - 1) chunk = chunk.replace(/\s+$/, '');
        if (!chunk) return;
        out += atSentenceStart ? capitalizeWord(chunk) : chunk;
        atSentenceStart = false;
        return;
      }
      const command = part.command;
      const mark = (marks && marks[command.insert]) || command.insert;
      if (command.kind === 'break') out = out.replace(/[ \t]+$/, '') + mark;
      else out = out.replace(/\s+$/, '') + mark;
      if (command.endsSentence) atSentenceStart = true;
    });
    return out;
  }

  /** Which phrases a given language understands - handy for tests and for the UI. */
  function commandList(lang) {
    const table = commandsFor(lang || 'en');
    if (!table) return [];
    return table.map((c) => ({
      phrase: c.words.join(' '),
      inserts: c.insert.replace(/\n/g, '\\n'),
    }));
  }

  /** The action phrases a language understands - for the settings page and for tests. */
  function actionList(lang) {
    const prefix = String(lang || 'en').slice(0, 2).toLowerCase();
    return (ACTIONS[prefix] || []).map((a) => ({ phrase: a.words.join(' '), action: a.action }));
  }

  return {
    applyCommands, commandsFor, commandList, matchAction, actionList,
    SLOTS, defaultWords, buildTable, withNewSlots, hasWords, shownMark,
  };
})();
