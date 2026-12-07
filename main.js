// Motion adapted from nervtech.in: Lenis smooth scroll, split headings, 3D reveals, parallax, tilt, magnetic buttons.
(() => {
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer:fine)').matches;

  // shortcut: static site, so the form opens the visitor's mail app; post to a backend once one exists.
  const form = $('#form');
  if (form) {
    form.addEventListener('submit', e => {
      e.preventDefault();
      const d = new FormData(form);
      location.href = `mailto:info@adityauniversity.in?subject=${encodeURIComponent('AGBI enquiry from ' + d.get('name'))}&body=${encodeURIComponent(d.get('message') + '\n\n' + d.get('name') + '\n' + d.get('email'))}`;
      $('#note').textContent = 'Opening your email app to send the message…';
    });
    const apply = () => (form.message.value ||= 'Hi AGBI, I would like to apply for incubation. My idea: ');
    if (new URLSearchParams(location.search).has('apply')) apply();
    $$('[data-apply]').forEach(a => a.addEventListener('click', apply));
  }

  // Building first, then the video fades in and plays muted. Reduced motion: only on click.
  const film = $('#film');
  if (film) {
    const play = $('#play'), vctl = $('#vctl'), pause = $('#pause'), sound = $('#sound');
    const start = () => film.play().then(() => { film.classList.add('on'); play.hidden = true; vctl.hidden = false; }).catch(() => {});
    play.addEventListener('click', () => { film.muted = false; start(); });
    pause.addEventListener('click', () => (film.paused ? film.play() : film.pause()));
    sound.addEventListener('click', () => (film.muted = !film.muted));
    film.addEventListener('play', () => (pause.textContent = 'Pause'));
    film.addEventListener('pause', () => (pause.textContent = 'Play'));
    film.addEventListener('volumechange', () => (sound.textContent = film.muted ? 'Sound on' : 'Sound off'));
    if (!still) setTimeout(start, 2500);
  }

  const burger = $('#burger'), links = $('#links');
  let onMenu = () => {}; // replaced with Lenis stop/start once Lenis exists
  const setMenu = o => { burger.setAttribute('aria-expanded', o); links.classList.toggle('open', o); onMenu(o); };
  burger?.addEventListener('click', () => setMenu(burger.getAttribute('aria-expanded') !== 'true'));
  links?.addEventListener('click', e => e.target.closest('a') && setMenu(false));

  $('#more')?.addEventListener('click', e => {
    const shops = $('#shops');
    shops.hidden = !shops.hidden;
    e.currentTarget.setAttribute('aria-expanded', !shops.hidden);
    window.ScrollTrigger?.refresh();
  });

  const nav = $('.nav');
  addEventListener('scroll', () => {
    nav.classList.toggle('scrolled', scrollY > 40);
    const current = $$('main section[id]').filter(s => s.getBoundingClientRect().top < innerHeight / 2).pop();
    if (current && $(`.links a[href="#${current.id}"]`)) $$('.links a').forEach(a => a.classList.toggle('active', a.hash === '#' + current.id));
  }, { passive: true });

  // Graceful fallback: no GSAP (CDN blocked / reduced motion) => plain static page.
  const on = window.gsap && window.ScrollTrigger && window.Lenis && !still;
  window.animate = () => {};
  window.toTop = () => scrollTo(0, 0);
  window.goTo = el => el.scrollIntoView();
  if (!on) return;
  document.documentElement.classList.add('js');
  gsap.registerPlugin(ScrollTrigger);

  const lenis = new Lenis({ lerp: 0.085 });
  lenis.on('scroll', ScrollTrigger.update);
  onMenu = o => (o ? lenis.stop() : lenis.start());
  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  window.toTop = () => lenis.scrollTo(0, { immediate: true });
  window.goTo = el => {
    lenis.resize();
    lenis.scrollTo(el.id === 'home' ? 0 : el, { offset: el.matches('section') ? 0 : -100, duration: 1.4, easing: x => 1 - Math.pow(1 - x, 4) });
  };
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    const t = a && a.hash.length > 1 && $(a.hash);
    if (!t) return;
    e.preventDefault();
    goTo(t);
  });

  // Everything below also runs on content added later.
  window.animate = (root = document) => {
  // Split headings into masked words
  $$('[data-split]', root).forEach(h => {
    const out = [];
    h.setAttribute('aria-label', h.innerText.replace(/\s+/g, ' ').trim());
    const walk = (node, accent) => node.childNodes.forEach(n => {
      if (n.nodeType === 3) n.textContent.split(/\s+/).filter(Boolean).forEach(word => {
        const w = document.createElement('span'); w.className = 'w' + (accent ? ' a' : '');
        w.innerHTML = '<i></i>'; w.firstChild.textContent = word;
        out.push(w, document.createTextNode(' '));
      });
      else if (n.nodeName === 'BR') out.push(n.cloneNode());
      else walk(n, accent || n.nodeName === 'EM');
    });
    walk(h, false);
    h.replaceChildren(...out);
    gsap.set($$('.w>i', h), { yPercent: 115 });
    gsap.to($$('.w>i', h), { yPercent: 0, duration: 1.1, ease: 'expo.out', stagger: 0.07, scrollTrigger: { trigger: h, start: 'top 90%' } });
  });

  // 3D flip-up reveals, batched so siblings stagger
  ScrollTrigger.batch($$('[data-reveal]', root), {
    start: 'top 94%', once: true,
    onEnter: els => gsap.fromTo(els, { y: 50, opacity: 0, rotationX: -22, transformPerspective: 1100, transformOrigin: '50% 100%' }, { y: 0, opacity: 1, rotationX: 0, duration: 1.2, ease: 'expo.out', stagger: 0.1, overwrite: true })
  });

  // Parallax
  $$('[data-speed]', root).forEach(el => gsap.fromTo(el, { yPercent: el.dataset.speed * 50 }, {
    yPercent: el.dataset.speed * -50, ease: 'none',
    scrollTrigger: { trigger: el.closest('section'), start: 'top bottom', end: 'bottom top', scrub: true }
  }));

  $$('.count', root).forEach(el => {
    const o = { v: 0 };
    gsap.to(o, { v: +el.dataset.to, duration: 1.8, ease: 'power2.out', scrollTrigger: { trigger: el, start: 'top 95%' }, onUpdate: () => (el.textContent = Math.round(o.v)) });
  });

  if (fine) {
    $$('.magnetic:not([data-m])', root).forEach(b => {
      b.dataset.m = 1;
      const x = gsap.quickTo(b, 'x', { duration: .5, ease: 'power3' }), y = gsap.quickTo(b, 'y', { duration: .5, ease: 'power3' });
      b.addEventListener('mousemove', e => { const r = b.getBoundingClientRect(); x((e.clientX - r.left - r.width / 2) * .25); y((e.clientY - r.top - r.height / 2) * .3); });
      b.addEventListener('mouseleave', () => { x(0); y(0); });
    });
    $$('[data-tilt]', root).forEach(c => {
      const rx = gsap.quickTo(c, 'rotationX', { duration: .6, ease: 'power3' }), ry = gsap.quickTo(c, 'rotationY', { duration: .6, ease: 'power3' });
      gsap.set(c, { transformPerspective: 1100 });
      c.addEventListener('mousemove', e => {
        const r = c.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
        ry((fx - .5) * 10); rx(-(fy - .5) * 10);
        c.style.setProperty('--gx', fx * 100 + '%'); c.style.setProperty('--gy', fy * 100 + '%');
      });
      c.addEventListener('mouseleave', () => { rx(0); ry(0); });
    });
  }

    ScrollTrigger.refresh();
  };
  animate();

  // Intro on load
  const intro = gsap.timeline({ delay: .1 });
  if ($('.hero')) {
    gsap.to('.hero .copy', { yPercent: -14, opacity: .25, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'center center', end: 'bottom top', scrub: true } });
    intro
      .fromTo('.hero-scene', { scale: 1.12, opacity: 0 }, { scale: 1, opacity: 1, duration: 2, ease: 'expo.out' })
      .to('[data-hero-title] .ln>span', { y: 0, yPercent: 0, duration: 1.2, ease: 'expo.out', stagger: .12 }, '<+.1')
      .fromTo('[data-fade]', { y: 20 }, { opacity: 1, y: 0, duration: 1, ease: 'power3.out', stagger: .1 }, '<+.3');
  }
  if (nav) intro.fromTo(nav, { opacity: 0 }, { opacity: 1, duration: .8 }, 0);
})();
