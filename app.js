/* Lightweight X.com-inspired runtime for mlresources-main (zero WebGL/DOM rasterization) */
(function () {
  'use strict';

  // External links open safely in new tabs
  var links = document.getElementsByTagName('a');
  for (var i = 0; i < links.length; i++) {
    var href = links[i].getAttribute('href');
    if (href && href.indexOf('http') === 0) {
      links[i].setAttribute('target', '_blank');
      links[i].setAttribute('rel', 'noopener noreferrer');
    }
  }

  // Theme toggle (Anthropic warm Ivory #faf9f5 / Slate Ink #141413)
  var themeButtons = document.querySelectorAll('[data-theme-toggle]');
  var themeMeta = document.querySelector('meta[name="theme-color"]');

  themeButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      var next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      document.documentElement.style.colorScheme = next;
      try { localStorage.setItem('lg-theme', next); } catch (e) {}
      if (themeMeta) themeMeta.setAttribute('content', next === 'dark' ? '#141413' : '#faf9f5');
    });
  });

  // Back-to-top button with state guard (no redundant DOM writes on scroll)
  var backToTop = document.getElementById('back-to-top');
  if (backToTop) {
    var backVisible = false;
    var scrollTick = false;
    window.addEventListener('scroll', function () {
      if (scrollTick) return;
      scrollTick = true;
      requestAnimationFrame(function () {
        scrollTick = false;
        var shouldShow = window.scrollY > 300;
        if (shouldShow !== backVisible) {
          backVisible = shouldShow;
          backToTop.classList.toggle('visible', shouldShow);
        }
      });
    }, { passive: true });
  }

  // Scroll-spy via IntersectionObserver
  var spyLinks = Array.prototype.slice.call(document.querySelectorAll('[data-spy-link]'));
  var spyHeadings = [];
  var spyMap = Object.create(null);
  spyLinks.forEach(function (a) {
    var id = a.dataset.spyLink;
    if (!id) return;
    if (!spyMap[id]) {
      var h = document.getElementById(id);
      if (h) {
        spyHeadings.push(h);
        spyMap[id] = [];
      }
    }
    if (spyMap[id]) spyMap[id].push(a);
  });

  var activeSpyId = '';
  if ('IntersectionObserver' in window && spyHeadings.length) {
    var spyObserver = new IntersectionObserver(function (entries) {
      for (var k = 0; k < entries.length; k++) {
        if (entries[k].isIntersecting) {
          var nextId = entries[k].target.id;
          if (nextId !== activeSpyId) {
            if (activeSpyId && spyMap[activeSpyId]) {
              spyMap[activeSpyId].forEach(function (el) { el.classList.remove('active'); });
            }
            activeSpyId = nextId;
            if (spyMap[activeSpyId]) {
              spyMap[activeSpyId].forEach(function (el) { el.classList.add('active'); });
            }
          }
          break;
        }
      }
    }, { rootMargin: '-15% 0px -75% 0px' });
    spyHeadings.forEach(function (h) { spyObserver.observe(h); });
  }

  // Filtering & pre-indexed live search
  var searchInput = document.getElementById('resource-search') || document.getElementById('guide-search');
  var clearBtn = document.getElementById('search-clear');
  var kbdHint = document.getElementById('search-kbd');
  var statusEl = document.getElementById('filter-status');
  var emptyState = document.getElementById('empty-state');
  var filterButtons = Array.prototype.slice.call(document.querySelectorAll('[data-filter]'));
  var sectionEls = Array.prototype.slice.call(document.querySelectorAll('.resource-section'));
  var isResourcesPage = Boolean(document.getElementById('resources-content'));
  var activeFilter = 'all';

  // Build search index once on startup
  var indexedSections = sectionEls.map(function (sec) {
    if (isResourcesPage) {
      var lists = Array.prototype.slice.call(sec.querySelectorAll('ol, ul')).map(function (list) {
        var prev = list.previousElementSibling;
        var heading = prev && (prev.tagName === 'H3' || prev.tagName === 'H4') ? prev : null;
        var items = Array.prototype.slice.call(list.children).map(function (li) {
          return {
            el: li,
            text: li.textContent.toLowerCase(),
            linkCount: li.getElementsByTagName('a').length || 1,
            hidden: false
          };
        });
        return { el: list, heading: heading, items: items, hidden: false, headingHidden: false };
      });
      return { el: sec, group: sec.dataset.group || '', lists: lists, hidden: false };
    } else {
      var disclosures = Array.prototype.slice.call(sec.querySelectorAll('details.disclose')).map(function (d) {
        return { el: d, text: d.textContent.toLowerCase(), hidden: false };
      });
      return {
        el: sec,
        group: sec.dataset.group || '',
        text: sec.textContent.toLowerCase(),
        disclosures: disclosures,
        hidden: false
      };
    }
  });

  function setHidden(el, shouldHide, stateObj, key) {
    if (!el || stateObj[key] === shouldHide) return;
    stateObj[key] = shouldHide;
    el.classList.toggle('is-hidden', shouldHide);
  }

  var filterScheduled = false;
  function scheduleFilters() {
    if (filterScheduled) return;
    filterScheduled = true;
    requestAnimationFrame(applyFilters);
  }

  function applyFilters() {
    filterScheduled = false;
    var q = (searchInput ? searchInput.value : '').trim().toLowerCase();
    if (clearBtn) clearBtn.classList.toggle('visible', q.length > 0);
    if (kbdHint) kbdHint.style.display = q.length > 0 ? 'none' : '';

    var visibleCount = 0;
    var visibleSections = 0;

    for (var s = 0; s < indexedSections.length; s++) {
      var sec = indexedSections[s];
      var groupMatch = activeFilter === 'all' || sec.group === activeFilter;

      if (isResourcesPage) {
        if (!groupMatch) {
          setHidden(sec.el, true, sec, 'hidden');
          continue;
        }
        var sectionVisibleItems = 0;
        for (var l = 0; l < sec.lists.length; l++) {
          var list = sec.lists[l];
          var listVisible = 0;
          for (var m = 0; m < list.items.length; m++) {
            var item = list.items[m];
            var match = !q || item.text.indexOf(q) !== -1;
            setHidden(item.el, !match, item, 'hidden');
            if (match) {
              listVisible += 1;
              sectionVisibleItems += 1;
              visibleCount += item.linkCount;
            }
          }
          setHidden(list.el, listVisible === 0, list, 'hidden');
          if (list.heading) {
            setHidden(list.heading, listVisible === 0, list, 'headingHidden');
          }
        }
        var hideSec = sectionVisibleItems === 0;
        setHidden(sec.el, hideSec, sec, 'hidden');
        if (!hideSec) visibleSections += 1;
      } else {
        var textMatch = !q || sec.text.indexOf(q) !== -1;
        var show = groupMatch && textMatch;
        setHidden(sec.el, !show, sec, 'hidden');
        if (show) {
          visibleSections += 1;
          for (var d = 0; d < sec.disclosures.length; d++) {
            var disc = sec.disclosures[d];
            if (q) {
              var hit = disc.text.indexOf(q) !== -1;
              setHidden(disc.el, !hit, disc, 'hidden');
              if (hit && !disc.el.open) disc.el.open = true;
            } else {
              setHidden(disc.el, false, disc, 'hidden');
            }
          }
        }
      }
    }

    if (statusEl) {
      statusEl.textContent = String(isResourcesPage ? visibleCount : visibleSections);
    }
    if (emptyState) {
      emptyState.classList.toggle('visible', visibleSections === 0);
    }
  }

  filterButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      activeFilter = btn.dataset.filter || 'all';
      filterButtons.forEach(function (b) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      applyFilters();
    });
  });

  if (searchInput) {
    searchInput.addEventListener('input', scheduleFilters);
  }

  if (clearBtn && searchInput) {
    clearBtn.addEventListener('click', function () {
      searchInput.value = '';
      searchInput.focus();
      applyFilters();
    });
  }

  // Collapse / Expand Leadership Principles (guide.html)
  var toggleLpsBtn = document.getElementById('toggle-lps');
  if (toggleLpsBtn) {
    var lpDetails = Array.prototype.slice.call(document.querySelectorAll('.lp-grid details.disclose'));
    var lpsOpen = true;
    toggleLpsBtn.addEventListener('click', function () {
      lpsOpen = !lpsOpen;
      for (var i = 0; i < lpDetails.length; i++) {
        lpDetails[i].open = lpsOpen;
      }
      toggleLpsBtn.textContent = lpsOpen ? 'Collapse LPs' : 'Expand LPs';
    });
  }

  // Keyboard shortcuts ('/', Ctrl/Cmd+K, Escape)
  document.addEventListener('keydown', function (e) {
    if (
      (e.key === '/' && document.activeElement !== searchInput && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) ||
      ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')
    ) {
      e.preventDefault();
      if (searchInput) searchInput.focus();
    } else if (e.key === 'Escape' && document.activeElement === searchInput) {
      searchInput.value = '';
      searchInput.blur();
      applyFilters();
    }
  });
})();
