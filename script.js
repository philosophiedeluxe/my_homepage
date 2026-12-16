(() => {
  'use strict';

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const compact = window.matchMedia('(max-width: 720px)');
  const chapters = [...document.querySelectorAll('.chapter')];
  const root = document.documentElement;
  const navigation = [...document.querySelectorAll('.brand, .main-nav a, .mobile-nav a, .header-contact')];
  const mobileMenu = document.querySelector('.mobile-nav');
  const header = document.querySelector('.site-header');
  const journey = document.querySelector('.journey');
  const visual = document.querySelector('.journey-visual');
  const canvas = document.querySelector('#scene');
  const motion = document.querySelector('#motion-toggle');
  const skillButtons = [...document.querySelectorAll('[data-skill]')];
  const methodButtons = [...document.querySelectorAll('[data-method]')];
  const buildItems = [...document.querySelectorAll('[data-build]')];
  const skillDetail = document.querySelector('#skill-detail');
  const careerDetail = document.querySelector('#career-detail');
  const careerTimeline = document.querySelector('#career-timeline');
  const installLink = document.querySelector('#install-app');
  const installHelp = document.querySelector('#install-help');
  const installHelpCopy = document.querySelector('#install-help-copy');
  const themes = [
    { paper: [9, 13, 24], field: [18, 30, 53], accent: [154, 232, 255] },
    { paper: [18, 12, 31], field: [43, 25, 67], accent: [202, 173, 255] },
    { paper: [7, 22, 25], field: [10, 48, 51], accent: [137, 244, 225] },
    { paper: [12, 16, 33], field: [24, 36, 77], accent: [179, 198, 255] },
    { paper: [8, 21, 32], field: [13, 44, 68], accent: [143, 229, 255] },
    { paper: [27, 13, 30], field: [60, 25, 55], accent: [246, 177, 226] }
  ];

  const skillDescriptions = [
    'Oberflächen, Workflows und datenbankgestützte Business-Anwendungen entwickeln.',
    'Datenbanklogik, Validierungen und Regeln nah an den Daten abbilden.',
    'Interaktionen und responsive Oberflächen im Browser umsetzen.',
    'Anwendungslogik und Dienste mit Java, Spring Boot und MVC entwickeln.',
    'Abfragen und Datenhaltung mit SQL, Oracle DB und Microsoft SQL Server.',
    'REST-Schnittstellen einbinden und Praxiserfahrung mit Vaadin nutzen.',
    'Datenstrukturen und Beziehungen verständlich und wartbar modellieren.',
    'Scrum, Product Ownership, PRINCE2 und ITIL für nachvollziehbare Lieferung verbinden.'
  ];

  let selectedSkill = 0;
  let selectedMethod = 4;
  let methodOverridden = false;
  let hoverTarget = null;
  let nodeStimulus = null;
  let hoverBuildIndex = -1;
  let visible = true;
  let paused = false;
  let frame = 0;
  let last = 0;
  let clock = 0;
  let stops = [];
  let sectionTops = [];
  let viewportHeight = 1;
  let headerHeight = 0;
  let pageHeight = 0;
  let layout = [];
  let buildGeometry = [];
  let introGeometry = [];
  let buildStates = [];
  let paintedCareerProgress = -1;
  let phase = null;
  let scrollPosition = null;
  let scrollVelocity = 0;
  let paintedPhase = null;
  let paintedPaper = '';
  let paintedAccent = '';
  let paintedScroll = null;
  let pendingAnchorChapter = null;
  let anchorRevealChapter = null;
  let anchorFinishTimer = 0;
  let themeAccent = themes[0].accent;
  let activeChapter = -1;
  let visualStart = 0;
  let visualEnd = 0;
  let stickyOffset = 0;
  let pointer = { x: 0, y: 0 };
  const pointerGoal = { x: 0, y: 0 };
  let pointerPresence = 0;
  let pointerPresenceGoal = 0;
  let lastScrollY = null;
  let scrollEnergy = 0;
  let scrollFlow = 0;
  const clamp = (value) => Math.max(0, Math.min(1, value));
  const ease = value => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  };
  const clearanceLead = .42;

  const glassMaps = [...document.querySelectorAll('.glass-displacement-map')];
  if (glassMaps.length) {
    fetch('./image/glass-displacement.png')
      .then(response => {
        if (!response.ok) throw new Error('Die Glass-Displacement-Map konnte nicht geladen werden.');
        return response.blob();
      })
      .then(blob => {
        const objectUrl = URL.createObjectURL(blob);
        glassMaps.forEach(map => map.setAttribute('href', objectUrl));
        root.classList.add('glass-map-ready');
      })
      .catch(() => root.classList.remove('glass-map-ready'));
  }

  if (installLink) {
    const showInstallHelp = () => {
      if (!installHelp || !installHelpCopy) return;
      const userAgent = navigator.userAgent;
      const isAppleMobile = /iPhone|iPad|iPod/i.test(userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const isSafari = /Safari/i.test(userAgent) && !/Chrome|Chromium|CriOS|Edg/i.test(userAgent);
      installHelpCopy.textContent = isAppleMobile
        ? 'Öffne in Safari das Teilen-Menü und wähle „Zum Home-Bildschirm“. Danach kannst du die Seite wie eine App starten.'
        : isSafari
          ? 'Wähle in Safari im Menü „Ablage“ den Punkt „Zum Dock hinzufügen“.'
          : 'Öffne das Browsermenü und wähle „Installieren“ oder „App installieren“. Auf Mobilgeräten heißt der Eintrag häufig „Zum Startbildschirm hinzufügen“. Fehlt diese Option, öffne die Seite in einem Browser mit App-Installation.';
      installHelp.showModal();
    };
    installLink.addEventListener('click', event => {
      event.preventDefault();
      showInstallHelp();
    });
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
    }, { once: true });
  }

  const scene = window.createJourneyScene?.(canvas);

  function requestDraw() {
    if (scene && visible && !document.hidden && !frame) frame = requestAnimationFrame(draw);
  }

  function setHoverTarget(target) {
    if (hoverTarget?.group === target?.group && hoverTarget?.index === target?.index) return;
    hoverTarget = target;
    requestDraw();
  }

  function setHoverBuild(index) {
    if (hoverBuildIndex === index) return;
    hoverBuildIndex = index;
    requestDraw();
  }

  function chooseSkill(index, excite = false) {
    selectedSkill = index;
    if (excite) nodeStimulus = { group: 4, index };
    skillButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    skillDetail.querySelector('strong').textContent = skillButtons[index].textContent;
    skillDetail.querySelector('p').textContent = skillDescriptions[index];
    requestDraw();
  }

  function chooseMethod(index, excite = false) {
    selectedMethod = index;
    if (excite) nodeStimulus = { group: 3, index };
    methodButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    const button = methodButtons[index];
    const item = button?.closest('li');
    if (button && careerDetail) {
      careerDetail.querySelector('strong').textContent = button.dataset.label || button.textContent.trim();
      careerDetail.querySelector('p').textContent = item?.querySelector('p')?.textContent || '';
    }
    requestDraw();
  }

  skillButtons.forEach((button, index) => {
    button.addEventListener('click', () => chooseSkill(index, true));
    button.addEventListener('pointerenter', () => setHoverTarget({ group: 4, index }));
    button.addEventListener('pointerleave', () => { if (button !== document.activeElement) setHoverTarget(null); });
    button.addEventListener('focus', () => setHoverTarget({ group: 4, index }));
    button.addEventListener('blur', () => setHoverTarget(null));
  });
  methodButtons.forEach((button, index) => {
    button.addEventListener('click', () => { methodOverridden = true; chooseMethod(index, true); });
    button.addEventListener('pointerenter', () => setHoverTarget({ group: 3, index }));
    button.addEventListener('pointerleave', () => { if (button !== document.activeElement) setHoverTarget(null); });
    button.addEventListener('focus', () => setHoverTarget({ group: 3, index }));
    button.addEventListener('blur', () => setHoverTarget(null));
  });
  chapters.forEach(chapter => { chapter.tabIndex = -1; });
  const mobileMenuPanel = mobileMenu.querySelector('nav[popover]');
  if (mobileMenuPanel && typeof mobileMenuPanel.showPopover === 'function') {
    mobileMenu.addEventListener('toggle', () => {
      if (mobileMenu.open && !mobileMenuPanel.matches(':popover-open')) mobileMenuPanel.showPopover();
      if (!mobileMenu.open && mobileMenuPanel.matches(':popover-open')) mobileMenuPanel.hidePopover();
    });
  } else {
    mobileMenuPanel?.removeAttribute('popover');
  }
  mobileMenu.addEventListener('click', event => {
    if (event.target.closest('a')) mobileMenu.open = false;
  });
  mobileMenu.addEventListener('keydown', event => {
    if (event.key === 'Escape' && mobileMenu.open) {
      mobileMenu.open = false;
      mobileMenu.querySelector('summary').focus();
    }
  });

  if (!scene) return;

  const typography = window.createJourneyTypography?.(chapters.map(chapter => chapter.querySelector('h1, h2')));
  journey.classList.add('scene-ready');
  motion.hidden = reducedMotion.matches;
  buildStates = buildItems.map(element => ({ element, opening: 0, painted: null }));
  buildItems.forEach((item, index) => {
    item.addEventListener('focusin', () => setHoverBuild(index));
    item.addEventListener('focusout', event => {
      if (!item.contains(event.relatedTarget)) {
        setHoverBuild(buildItems.findIndex(candidate => candidate.contains(event.relatedTarget)));
      }
    });
  });

  function updateBuildFrame(scrollY, viewportTop, delta, immediate) {
    const contactReveal = ease(1 + (scrollY - stops[stops.length - 1]) / (viewportHeight * .16));
    const reduced = reducedMotion.matches;
    const apertures = [];
    const headingReveals = [];
    const visibleHeight = Math.max(1, viewportHeight - headerHeight);
    const lead = scrollFlow * (compact.matches ? 24 : 38);
    function reserve(box, clearance, shift = 0, heading = false, chapter = 0) {
      if (clearance < .005) return;
      const pad = (compact.matches ? 9 : 16) + (box.cue ? 6 : 0);
      const y = box.top - viewportTop;
      const top = y - pad - Math.max(0, lead);
      const bottom = y + box.height + pad + shift - Math.min(0, lead);
      // Retire text once its actual baseline has left the viewport. The
      // elastic release already supplies the trailing motion at this edge.
      const visible = ease((y + box.height + shift + 20) / 19) * ease((visibleHeight + 60 - top) / 58);
      if (!visible) return;
      const margin = pad + (heading ? 8 : 0);
      apertures.push({
        left: box.left - margin, right: box.left + box.width + margin,
        top: Math.max(-65, top), bottom: Math.min(visibleHeight + 65, bottom),
        clearance: visible * clearance, chapter
      });
    }
    for (const box of introGeometry) reserve(box, 1);
    let careerProgress = 0;
    let careerCount = 0;
    const targets = [];
    let arrival = null;
    const focusedElement = document.activeElement;
    buildGeometry.forEach((geometry, index) => {
      const state = buildStates[index];
      const distance = geometry.top - scrollY;
      const focused = state.element.contains(focusedElement);
      const entering = clamp((viewportHeight * .94 - distance) / (viewportHeight * .32));
      const remainingAtTop = clamp((distance + geometry.height - headerHeight + 12) / (viewportHeight * .20));
      const anchored = anchorRevealChapter === geometry.chapter;
      const fullyOpen = reduced || focused || anchored;
      const goal = fullyOpen ? 1 : Math.max(geometry.contact ? contactReveal : 0, Math.min(entering, remainingAtTop));
      const previous = state.opening;
      const smoothing = immediate || fullyOpen ? 1 : 1 - Math.exp(-delta / (goal > previous ? 62 : 108));
      const next = previous + (goal - previous) * smoothing;
      state.opening = Math.abs(goal - next) < .001 ? goal : next;
      // The contour reaches full clearance before any text appears. On the
      // way out, the same curve keeps the opening held until the text is gone.
      const clearance = ease(state.opening / clearanceLead);
      const progress = Math.round(ease((state.opening - clearanceLead) / (1 - clearanceLead)) * 1000) / 1000;
      if (geometry.heading) {
        // One signal per entrance, including a return from below. Hysteresis
        // avoids repeated flashes when scrolling back and forth at the edge.
        if (progress < .04) state.armed = true;
        if (progress >= .28 && state.armed) {
          if (!immediate) arrival = { x: geometry.x, y: geometry.y - viewportTop };
          state.armed = false;
        }
      }
      const shift = (1 - progress) * (geometry.heading && entering <= remainingAtTop ? 50 : 12);
      for (const box of geometry.boxes) reserve(box, clearance, shift, geometry.heading, geometry.chapter);
      if (geometry.heading) headingReveals[geometry.chapter] = { progress, atTop: remainingAtTop < entering };

      if (state.painted !== progress) {
        const remaining = (1 - progress) * 100;
        state.element.style.setProperty('--build-progress', progress.toFixed(3));
        if (!compact.matches) {
          state.element.style.setProperty('--build-cut-left', `${geometry.fromRight ? remaining : 0}%`);
          state.element.style.setProperty('--build-cut-right', `${geometry.fromRight ? 0 : remaining}%`);
        }
        state.element.style.setProperty('--build-offset', `${((1 - progress) * 12).toFixed(1)}px`);
        state.element.style.setProperty('--build-scale', (.99 + progress * .01).toFixed(3));
        state.painted = progress;
      }

      if (geometry.career) {
        careerProgress += progress;
        careerCount++;
      }
      if (progress > 0) targets.push({
        index,
        x: geometry.x,
        y: geometry.y - viewportTop,
        fromRight: geometry.fromRight,
        progress,
        hovered: hoverBuildIndex === index
      });
    });

    if (careerTimeline && careerCount) {
      const progress = Math.round(careerProgress / careerCount * 1000) / 1000;
      if (progress !== paintedCareerProgress) {
        careerTimeline.style.setProperty('--career-progress', progress.toFixed(3));
        paintedCareerProgress = progress;
      }
    }
    return { targets, apertures, headingReveals, arrival };
  }

  function measure() {
    const offset = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    const y = Math.max(0, window.scrollY);
    viewportHeight = Math.max(1, window.innerHeight);
    headerHeight = header.offsetHeight;
    pageHeight = root.scrollHeight;
    paintedScroll = null;
    const max = Math.max(0, pageHeight - viewportHeight);
    sectionTops = chapters.map(chapter => chapter.getBoundingClientRect().top + y);
    stops = sectionTops.map((top, index) => index === 0 ? 0 : Math.max(0, Math.min(max, top - offset)));
    const canvasBounds = canvas.getBoundingClientRect();
    const journeyBounds = journey.getBoundingClientRect();
    const left = canvasBounds.left;
    visualStart = journeyBounds.top + y;
    visualEnd = journeyBounds.bottom + y - canvasBounds.height;
    stickyOffset = parseFloat(getComputedStyle(visual).top) || 0;
    const anchor = (element, position = .5) => {
      const bounds = element.getBoundingClientRect();
      return { x: bounds.left + bounds.width * position - left, y: bounds.top + bounds.height / 2 + y };
    };
    layout = chapters.map((chapter, index) => {
      const innerElement = chapter.querySelector('.chapter-inner');
      const inner = innerElement.getBoundingClientRect();
      const junction = anchor(compact.matches ? innerElement : chapter.querySelector('.chapter-junction'));
      const controls = index === 3 ? methodButtons : index === 4 ? skillButtons : [];
      return {
        junction,
        content: { left: inner.left - left, top: inner.top + y, width: inner.width, height: inner.height },
        controls: controls.map(button => anchor(button, compact.matches || index === 4 ? 1 : 0))
      };
    });
    // Measure whole visible blocks, independent of animated letter transforms.
    function boxOf(element) {
      let x = 0, top = 0;
      for (let parent = element; parent; parent = parent.offsetParent) {
        x += parent.offsetLeft;
        top += parent.offsetTop;
        if (parent !== element) {
          x += parent.clientLeft;
          top += parent.clientTop;
        }
      }
      return { left: x - left, top, width: element.offsetWidth, height: element.offsetHeight };
    }
    function textBoxes(element) {
      // Protect the whole visible element as one soft field so fibres flow
      // around the content block instead of tracing individual text rows.
      return [boxOf(element)];
    }
    const introBlocks = [...chapters[0].querySelectorAll('.chapter-inner > *')].flatMap(textBoxes);
    const cue = boxOf(chapters[0].querySelector(compact.matches ? '.scroll-cue-copy--mobile' : '.scroll-cue-copy--desktop'));
    const introParts = [...introBlocks, { ...cue, cue: true }];
    const introLeft = Math.min(...introParts.map(box => box.left));
    const introTop = Math.min(...introParts.map(box => box.top));
    const introRight = Math.max(...introParts.map(box => box.left + box.width));
    const introBottom = Math.max(...introParts.map(box => box.top + box.height));
    // Keep the scroll cue inside the same opening as the hero copy.
    introGeometry = [{
      left: introLeft, top: introTop, width: introRight - introLeft,
      height: introBottom - introTop, cue: true
    }];
    layout[0].exit = cue.top + cue.height;
    buildGeometry = buildItems.map(element => {
      const bounds = boxOf(element);
      const fromRight = bounds.left + bounds.width / 2 < canvasBounds.width / 2;
      return {
        x: bounds.left + (fromRight ? bounds.width : 0),
        boxes: textBoxes(element),
        y: bounds.top + bounds.height / 2,
        top: bounds.top,
        height: bounds.height,
        fromRight,
        chapter: chapters.indexOf(element.closest('.chapter')),
        heading: element.matches('h2'),
        contact: Boolean(element.closest('.contact')),
        career: Boolean(element.closest('#career-timeline'))
      };
    });
    for (const state of buildStates) state.painted = null;
    scene.resize();
    requestDraw();
  }

  function scrollPhase(y) {
    for (let i = 0; i < stops.length - 1; i++) {
      if (y < stops[i + 1]) {
        const progress = clamp((y - stops[i]) / Math.max(1, stops[i + 1] - stops[i]));
        return i + progress;
      }
    }
    return chapters.length - 1;
  }

  function updateNavigation(index) {
    if (index === activeChapter) return;
    activeChapter = index;
    for (const link of navigation) {
      if (link.hash === '#' + chapters[index].id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }

  function chapterIndexFromHash(hash) {
    if (!hash || hash === '#') return -1;
    let id = hash.slice(1);
    try { id = decodeURIComponent(id); } catch {}
    return chapters.findIndex(chapter => chapter.id === id);
  }

  function finishAnchorNavigation() {
    if (pendingAnchorChapter === null) return;
    const expected = stops[pendingAnchorChapter];
    if (expected === undefined || Math.abs(window.scrollY - expected) > 12) return;
    anchorRevealChapter = pendingAnchorChapter;
    pendingAnchorChapter = null;
    requestDraw();
  }

  function armAnchorNavigation(index) {
    if (index < 0) return;
    pendingAnchorChapter = index;
    clearTimeout(anchorFinishTimer);
    anchorFinishTimer = window.setTimeout(finishAnchorNavigation, 180);
  }

  function updateAnchorReveal(scrollY) {
    if (anchorRevealChapter === null) return;
    const start = sectionTops[anchorRevealChapter];
    const end = sectionTops[anchorRevealChapter + 1] ?? pageHeight;
    const readingLine = scrollY + headerHeight + 18;
    if (readingLine < start - 4 || readingLine >= end) anchorRevealChapter = null;
  }

  function paintTheme() {
    if (phase === paintedPhase) return;
    const from = Math.min(themes.length - 2, Math.floor(phase));
    const fraction = phase - from;
    const amount = fraction * fraction * (3 - 2 * fraction);
    const rgb = color => `rgb(${color.join(',')})`;
    const blendColor = key => themes[from][key].map((channel, index) =>
      Math.round(channel + (themes[from + 1][key][index] - channel) * amount));
    const nextField = themes[from + 1].field;
    const arc = Math.sin(Math.PI * fraction);
    const travel = from % 2 === 0 ? 1 - amount : amount;
    const front = travel * 110 - 5;
    const field = rgb(blendColor('field'));
    const tint = `rgba(${nextField.join(',')},${(arc * arc * .87).toFixed(3)})`;

    themeAccent = blendColor('accent');
    const paper = rgb(blendColor('paper'));
    const accent = rgb(themeAccent);
    if (paper !== paintedPaper) root.style.setProperty('--journey-paper', paper);
    if (accent !== paintedAccent) root.style.setProperty('--journey-accent', accent);
    paintedPaper = paper;
    paintedAccent = accent;
    visual.style.setProperty('--journey-surface',
      `linear-gradient(117deg, transparent ${(front - 38).toFixed(2)}%, ${tint} ${front.toFixed(2)}%, transparent ${(front + 38).toFixed(2)}%), ` +
      `linear-gradient(117deg, var(--paper) 11%, ${field} 70%, var(--paper) 120%)`);
    paintedPhase = phase;
  }

  function draw(now) {
    frame = 0;
    if (!visible || document.hidden) return;
    const resetMotion = !last;
    const elapsed = resetMotion ? 1000 / 60 : Math.max(0, now - last);
    const delta = Math.min(40, elapsed);
    last = now;
    const scrollY = Math.min(Math.max(0, pageHeight - viewportHeight), Math.max(0, window.scrollY));
    const scrollStep = resetMotion || lastScrollY === null ? 0 : scrollY - lastScrollY;
    lastScrollY = scrollY;
    const raw = scrollPhase(scrollY);
    const reduced = reducedMotion.matches;
    const instant = resetMotion || Math.abs(scrollStep) >= viewportHeight * .72 || reduced || paused;
    if (scrollPosition === null || instant) {
      scrollPosition = scrollY;
      scrollVelocity = 0;
    } else {
      // Filter native scroll in pixels, before mapping it to chapter geometry.
      const seconds = Math.min(100, elapsed) / 1000;
      const frequency = compact.matches ? 35 : 28;
      const displacement = scrollPosition - scrollY;
      const impulse = scrollVelocity + frequency * displacement;
      const decay = Math.exp(-frequency * seconds);
      scrollPosition = scrollY + (displacement + impulse * seconds) * decay;
      scrollVelocity = (scrollVelocity - frequency * impulse * seconds) * decay;
      if (Math.abs(scrollY - scrollPosition) < .06 && Math.abs(scrollVelocity) < .5) {
        scrollPosition = scrollY;
        scrollVelocity = 0;
      }
    }
    // Let the spring fully absorb small wheel steps. Compress only the tail
    // of the lag so fast swipes cannot drag the opening away from the copy.
    const lag = scrollPosition - scrollY;
    const freeLag = compact.matches ? 17 : 32;
    const tail = compact.matches ? 11 : 30;
    const excess = Math.max(0, Math.abs(lag) - freeLag);
    const fieldScrollY = excess === 0 ? scrollPosition
      : scrollY + Math.sign(lag) * (freeLag + tail * Math.tanh(excess / tail));
    const fieldPhase = scrollPhase(fieldScrollY);
    phase = reduced && !compact.matches ? Math.round(raw) : fieldPhase;

    if (!paused && !reducedMotion.matches) {
      if (instant) {
        scrollEnergy = 0;
        scrollFlow = 0;
      }
      clock += delta;
      // The derivative of the damped position is continuous between wheel
      // events. A missing event on a high-refresh frame is not a stop.
      const speed = scrollVelocity / Math.max(1050, viewportHeight * 1.38);
      const drive = speed / Math.sqrt(1 + speed * speed);
      const scrollImpulse = Math.abs(drive);
      const damping = 1 - Math.exp(-delta / 52);
      pointer.x += (pointerGoal.x - pointer.x) * damping;
      pointer.y += (pointerGoal.y - pointer.y) * damping;
      const energyDamping = 1 - Math.exp(-delta / (scrollImpulse > scrollEnergy ? 72 : 310));
      scrollEnergy += (scrollImpulse - scrollEnergy) * energyDamping;
      const flowDamping = 1 - Math.exp(-delta / 74);
      scrollFlow += (drive - scrollFlow) * flowDamping;
      if (scrollImpulse === 0 && Math.abs(scrollFlow) < .002) scrollFlow = 0;
      const presenceDamping = 1 - Math.exp(-delta / (pointerPresenceGoal ? 65 : 160));
      pointerPresence += (pointerPresenceGoal - pointerPresence) * presenceDamping;
    } else {
      scrollEnergy = 0;
      scrollFlow = 0;
      pointerPresence = 0;
    }

    if (!methodOverridden && phase >= 2.72 && phase < 3.72) {
      const progress = clamp((phase - 2.72) / 1);
      const stage = Math.min(methodButtons.length - 1, Math.floor(progress * methodButtons.length));
      if (stage !== selectedMethod) chooseMethod(stage);
    }
    const signalProgress = clamp((phase - 1.52) / .92);

    const scrollRange = stops[stops.length - 1];
    if (paintedScroll !== fieldScrollY) {
      header.style.setProperty('--journey-progress', clamp(fieldScrollY / Math.max(1, scrollRange)));
      paintedScroll = fieldScrollY;
    }
    updateNavigation(Math.round(raw));
    paintTheme();
    const viewportTop = Math.min(visualEnd, Math.max(visualStart, scrollY + stickyOffset));
    const fieldViewportTop = Math.min(visualEnd, Math.max(visualStart, fieldScrollY + stickyOffset));
    updateAnchorReveal(scrollY);
    const { targets: buildTargets, apertures, headingReveals, arrival } = updateBuildFrame(
      fieldScrollY, viewportTop, delta, instant
    );
    typography?.update(phase, reduced, themes, headingReveals);
    scene.draw({
      phase, time: clock, pointer, signalProgress, skill: selectedSkill, method: selectedMethod,
      hover: hoverTarget, hoverBuildIndex, buildTargets, apertures, nodeStimulus, arrival,
      layout, viewportTop, fieldViewportTop, scrollPhase: fieldPhase, compact: compact.matches, accent: themeAccent, reduced,
      pointerPresence, pointerTracking: pointerPresenceGoal > 0, scrollEnergy, scrollFlow, delta, resetMotion, paused
    });
    nodeStimulus = null;
    if (!paused && !reduced) requestDraw();
  }

  document.addEventListener('click', event => {
    const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
    if (link) armAnchorNavigation(chapterIndexFromHash(link.getAttribute('href')));
  }, true);

  function onScroll() {
    methodOverridden = false;
    clearTimeout(anchorFinishTimer);
    if (pendingAnchorChapter !== null) anchorFinishTimer = window.setTimeout(finishAnchorNavigation, 180);
    requestDraw();
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('scrollend', finishAnchorNavigation, { passive: true });
  window.addEventListener('resize', measure, { passive: true });

  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(measure);
    chapters.forEach(chapter => observer.observe(chapter));
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) {
        lastScrollY = window.scrollY;
        requestDraw();
      }
      else last = 0;
    }).observe(visual);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      last = 0;
      pointerPresence = pointerPresenceGoal = 0;
    }
    else lastScrollY = window.scrollY;
    requestDraw();
  });

  motion.addEventListener('click', () => {
    paused = !paused;
    if (paused) pointerPresence = pointerPresenceGoal = 0;
    else last = performance.now();
    motion.setAttribute('aria-pressed', String(paused));
    motion.setAttribute('aria-label', paused ? 'Bewegung fortsetzen' : 'Bewegung pausieren');
    requestDraw();
  });
  reducedMotion.addEventListener('change', () => {
    motion.hidden = reducedMotion.matches;
    pointer = { x: 0, y: 0 };
    pointerGoal.x = 0;
    pointerGoal.y = 0;
    pointerPresence = 0;
    pointerPresenceGoal = 0;
    scrollEnergy = 0;
    scrollFlow = 0;
    requestDraw();
  });

  function hitNode(event) {
    if (event.target.closest('a, button, input, label, [data-build]')) return null;
    const bounds = canvas.getBoundingClientRect();
    return scene.hit(event.clientX - bounds.left, event.clientY - bounds.top);
  }

  journey.addEventListener('pointermove', event => {
    const bounds = canvas.getBoundingClientRect();
    const buildItem = event.target.closest('[data-build]');
    const focusedBuild = buildItems.findIndex(item => item.contains(document.activeElement));
    setHoverBuild(buildItem ? buildItems.indexOf(buildItem) : focusedBuild);
    if ((event.pointerType === 'mouse' || event.pointerType === 'pen') && !reducedMotion.matches && !paused &&
        bounds.width > 0 && bounds.height > 0 &&
        event.clientX >= bounds.left && event.clientX <= bounds.right &&
        event.clientY >= bounds.top && event.clientY <= bounds.bottom) {
      pointerGoal.x = (event.clientX - bounds.left) / bounds.width * 2 - 1;
      pointerGoal.y = (event.clientY - bounds.top) / bounds.height * 2 - 1;
      if (!pointerPresenceGoal) {
        pointer.x = pointerGoal.x;
        pointer.y = pointerGoal.y;
      }
      pointerPresenceGoal = 1;
    } else pointerPresenceGoal = 0;
    if (!event.target.closest('[data-skill], [data-method]')) {
      const hit = hitNode(event);
      journey.toggleAttribute('data-node-hit', Boolean(hit));
      setHoverTarget(hit);
    }
  });
  journey.addEventListener('pointerleave', () => {
    pointerPresenceGoal = 0;
    setHoverBuild(buildItems.findIndex(item => item.contains(document.activeElement)));
    setHoverTarget(null);
    journey.removeAttribute('data-node-hit');
  });
  journey.addEventListener('click', event => {
    const hit = hitNode(event);
    if (hit?.group === 4) chooseSkill(hit.index, true);
    if (hit?.group === 3) chooseMethod(hit.index, true);
  });

  chooseMethod(selectedMethod);
  measure();
  if (location.hash) {
    const initialChapter = chapterIndexFromHash(location.hash);
    if (initialChapter >= 0) {
      armAnchorNavigation(initialChapter);
      requestAnimationFrame(() => chapters[initialChapter].scrollIntoView({ block: 'start', behavior: 'auto' }));
    }
  }
})();
