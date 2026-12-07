// Shared header and footer.
(() => {
  // On the main page the links scroll; from the registration page they lead back to it.
  const onMain = document.body.dataset.page === 'index';
  const home = onMain ? '' : 'index.html';
  const links = [['home', 'Home'], ['programs', 'Programs'], ['startups', 'Startups'], ['about', 'About'], ['contact', 'Contact']]
    .map(([id, label]) => `<a href="${home}#${id}"${id === (onMain ? 'home' : 'programs') ? ' class="active"' : ''}>${label}</a>`).join('');
  const main = document.querySelector('main');
  main.insertAdjacentHTML('beforebegin', `
<header class="nav">
  <a class="brand" href="${home}#home">
    <img src="assets/logo.svg" alt="Aditya University">
    <span><b>AGBI</b>Aditya Global Business<br>Incubator</span>
  </a>
  <nav class="links" id="links">${links}</nav>
  <a class="btn solid magnetic apply" href="${onMain ? '#contact' : 'index.html?apply#contact'}"${onMain ? ' data-apply' : ''}>Apply Now <svg><use href="#i-arrow"/></svg></a>
  <button class="burger" id="burger" aria-label="Menu" aria-expanded="false" aria-controls="links"><i></i><i></i><i></i></button>
</header>`);
  main.insertAdjacentHTML('afterend', '<footer>© 2026 Aditya University · Aditya Global Business Incubator</footer>');
})();
