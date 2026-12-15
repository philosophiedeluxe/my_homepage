(() => {
  'use strict';

  const clamp = value => Math.max(0, Math.min(1, value));
  const smooth = value => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  };

  function createTypography(headings) {
    const titles = headings.map(heading => {
      const words = [];
      const accessibleTitle = heading.cloneNode(true);
      accessibleTitle.querySelectorAll('br').forEach(br => br.replaceWith(' '));
      accessibleTitle.querySelectorAll('[aria-hidden="true"]').forEach(node => node.remove());
      heading.setAttribute('aria-label', accessibleTitle.textContent.replace(/\s+/g, ' ').trim());
      const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);

      for (const node of nodes) {
        const fragment = document.createDocumentFragment();
        for (const part of node.data.split(/(\s+)/)) {
          if (!part.trim()) {
            fragment.append(document.createTextNode(part));
            continue;
          }
          const word = document.createElement('span');
          word.className = 'title-word';
          word.setAttribute('aria-hidden', 'true');
          const letters = Array.from(part, character => {
            const letter = document.createElement('span');
            letter.className = 'title-letter';
            letter.textContent = character;
            word.append(letter);
            return letter;
          });
          words.push({ element: word, letters, accent: Boolean(node.parentElement.closest('em')) });
          fragment.append(word);
        }
        node.replaceWith(fragment);
      }
      return words;
    });
    let lastPhase = null;
    let lastPalettePhase = null;
    let lastReduced = null;
    let lastReveals = [];

    function update(phase, reduced, themes, reveals) {
      const palettePhase = Math.round(phase * 512) / 512;
      const samePalette = palettePhase === lastPalettePhase && reduced === lastReduced;
      titles.forEach((words, index) => {
        if (index === 0 && phase > 1.1 && reduced === lastReduced) return;
        const reveal = reveals[index];
        const last = lastReveals[index];
        if (!reduced && reveal?.progress === 0) return;
        const samePose = reduced === lastReduced && (reveal
          ? reveal.progress === last?.progress && reveal.atTop === last?.atTop
          : phase === lastPhase);
        const entered = !reduced && reveal?.progress > 0 && last?.progress === 0;
        if (samePalette && samePose && !entered) return;
        const hidden = reveal ? 1 - reveal.progress : 0;
        const arrival = reduced || reveal?.atTop ? 0 : hidden;
        const departure = reduced ? 0 : reveal
          ? (reveal.atTop ? hidden : 0)
          : smooth((phase - index - .20) / .65);
        words.forEach(({ element: word, letters, accent }, order) => {
          const stagger = clamp(arrival * (1 + order * .08));
          const y = stagger * 22 - departure * 10;
          if (!samePose) {
            word.style.transform = reduced ? 'none' : `translateY(${y.toFixed(2)}px)`;
            word.style.opacity = String(1 - stagger * .14 - departure * .12);
          }
          letters.forEach((letter, position) => {
            const rank = (order + position / letters.length) / words.length;
            const bend = Math.sin(rank * Math.PI) * stagger;
            const lift = bend * 14;
            if (!samePose) {
              letter.style.transform = reduced || !stagger ? 'none' :
                `translate3d(${(stagger * (rank - .5) * 12).toFixed(2)}px,${lift.toFixed(2)}px,0) rotateY(${(stagger * 32).toFixed(2)}deg) rotateX(${(-bend * 16).toFixed(2)}deg)`;
            }
            const colorPhase = Math.max(0, Math.min(themes.length - 1, palettePhase + (rank - .5) * .32));
            const from = Math.min(themes.length - 2, Math.floor(colorPhase));
            const amount = smooth(colorPhase - from);
            const color = themes[from].accent.map((channel, channelIndex) => {
              const value = channel + (themes[from + 1].accent[channelIndex] - channel) * amount;
              return Math.round(accent ? value : 249 + (value - 249) * (.06 + stagger * .18));
            });
            letter.style.color = reduced ? '' : `rgb(${color.join(',')})`;
          });
        });
      });
      lastPhase = phase;
      lastPalettePhase = palettePhase;
      lastReduced = reduced;
      lastReveals = reveals;
    }

    return { update };
  }

  window.createJourneyTypography = createTypography;
})();
